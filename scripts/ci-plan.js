"use strict";

const { execFileSync } = require("node:child_process");
const { appendFileSync } = require("node:fs");
const config = require("./upstream-compat.config.json");
const configPath = "scripts/upstream-compat.config.json";
const platforms = ["macos", "linux", "windows"];

function isDocumentation(file) {
  // 支持矩阵需要与已发布验证记录核对。插件子目录中的 Markdown 可能是命令或技能。
  return file !== "docs/support-matrix.md" && /^(?:site\/|docs\/|[^/]+\.md$|LICENSE$)/.test(file);
}

function isWebsiteInput(file) {
  return file.startsWith("site/") || [
    "scripts/generate-site-data.js", ".claude-plugin/marketplace.json",
    "cli-translations.json", "tips/zh-CN.json", "verbs/zh-CN.json",
  ].includes(file);
}

function scopeFor(files) {
  if (!files.length) return "current";
  const analytics = file => file.startsWith("analytics/") || file === "tests/analytics.test.js";
  const changes = files.filter(file => !isDocumentation(file));
  if (!changes.length) return "docs";
  if (changes.every(analytics)) return "analytics";
  if (changes.every(file => analytics(file) || file.startsWith("tests/") || file === "docs/support-matrix.md")) return "checks";
  return "current";
}

// 历史版本按需点名。配置新增多个版本时，不能只检查最后一个。
function nativeVersions(scope, base, next = config, requested = "") {
  if (["docs", "analytics", "checks"].includes(scope)) return {};
  if (requested && !/^\d+\.\d+\.\d+$/.test(requested)) throw Error("Invalid Claude Code version");
  const selected = {};
  for (const platform of platforms) {
    const key = platform + "NativeExperimental";
    const { ceiling, representatives } = next.support[key];
    if (!representatives.includes(ceiling)) throw Error(platform + " support ceiling is unverified");
    const before = base?.support?.[key]?.representatives || representatives;
    const versions = representatives.filter(v => requested ? v === requested : v === ceiling || !before.includes(v));
    if (versions.length) selected[platform] = versions.join(",");
  }
  if (!Object.keys(selected).length) throw Error("No verified platform for " + requested);
  return selected;
}

function planFor(files, base, next = config, requested = "") {
  const scope = scopeFor(files);
  // 完整预检包含文档断言，但官网还要单独重建，即使同一 PR 也修改了插件。
  const docs = scope === "docs" || (scope === "analytics" && files.some(isDocumentation));
  return { scope, docs, website: docs || files.some(isWebsiteInput), ...nativeVersions(scope, base, next, requested) };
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
  const { scope, docs, website, ...versions } = planFor(files, base, config, process.env.CI_NATIVE_VERSION || "");
  console.log("scope=" + scope);
  console.log("docs=" + docs);
  console.log("website=" + website);
  const upgrade = files.some(file => /^(?:plugin\/bin\/claude-launcher|scripts\/verify-native-upgrade\.sh|scripts\/verify-native-install\.js|install\.(?:ps1|sh))$/.test(file));
  console.log("upgrade=" + upgrade);
  for (const [platform, list] of Object.entries(versions)) console.log(platform + "=" + list);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const summary = ["### 测试范围 " + scope, ""];
    for (const [platform, list] of Object.entries(versions)) summary.push("- " + platform + " " + list);
    if (!Object.keys(versions).length) summary.push("本次改动无需运行原生版本验证。");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
  }
}

module.exports = { scopeFor, nativeVersions, planFor, useChangedFiles };
