"use strict";

const { execFileSync } = require("node:child_process");
const { support } = require("./upstream-compat.config.json");

function isDisplaySetting(file) {
  return /^(?:plugin\/)?(?:tips|verbs)\/zh-CN\.json$/.test(file)
    || /^plugin\/commands\/[^/]+\.md$/.test(file)
    || file === "plugin/output-styles/chinese.json";
}

function scopeFor(files) {
  if (!files.length) return "full";
  // 发布支持矩阵需要用真实包重建。插件子目录中的 Markdown 可能是命令或技能。
  const changes = files.filter(file => file === "docs/support-matrix.md" ||
    !/^(?:site\/|docs\/|[^/]+\.md$|LICENSE$)/.test(file));
  if (!changes.length) return "docs";
  const runtime = changes.filter(file => !file.startsWith("tests/") && file !== "docs/support-matrix.md");
  if (!runtime.length) return "checks";
  return runtime.every(isDisplaySetting) ? "current" : "full";
}

function nativeVersions(scope) {
  if (scope === "docs" || scope === "checks") return {};
  const select = platform => {
    const { ceiling, representatives } = support[platform + "NativeExperimental"];
    if (!representatives.includes(ceiling)) throw Error(platform + " support ceiling is unverified");
    return scope === "current" ? [ceiling] : representatives;
  };
  const macos = select("macos").filter(v => Number(v.split(".")[2]) >= 242);
  const windows = select("windows");
  // 保留已有的四组 Windows 并行任务。只测当前版本时不启动空任务。
  const shards = scope === "current" ? 1 : 4;
  if (!macos.length || windows.length < shards) throw Error("Empty native verification group");
  return {
    linux: select("linux").join(","),
    macos: macos.join(","),
    windows: Array.from({ length: shards }, (_, shard) => ({
      shard, versions: windows.filter((_, index) => index % shards === shard).join(","),
    })),
  };
}

if (require.main === module) {
  // HEAD 是 PR 合并结果。禁用重命名检测，确保把代码移进文档目录也会检查删除的一侧。
  const files = process.env.GITHUB_EVENT_NAME === "pull_request"
    ? execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], { encoding: "utf8" }).split("\0").filter(Boolean)
    : [];
  const scope = scopeFor(files);
  console.log("scope=" + scope);
  const versions = nativeVersions(scope);
  if (versions.windows) {
    console.log("windows=" + JSON.stringify(versions.windows));
    console.log("macos=" + versions.macos);
    console.log("linux=" + versions.linux);
  }
}

module.exports = { scopeFor, nativeVersions };
