"use strict";

const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
const { isDeepStrictEqual } = require("node:util");
const config = require("./upstream-compat.config.json");
const configPath = "scripts/upstream-compat.config.json";
const platforms = ["macos", "linux", "windows"];
const compareVersions = new Intl.Collator("en", { numeric: true }).compare;

function isDocumentation(file) {
  // 发布支持矩阵需要用真实包重建。插件子目录中的 Markdown 可能是命令或技能。
  return file !== "docs/support-matrix.md" && /^(?:site\/|docs\/|[^/]+\.md$|LICENSE$)/.test(file);
}

function isWebsiteInput(file) {
  return file.startsWith("site/") || [
    "scripts/generate-site-data.js", ".claude-plugin/marketplace.json",
    "cli-translations.json", "tips/zh-CN.json", "verbs/zh-CN.json",
  ].includes(file);
}

function isDisplaySetting(file) {
  return /^(?:plugin\/)?(?:tips|verbs)\/zh-CN\.json$/.test(file)
    || /^plugin\/commands\/[^/]+\.md$/.test(file)
    || file === "plugin/output-styles/chinese.json";
}

function isFeature(file) {
  return /^plugin\/hooks\/(?:notification(?:\.(?:cmd|js|ps1))?|user-prompt-submit\.js)$/.test(file)
    || /^plugin\/scripts\/(?:session-report|terminal-report|usage|build-overlay)\.js$/.test(file)
    || /^(?:plugin\/)?scripts\/zh-cn-doctor\.js$/.test(file)
    || /^scripts\/verify-(?:native-install|upstream-compat)\.js$/.test(file)
    || /^(?:plugin\/)?settings-overlay\.json$/.test(file)
    || file === "plugin/usage-service.json";
}

// 只有在原有验证列表后追加版本时，才缩小适配测试。包名、依赖、检查规则等必须保持一致。
function onlyAppendsVersions(base, next) {
  if (!base) return false;
  const normalized = structuredClone(next);
  let added = false;
  for (const platform of platforms) {
    const key = platform + "NativeExperimental";
    const old = base.support[key], entry = normalized.support[key];
    if (isDeepStrictEqual(old, entry)) continue;
    if (!old || !entry) return false;
    const n = old.representatives.length;
    const versions = entry.representatives;
    if (versions.length <= n || old.representatives.at(-1) !== old.ceiling ||
        versions.at(-1) !== entry.ceiling || !isDeepStrictEqual(versions.slice(0, n), old.representatives)) return false;
    if (versions.some((v, i) => i >= n && compareVersions(v, versions[i - 1]) <= 0)) return false;
    if (!entry.verification?.startsWith(old.verification)) return false;
    const exclusions = entry.excluded || [];
    if (!isDeepStrictEqual(exclusions.filter(v => compareVersions(v, old.ceiling) <= 0), old.excluded || []) ||
        exclusions.some(v => versions.includes(v) || compareVersions(v, entry.ceiling) >= 0)) return false;
    for (const field of ["representatives", "ceiling", "excluded", "verification", "notes"]) {
      entry[field] = old[field];
    }
    added = true;
  }
  return added && isDeepStrictEqual(normalized, base);
}

function scopeFor(files, base, next = config) {
  if (!files.length) return "full";
  const analytics = file => file.startsWith("analytics/") || file === "tests/analytics.test.js";
  const changes = files.filter(file => !isDocumentation(file));
  if (!changes.length) return "docs";
  if (changes.every(analytics)) return "analytics";
  const runtime = changes.filter(file => !file.startsWith("tests/") && !analytics(file) && file !== "docs/support-matrix.md");
  if (!runtime.length) return "checks";
  if (runtime.every(isDisplaySetting)) return "current";
  const manifests = ["plugin/manifest.json", "plugin/.claude-plugin/plugin.json"];
  if (runtime.includes(configPath)) {
    const releaseFiles = [configPath, "plugin/support-window.json", "cli-translations.json", "plugin/cli-translations.json", ...manifests];
    return runtime.every(file => releaseFiles.includes(file) || isDisplaySetting(file)) &&
      onlyAppendsVersions(base, next) ? "candidate" : "full";
  }
  return runtime.every(file => isFeature(file) || isDisplaySetting(file) || manifests.includes(file)) ? "sample" : "full";
}

function nativeVersions(scope, base, next = config) {
  if (["docs", "analytics", "checks"].includes(scope)) return {};
  const select = platform => {
    const key = platform + "NativeExperimental";
    const { ceiling, representatives } = next.support[key];
    const versions = platform === "macos" ? representatives.filter(v => compareVersions(v, "2.1.242") >= 0) : representatives;
    if (!versions.includes(ceiling) || versions.some(v => !/^\d+\.\d+\.\d+$/.test(v))) {
      throw Error(platform + " native support window is invalid");
    }
    if (scope === "current") return [ceiling];
    if (scope === "sample") return [...new Set([versions[0], ceiling])];
    if (scope === "candidate") {
      const start = versions.indexOf(base.support[key].ceiling);
      if (start < 0) throw Error(platform + " previous ceiling is missing");
      return versions.slice(start);
    }
    return versions;
  };
  const macos = select("macos");
  const windows = select("windows");
  // 全量验证保留四组并行，精简验证只启动一台 Windows 运行器。
  const shards = scope === "full" ? 4 : 1;
  if (!macos.length || windows.length < shards) throw Error("Empty native verification group");
  return {
    linux: select("linux").join(","),
    macos: macos.join(","),
    windows: Array.from({ length: shards }, (_, shard) => ({
      shard, versions: windows.filter((_, index) => index % shards === shard).join(","),
    })),
  };
}

function planFor(files, base, next = config) {
  const scope = scopeFor(files, base, next);
  // 完整预检包含文档断言，但官网还要单独重建，即使同一 PR 也修改了插件。
  const docs = scope === "docs" || (scope === "analytics" && files.some(isDocumentation));
  return { scope, docs, website: docs || files.some(isWebsiteInput), ...nativeVersions(scope, base, next) };
}

function useChangedFiles({ GITHUB_EVENT_NAME: event, GITHUB_ACTOR: actor, GITHUB_REF_NAME: branch }) {
  // PR 的第一父提交是合并前的目标分支。候选工作流也从 main 生成单个提交后显式触发 CI。
  return event === "pull_request" || (event === "workflow_dispatch" && actor === "github-actions[bot]" &&
    /^codex\/native-latest-\d+\.\d+\.\d+$/.test(branch));
}

if (require.main === module) {
  const files = useChangedFiles(process.env)
    ? execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], { encoding: "utf8" }).split("\0").filter(Boolean)
    : [];
  const base = files.includes(configPath) ? JSON.parse(execFileSync("git", ["show", "HEAD^1:" + configPath], { encoding: "utf8" })) : null;
  const { scope, docs, website, ...versions } = planFor(files, base);
  console.log("scope=" + scope);
  console.log("docs=" + docs);
  console.log("website=" + website);
  if (versions.windows) {
    console.log("windows=" + JSON.stringify(versions.windows));
    console.log("macos=" + versions.macos);
    console.log("linux=" + versions.linux);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = ["### 测试范围 " + scope, ""];
    if (versions.windows) {
      summary.push("- macOS " + versions.macos, "- Linux " + versions.linux,
        ...versions.windows.map(group => "- Windows (" + group.shard + ") " + group.versions));
    } else {
      summary.push("本次改动无需运行原生版本验证。");
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
  }
}

module.exports = { scopeFor, nativeVersions, planFor, useChangedFiles };
