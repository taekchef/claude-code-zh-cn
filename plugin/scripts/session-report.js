"use strict";

// 纯 Marketplace 安装时，只有会话内的显式命令进入这里。永远不拼接 Shell 命令。
const { spawnSync } = require("node:child_process");
const { readExecutableVersion } = require("../bun-binary-io.js");
const { reportVersions, classifyReport, translateLine } = require("./terminal-report.js");

const usage = [
  "可用的中文报告",
  "/zh doctor",
  "/zh plugin validate . [--strict] [--profile directory]",
  "/zh remote-control --help",
  "/zh agents list（查看多传参数的提示）",
  "如需 JSON，请在终端直接使用 claude 命令。",
].join("\n");

// 引号只用于包含空格的路径。保留反斜杠，不做变量、通配符或命令展开。
function parseArgs(text) {
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(text)) return [];
  const args = [];
  const token = /(?:"([^"]+)"|'([^']+)'|([^\s"'`;$|&<>]+))(?:[ \t]+|$)/y;
  while (token.lastIndex < text.length) {
    const match = token.exec(text);
    if (!match) return [];
    args.push(match[1] ?? match[2] ?? match[3]);
  }
  return args;
}

// Windows 上正在使用的 exe 和没有安装 node-lief 的机器会返回原始英文。
// 仅复用报告中的完整文案和指定标签，不能对用户的路径、文件名或修复命令做全文替换。
const table = new Map();
for (const { en, zh, skipPatch } of require("../cli-translations.json")) {
  if (skipPatch) continue;
  table.set(en, zh);
  // CLI 在纯文本的修复建议中省略 Markdown 反引号。
  if (en.includes("`")) table.set(en.replaceAll("`", ""), zh);
}

const labels = [
  "Running: ", "Config install method: ", "Search: ", "Auto-updates: ", "Auto-update channel: ",
  "Last update attempt: ", "Managed settings (remote): ", "Organization policy: ", "  Fix: ",
  "Memory used by macOS's file-watching service (fseventsd): ", "Shell start, without startup files: ",
  "Running native installation but config install method is '", "Leftover npm global installation at ",
];

function doctorText(line) {
  if (table.has(line)) return table.get(line);
  const bullet = line.startsWith("- ") ? "- " : "";
  const body = line.slice(bullet.length);
  if (table.has(body)) return bullet + table.get(body);
  const label = labels.find(key => body.startsWith(key));
  if (label) {
    let value = body.slice(label.length);
    if (["Last update attempt: ", "  Fix: ", "Managed settings (remote): ", "Organization policy: "].includes(label)) {
      const prefix = value.startsWith("not fetched — ") ? "not fetched — " : "";
      const detail = value.slice(prefix.length);
      value = (table.get(prefix) || "") + (table.get(detail) || detail);
    }
    if (label === "Auto-updates: ") {
      value = value.replace(/^disabled \(set by env: (\w+)\)$/, "已停用（由环境变量设置：$1）");
    }
    return bullet + table.get(label) + value;
  }
  const reason = /^(Feature-flag evaluation disabled|Remote Control availability could not be verified) \((.*)\)$/.exec(body);
  if (reason) return bullet + table.get(reason[1]) + "（" + (table.get(reason[2]) || reason[2].replace(/^disabled by /, table.get("disabled by "))) + "）";
  // 仅这两段固定说明由多条译文组成，不匹配诊断里的任意路径或配置值。
  if (body.startsWith("Remote Control is only available when using Claude via ") || body.startsWith("macOS Keychain is not writable")) {
    let rest = body, output = "";
    while (rest) {
      let key = "";
      for (const en of table.keys()) if (en.length > key.length && rest.startsWith(en)) key = en;
      if (!key) return line;
      output += table.get(key);
      rest = rest.slice(key.length);
    }
    return bullet + output;
  }
  return line;
}

function localize(kind, text) {
  text = text.replace(/\r\n/g, "\n");
  if (kind === "remote-help") {
    // 远程控制的帮助按多行片段拼接，保留运行时给出的模式、快捷键和并发数。
    for (const [en, zh] of table) {
      if (en.includes("\n") && text.includes(en)) text = text.replaceAll(en, () => zh);
    }
  }
  return text.split("\n").map(line => translateLine(kind, kind === "doctor" ? doctorText(line) : line)).join("\n");
}

function sessionReport(text, detectInstallation) {
  const args = parseArgs(text);
  const kind = classifyReport(args);
  if (!kind) return usage;
  const install = detectInstallation();
  if (install?.kind !== "native-bun") return "未找到支持本地报告的原生 Claude Code，当前安装和语言设置保持不变。";
  if (!reportVersions.has(readExecutableVersion(install.target))) return "当前 Claude Code 版本尚未验证会话内报告，请在终端运行原命令。";
  const result = spawnSync(install.target, args, {
    shell: false, windowsHide: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NO_COLOR: "1" }, timeout: 60000, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error || result.signal) return "读取本地报告失败：" + (result.error?.message || result.signal);
  const out = kind === "agents-error" ? result.stdout : localize(kind, result.stdout);
  const err = kind === "agents-error" ? localize(kind, result.stderr) : result.stderr;
  const body = [out, err].map(s => s.trimEnd()).filter(Boolean).join("\n");
  return [body, result.status ? "命令退出码：" + result.status : ""].filter(Boolean).join("\n") || "命令未返回内容。";
}

module.exports = { sessionReport, parseArgs, localize };
