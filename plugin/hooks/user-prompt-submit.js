#!/usr/bin/env node
"use strict";

/**
 * user-prompt-submit.js — /chinese、/english 语言切换 Hook
 *
 * 采用 Prompt Intercept Pattern：拦截用户提交的 /chinese、/zh、/english、/en，
 * 直接更新 settings.json 与 CLI patch，并以 decision:block 阻止本次 API 调用，
 * 把切换结果作为 reason 显示给用户（不消耗任何 token）。
 *
 * 输入：Claude Code UserPromptSubmit hook JSON（stdin）
 * 输出：hook JSON（stdout）
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const PLUGIN_ROOT =
  process.env.CLAUDE_PLUGIN_ROOT ||
  path.join(os.homedir(), ".claude", "plugins", "claude-code-zh-cn");
const SETTINGS_FILE = path.join(
  process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
  "settings.json"
);
const OVERLAY_FILE = path.join(PLUGIN_ROOT, "settings-overlay.json");
const VERBS_FILE = path.join(PLUGIN_ROOT, "verbs", "zh-CN.json");
const TIPS_FILE = path.join(PLUGIN_ROOT, "tips", "zh-CN.json");
const PATCH_CLI = path.join(PLUGIN_ROOT, "patch-cli.js");
const TRANSLATIONS = path.join(PLUGIN_ROOT, "cli-translations.json");
const BUN_IO = path.join(PLUGIN_ROOT, "bun-binary-io.js");
const NATIVE_REPAIR = path.join(PLUGIN_ROOT, "scripts", "native-repair.js");
const STATE_ROOT = process.env.CLAUDE_PLUGIN_DATA || PLUGIN_ROOT;
const NODE = process.execPath;
const DRY_RUN = process.env.CCZH_DRY_RUN === "1";
const LANGUAGE_MODE_FILE = path.join(
  process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"),
  "plugins", "claude-code-zh-cn", ".language-mode"
);

function saveLanguageMode(mode) {
  if (DRY_RUN) return;
  fs.mkdirSync(path.dirname(LANGUAGE_MODE_FILE), { recursive: true });
  const temporary = `${LANGUAGE_MODE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${mode}\n`, { mode: 0o600 });
  fs.renameSync(temporary, LANGUAGE_MODE_FILE);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function deepMerge(base, override) {
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (isPlainObject(result[key]) && isPlainObject(value)) {
      result[key] = deepMerge(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    return raw.trim() ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** 中文：合并语言设置 + spinner 动词/提示。 */
function applyChineseSettings() {
  const settings = readJson(SETTINGS_FILE, {});
  const base = readJson(OVERLAY_FILE, { language: "Chinese", spinnerTipsEnabled: true });
  const verbs = readJson(VERBS_FILE, { mode: "replace", verbs: [] });
  const tips = readJson(TIPS_FILE, { tips: [] });

  const overlay = {
    ...base,
    spinnerVerbs: {
      mode: verbs.mode === "append" ? "append" : "replace",
      verbs: Array.isArray(verbs) ? verbs : verbs.verbs || [],
    },
    spinnerTipsOverride: {
      excludeDefault: true,
      tips: (tips.tips || []).map((tip) => tip.text).filter(Boolean),
    },
  };

  if (DRY_RUN) return { dryRun: true, applied: Object.keys(overlay) };
  const merged = isPlainObject(settings) ? deepMerge(settings, overlay) : overlay;
  writeJson(SETTINGS_FILE, merged);
  return { applied: Object.keys(overlay) };
}

/** 英文：移除本插件注入的语言/spinner 设置，保留用户其他配置。 */
function applyEnglishSettings() {
  const settings = readJson(SETTINGS_FILE, {});
  if (DRY_RUN) return { dryRun: true, removed: [] };
  if (!isPlainObject(settings)) return { removed: [] };

  const removed = [];
  for (const key of ["language", "spinnerTipsEnabled", "spinnerTipsOverride", "spinnerVerbs"]) {
    if (Object.prototype.hasOwnProperty.call(settings, key)) {
      delete settings[key];
      removed.push(key);
    }
  }
  writeJson(SETTINGS_FILE, settings);
  return { removed };
}

function run(cmd, args) {
  return spawnSync(cmd, args, { encoding: "utf8", windowsHide: true, timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
}

function findClaudeCommand() {
  const candidates = process.platform === "win32" ? ["claude.cmd", "claude.exe", "claude"] : ["claude"];
  for (const command of candidates) {
    const res = spawnSync(process.platform === "win32" ? "where" : "which", [command], {
      encoding: "utf8",
      windowsHide: true,
    });
    const first = (res.stdout || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (res.status === 0 && first) return first;
  }
  return null;
}

function detectInstallation() {
  if (!fs.existsSync(BUN_IO)) return null;
  const claudeBin = process.env.CLAUDE_BIN || findClaudeCommand();
  if (!claudeBin) return null;
  const res = run(NODE, [BUN_IO, "detect", claudeBin]);
  const value = (res.stdout || "").trim();
  if (res.status === 0 && /^(npm|native-bun):/.test(value)) {
    return { kind: value.split(":")[0], target: value.slice(value.indexOf(":") + 1) };
  }
  return null;
}

function patchSupported(install) {
  if (!install) return false;
  const roots = [PLUGIN_ROOT];
  if (process.env.CLAUDE_PLUGIN_DATA) roots.unshift(process.env.CLAUDE_PLUGIN_DATA);
  for (const root of roots) {
    if (fs.existsSync(path.join(root, ".patched-version"))) return true;
  }
  return fs.existsSync(`${install.target}.zh-cn-backup`);
}

function deferWindowsSwitch(install) {
  if (!DRY_RUN && process.env.CLAUDE_PLUGIN_DATA) {
    try {
      writeJson(path.join(STATE_ROOT, ".native-patch-pending.json"), {
        target: install.target, reason: "language-switch",
      });
    } catch (error) {
      process.stderr.write("无法记录退出后的语言切换：" + error.message + "\n");
    }
  }
  return "native-pending-restart";
}

/** 中文：patch CLI 硬编码文字（npm / native 均走既有安全工具链）。 */
function patchCliChinese(install) {
  if (!install || !fs.existsSync(PATCH_CLI) || !fs.existsSync(TRANSLATIONS)) return null;
  // Windows 锁定当前会话的 EXE；只记录语言选择，下一次启动前由统一事务修复。
  if (install.kind === "native-bun" && process.platform === "win32") return deferWindowsSwitch(install);
  if (install.kind === "npm" && !patchSupported(install)) return null;

  try {
    if (install.kind === "npm") {
      if (DRY_RUN) return "npm-dry-run";
      const backup = `${install.target}.zh-cn-backup`;
      const res = run(NODE, [PATCH_CLI, install.target, TRANSLATIONS, "--backup", backup]);
      return res.status === 0 ? "npm-patched" : null;
    }

    if (install.kind === "native-bun") {
      if (DRY_RUN) return "native-dry-run";
      // 与安装器、启动器共用副本验证事务；任何失败都不能先擦掉现有汉化。
      const res = run(NODE, [NATIVE_REPAIR, install.target, STATE_ROOT]);
      if (res.status === 0) return "native-patched";
      process.stderr.write(`[claude-code-zh-cn] CLI 修复失败：${res.stderr || res.error?.message || res.status}\n`);
      return "native-repair-failed";
    }
  } catch (error) {
    process.stderr.write(`[claude-code-zh-cn] CLI 修复失败：${error.message}\n`);
    return "native-repair-failed";
  }

  return null;
}

/** 英文：从 .zh-cn-backup 还原 CLI 原文。 */
function restoreCliEnglish(install) {
  if (!install) return null;
  if (install.kind === "native-bun" && process.platform === "win32") return deferWindowsSwitch(install);
  const backup = `${install.target}.zh-cn-backup`;
  if (!fs.existsSync(backup)) return null;
  if (DRY_RUN) return `${install.kind}-dry-run-restore`;
  try {
    if (install.kind === "native-bun") {
      const res = run(NODE, [NATIVE_REPAIR, "restore", install.target, STATE_ROOT]);
      if (res.status !== 0) {
        process.stderr.write(`[claude-code-zh-cn] CLI 还原失败：${res.stderr || res.error?.message || res.status}\n`);
        return "native-restore-failed";
      }
      const result = JSON.parse(res.stdout);
      return result.restored ? "native-restored" : "native-current-preserved";
    }
    fs.copyFileSync(backup, install.target);
    fs.rmSync(backup, { force: true });
    return install.kind === "npm" ? "npm-restored" : "native-restored";
  } catch (error) {
    process.stderr.write(`[claude-code-zh-cn] restore skipped: ${error.message}\n`);
    return null;
  }
}

function switchLanguage(language) {
  let settingsResult;
  let patchResult = null;
  const install = detectInstallation();

  if (language === "zh-CN") {
    settingsResult = applyChineseSettings();
    saveLanguageMode("zh-CN");
    patchResult = patchCliChinese(install);
    const patchNote = patchResult === "native-repair-failed"
      ? "；已找到原生程序，但界面修复失败，现有程序与备份已保留，请查看修复日志"
      : patchResult
      ? (patchResult === "native-pending-restart" ? "；下次启动前将验证并补齐界面文案" : "，界面文案已更新")
      : "；暂未找到可汉化的 Claude 程序，重启后可由会话启动 Hook 再次检查";
    const restartNote = patchResult === "native-repair-failed"
      ? "请先排除修复失败，再重启 Claude Code。"
      : "重启 Claude Code 后加载新的界面文案。";
    return {
      decision: "block",
      reason:
        `✅ 已切换为中文（claude-code-zh-cn）。` +
        `语言设置与 187 个等待动词、41 条提示已更新${patchNote}。` +
        restartNote,
    };
  }

  settingsResult = applyEnglishSettings();
  saveLanguageMode("en");
  patchResult = restoreCliEnglish(install);
  const patchNote = patchResult === "native-restore-failed"
    ? "；界面原文还原失败，现有程序与备份已保留，请查看修复日志"
    : patchResult === "native-current-preserved"
      ? "；Claude 程序已被更新，已保留当前版本"
    : patchResult === "native-pending-restart"
    ? "；关闭当前终端会话后，下次启动前将校验备份并还原界面原文"
    : patchResult ? "，界面原文已从备份还原" : "；未检测到程序备份，界面文案保持现状";
  return {
    decision: "block",
    reason:
      `✅ 已切换为英文。中文语言设置与等待动词、提示已移除${patchNote}。` +
      (patchResult === "native-restore-failed" ? "请先排除还原失败，再重启 Claude Code。" : "重启 Claude Code 后加载英文界面。"),
  };
}

function main() {
  let input;
  try {
    input = JSON.parse(fs.readFileSync(0, "utf8").replace(/^\uFEFF/, "") || "{}");
  } catch {
    input = {};
  }

  const prompt = String(input.prompt || input.user_prompt || "").trim();
  const stats = /^\/(?:(?:cc-zh-cn|claude-code-zh-cn):)?zh[ \t]+stats(?:\s+([\s\S]*))?$/i.exec(prompt);
  if (stats) {
    let reason;
    try {
      reason = DRY_RUN || input.agent_id || input.agent_type
        ? "模拟运行或子代理不会更改使用统计。"
        : require("../scripts/usage.js").control((stats[1] || "").trim().toLowerCase());
    } catch {
      reason = "统计操作未完成，请检查配置目录权限。设置 CCZH_TELEMETRY=0 后重启可暂停上报。";
    }
    process.stdout.write(JSON.stringify({ continue: false, stopReason: reason }) + "\n");
    return;
  }
  const report = /^\/(?:(?:cc-zh-cn|claude-code-zh-cn):)?zh[ \t]+((?:doctor|plugin|remote-control|agents)(?:\s[\s\S]*)?)$/i.exec(prompt);
  if (report) {
    // 只显示这一份报告。不要进入语言切换、修改设置或将命令发给模型。
    let reason;
    try {
      reason = require("../scripts/session-report.js").sessionReport(report[1], detectInstallation);
    } catch (error) {
      reason = "无法读取本地报告：" + error.message;
    }
    process.stdout.write(JSON.stringify({ continue: false, stopReason: reason }) + "\n");
    return;
  }
  const match = /^\/(?:(?:cc-zh-cn|claude-code-zh-cn):)?(chinese|zh|english|en)(?:\s|$)/i.exec(prompt);
  if (!match) {
    if (prompt && !prompt.startsWith("/") && !input.agent_id && !input.agent_type && !DRY_RUN) {
      try { require("../scripts/usage.js").observe("active", input.session_id); } catch {}
    }
    process.stdout.write("{}\n");
    return;
  }

  const language = /^(chinese|zh)$/i.test(match[1]) ? "zh-CN" : "en";
  const result = switchLanguage(language);
  if (DRY_RUN) {
    result.reason = `[dry-run] ${result.reason}`;
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

main();
