"use strict";

// 这些句子由数字、路径、状态值临时拼接。仅处理已验证的终端报告，
// 不翻译常量表里与 JSON、日志共享的 warning、error、found、to 等词。
const { spawn } = require("node:child_process");
const reportVersions = new Set(["2.1.352", "2.1.353"]);

function reportKind(repair, args) {
  if (repair.mode !== "verified" || !repair.patchedHash || !reportVersions.has(repair.version)) return "";
  return classifyReport(args);
}

// 会话内显式请求的报告不需要改写程序，和启动器共用相同的版本与参数范围。
function classifyReport(args) {
  if (args.length === 1 && args[0] === "doctor") return "doctor";
  // 已验证版本的 agents 不接收位置参数。让 CLI 自己判断并报错，不处理交互菜单或带选项的调用。
  if (args[0] === "agents" && args.length > 1 && args.slice(1).every(s => /^[^-\r\n][^\r\n]*$/.test(s))) return "agents-error";
  if (args.length === 2 && args[0] === "remote-control" && ["-h", "--help"].includes(args[1])) return "remote-help";
  if (args[0] !== "plugin" || args[1] !== "validate") return "";
  const rest = args.slice(2);
  if (rest.includes("--strict")) rest.splice(rest.indexOf("--strict"), 1);
  const profile = rest.indexOf("--profile");
  if (profile >= 0 && rest[profile + 1] === "directory") rest.splice(profile, 2);
  return rest.length === 1 && /^[^-\r\n][^\r\n]*$/.test(rest[0]) ? "validate" : "";
}

const doctorLabels = new Map([
  ["Commit", "提交"], ["Platform", "平台"], ["Path", "路径"],
]);
function doctorLine(line) {
  const label = /^(Commit|Platform|Path): (.+)$/.exec(line);
  if (label) return doctorLabels.get(label[1]) + "：" + label[2];
  if (line === "搜索：OK (bundled)") return "搜索：正常（内置）";
  if (line === "配置中的安装方式：unknown") return "配置中的安装方式：未知";
  return line.replace(/^(\d+) warnings? found$/, "发现 $1 条警告");
}

// 同一校验错误也会写入 --json 的 message 字段，因此只在文本报告里匹配完整行。
const validationMessages = new Map([
  ["✔ Validation passed", "✔ 校验通过"],
  ["✔ Validation passed with warnings", "✔ 校验通过，有警告"],
  ["✘ Validation failed", "✘ 校验失败"],
  ["✘ Validation failed (--strict treats warnings as errors)", "✘ 校验失败（--strict 将警告视为错误）"],
  ["✘ Validation failed (--profile directory: the plugin directory would refuse a submission of this plugin)", "✘ 校验失败（--profile directory 检查未通过，插件目录会拒收此插件）"],
  ["  ❯ directory: No manifest found in directory. Expected .claude-plugin/marketplace.json or .claude-plugin/plugin.json",
    "  ❯ 目录中没有清单文件。需要 .claude-plugin/marketplace.json 或 .claude-plugin/plugin.json"],
  ["  ❯ author: No author information provided. Consider adding author details for plugin attribution",
    "  ❯ author：未提供作者信息，建议补充插件署名。"],
  ["  ❯ description: No description provided. Adding a description helps users understand what your plugin does",
    "  ❯ description：未提供描述，建议说明插件的用途。"],
  ['  ❯ version: No version specified. Consider adding a version following semver (e.g., "1.0.0")',
    '  ❯ version：未指定版本，建议使用语义化版本号，例如 "1.0.0"。'],
  ["These plugin directory checks do not change the result below. To fail on problems the directory refuses a submission for, run this command with --profile directory.",
    "以下校验结果不受插件目录检查影响。如需在不符合收录要求时返回失败，请加上 --profile directory。"],
  ["The directory also runs a safety scan and a policy review that this command does not.",
    "插件目录还会进行安全扫描和政策审核，本命令不执行这两项检查。"],
  ["  ❯ README.md: README missing (README_MISSING). This plugin has no README.md. People who install it and the directory's automated review read the README to learn what it does; the first line of a README in the plugin folder also stands in as the listing summary when plugin.json has no description.",
    "  ❯ README.md：缺少说明文档 (README_MISSING)。用户和自动审核会通过 README 了解插件用途。plugin.json 缺少描述时，插件目录会用插件文件夹内 README 的第一行作为摘要。"],
  ["    Fix: Add a README.md to the plugin folder describing what the plugin does, how to use it, and any setup it needs, in at least 40 words. A README at the repository root also counts for a plugin in a sub-folder.",
    "    修复建议：在插件文件夹添加 README.md，至少用 40 个词说明用途、用法和必要设置。若插件位于子目录，仓库根目录的 README 也有效。"],
  ["  ❯ LICENSE: License missing (LICENSE_MISSING). This plugin has no LICENSE file and plugin.json has no `license`. The directory requires one of them.",
    "  ❯ LICENSE：缺少许可证 (LICENSE_MISSING)。请提供 LICENSE 文件，或在 plugin.json 中填写 license 字段。插件目录要求至少提供其中一项。"],
  ["    Fix: Add a LICENSE file to the plugin folder, or set `license` (an SPDX id) in plugin.json. A LICENSE at the repository root also counts for a plugin in a sub-folder.",
    "    修复建议：在插件文件夹添加 LICENSE 文件，或在 plugin.json 的 license 字段填写 SPDX 标识符。若插件位于子目录，仓库根目录的 LICENSE 也有效。"],
  ["  ❯ .claude-plugin/plugin.json icon: No icon (ICON_MISSING). No icon found in the plugin. The validator looked for `icon` in plugin.json and for a file at .claude-plugin/icon.png or .svg, assets/icon.png or .svg, or a similar path.",
    "  ❯ .claude-plugin/plugin.json icon：缺少图标 (ICON_MISSING)。未找到 plugin.json 中的 icon、.claude-plugin/icon.png 或 .svg、assets/icon.png 或 .svg 等图标。"],
  ["    Fix: Add a square PNG to the plugin folder at .claude-plugin/icon.png, or a square JPEG at .claude-plugin/icon.jpg with `icon` in plugin.json set to it: 512 to 2048 px on each side, under 2 MB. SVG and WebP are not accepted. That file may become the listing icon only once: the first time the plugin is saved or submitted in the developer portal. Adding or changing it later does not change the icon.",
    "    修复建议：提供边长 512 至 2048 像素、小于 2 MB 的正方形 PNG（.claude-plugin/icon.png）或 JPEG（.claude-plugin/icon.jpg，需配置 plugin.json 的 icon）。不接受 SVG 和 WebP。仅首次在开发者门户保存或提交插件时会读取展示图标，之后的更改不会更新它。"],
]);

// 同一份 Windows 程序在 PowerShell 和 Git Bash 下可能采用不同的符号。
// 只对齐行首标记，正文共用一套规则，输出仍使用当前终端的原始标记。
const windowsValidationMarkers = [
  ["× ", "✘ "], ["‼ ", "⚠ "], ["√ ", "✔ "], ["  > ", "  ❯ "],
];

function validateLine(line) {
  for (const [marker, standard] of windowsValidationMarkers) {
    if (line.startsWith(marker)) {
      const translated = translateValidation(standard + line.slice(marker.length));
      return marker + translated.slice(standard.length);
    }
  }
  return translateValidation(line);
}

function translateValidation(line) {
  if (validationMessages.has(line)) return validationMessages.get(line);
  // 原生版有些标题已经是中文，但和 JSON 共用的详情仍为英文。
  if (line.startsWith("    修复建议：")) {
    return validationMessages.get(line.replace(/^    修复建议：/, "    Fix: ")) || line;
  }
  if (line.startsWith("✘ 校验失败 (")) {
    return validationMessages.get(line.replace(/^✘ 校验失败 /, "✘ Validation failed ")) || line;
  }
  return line
    .replace(/^正在校验 plugin 清单：/, "正在校验插件清单：")
    .replace(/^正在校验 marketplace 清单：/, "正在校验插件市场清单：")
    .replace(/^([✘⚠]) 发现 (\d+) 条插件目录检查提示 · warnings?:$/, "$1 插件目录检查发现 $2 条警告：")
    .replace(/^✘ 发现 (\d+) problems?，插件目录会因此拒收：$/, "✘ 有 $1 个问题会导致插件目录拒收：")
    .replace(/^Validating plugin manifest: /, "正在校验插件清单：")
    .replace(/^Validating marketplace manifest: /, "正在校验插件市场清单：")
    .replace(/^([✘⚠]) (?:Found|发现) (\d+) errors?:$/, "$1 发现 $2 个错误：")
    .replace(/^([✘⚠]) (?:Found|发现) (\d+) warnings?:$/, "$1 发现 $2 条警告：")
    .replace(/^([✘⚠]) Found (\d+) plugin directory warnings?:$/, "$1 插件目录检查发现 $2 条警告：")
    .replace(/^✘ Found (\d+) problems? the plugin directory refuses a submission for:$/, "✘ 有 $1 个问题会导致插件目录拒收：")
    .replace(/^Plugin directory checks for (.+)\. The plugin directory is the catalog that plugins are submitted to; this is a subset of what it runs\.$/, "检查 $1 是否符合插件目录的收录要求。这里只运行部分检查。")
    .replace(/^(  ❯ [^:]+): Unknown field '([^']+)'\. Claude Code ignores it at load time\.$/, "$1：未知字段 '$2'，Claude Code 加载时会忽略它。")
    .replace(/^(  ❯ [^:]+): Invalid input: expected (\w+), received (\w+)$/, "$1：输入无效，应为 $2，实际为 $3");
}

function translateLine(kind, line) {
  if (kind === "agents-error") {
    return line.replace(/^error: (?:位置参数过多 · )?too many arguments for 'agents'\. Expected 0 arguments but got (\d+)\.$/, "error: 'agents' 不接受位置参数，实际传入了 $1 个。");
  }
  if (kind === "doctor") return doctorLine(line);
  if (kind === "validate") return validateLine(line);
  if (kind === "remote-help") {
    return line.replace(/^  运行期间可用的快捷键：(\S+) to toggle(?: between same-dir and worktree|（在 same-dir 和 worktree 间切换）)。$/u, "  运行期间按 $1 可在 same-dir 和 worktree 间切换。");
  }
  return line;
}

async function runReport(kind, command, args) {
  const errorOnly = kind === "agents-error";
  const output = errorOnly ? process.stderr : process.stdout;
  const child = spawn(command, args, { stdio: errorOnly ? ["inherit", "inherit", "pipe"] : ["inherit", "pipe", "inherit"] });
  child.on("error", error => { console.error(error.message); process.exitCode = error.code === "ENOENT" ? 127 : 126; });
  child.on("close", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else if (code >= 0) process.exitCode = code;
  });
  // UTF-8 字符和一行可能跨多个数据块。保留行尾和没有换行的最后一行。
  let tail = "";
  const input = errorOnly ? child.stderr : child.stdout;
  for await (const chunk of input.setEncoding("utf8")) {
    const lines = (tail + chunk).split(/(\r?\n)/);
    tail = lines.pop();
    for (let i = 0; i < lines.length; i += 2) output.write(translateLine(kind, lines[i]) + lines[i + 1]);
  }
  if (tail) output.write(translateLine(kind, tail));
}

module.exports = { reportKind, reportVersions, classifyReport, translateLine };
if (require.main === module) {
  const [mode, target, ...args] = process.argv.slice(2);
  if (mode === "select") {
    try {
      const stateRoot = args.shift();
      const result = require("./native-repair.js").repair(target, stateRoot);
      process.stdout.write(reportKind(result, args));
    } catch (error) {
      console.error("汉化未完成：" + error.message);
      process.exitCode = 1;
    }
  } else {
    runReport(mode, target, args).catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
