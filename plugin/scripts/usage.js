#!/usr/bin/env node
"use strict";

// Optional statistics. This module never accepts a hook payload, prompt or settings object.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const root = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const dir = path.join(root, ".cczh-usage");
const file = path.join(dir, "consent.json");
const receipt = path.join(dir, "install.json");
const lock = path.join(dir, "write.lock");
const mode = path.join(root, "plugins", "claude-code-zh-cn", ".language-mode");
const version = require("../manifest.json").version;
const channels = ["readme", "web", "community", "partner"];
const day = (offset = 0) => new Date(Date.now() + 28800000 + offset * 86400000).toISOString().slice(0, 10);
const read = name => JSON.parse(fs.readFileSync(name, "utf8"));
const platform = () => process.platform === "linux" && /microsoft/i.test(os.release())
  ? "wsl" : ({ darwin: "mac", linux: "linux", win32: "win" }[process.platform] || "unknown");

function suppressed() {
  const e = process.env;
  return !!(e.DISABLE_TELEMETRY || e.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC ||
    e.DO_NOT_TRACK === "1" || e.CI || e.CCZH_DRY_RUN === "1" || e.ZH_CN_SKILL_I18N_HOOK === "1");
}

function origin(input) {
  const url = new URL(input);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "127.0.0.1")) {
    throw new Error("请使用 HTTPS 服务地址");
  }
  if (input !== url.origin && input !== url.origin + "/") throw new Error("只接受服务源地址，不含路径、参数或凭据");
  return url.origin;
}

function save(value) {
  const tmp = file + "." + crypto.randomUUID();
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

// Only local I/O under lock. A dead process must not prevent future opt-out.
function locked(action, wait = false) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error("统计目录不可为链接");
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== "EEXIST" || i > (wait ? 100 : 2)) throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 15000) fs.rmdirSync(lock); } catch {}
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait ? 10 : 2);
    }
  }
  try { return action(); } finally { fs.rmdirSync(lock); }
}

function newInstall(destination) {
  if (!destination || fs.existsSync(destination) || fs.existsSync(receipt) || fs.existsSync(file)) return false;
  for (const base of new Set([root, path.join(os.homedir(), ".claude")])) {
    if (fs.existsSync(path.join(base, "plugins", "claude-code-zh-cn"))) return false;
    for (const name of ["settings.json", "plugins/installed_plugins.json"]) {
      const p = path.join(base, name);
      if (fs.existsSync(p) && /claude-code-zh-cn|cc-zh-cn/.test(fs.readFileSync(p, "utf8"))) return false;
    }
  }
  return true;
}

// Local installation metadata only. No identifier, network, or activity history before consent.
function installed(method, channel) {
  if (!["bash", "powershell"].includes(method)) return;
  locked(() => {
    if (fs.existsSync(file) || fs.existsSync(receipt)) return;
    const data = { method, channel: channels.includes(channel) ? channel : "unknown", day: day() };
    fs.writeFileSync(receipt, JSON.stringify(data), { mode: 0o600, flag: "wx" });
  }, true);
}

function empty(date) {
  return { day: date, rev: 0, version, fresh: 0, first_active: 0, ready: 0,
    fallback: 0, active: 0, sid_gap: 0, ids: [], sent: 0, attempt: 0 };
}

function enable(address) {
  const url = origin(address);
  if (suppressed()) throw new Error("环境已禁用统计");
  locked(() => {
    if (fs.existsSync(file)) {
      if (read(file).url !== url) throw new Error("请先关闭原服务");
      return;
    }
    const info = fs.existsSync(receipt) ? read(receipt) : {};
    const state = { url, id: crypto.randomUUID(), key: crypto.randomBytes(32).toString("hex"),
      os: platform(), channel: channels.includes(info.channel) ? info.channel : "unknown",
      method: ["bash", "powershell"].includes(info.method) ? info.method : "unknown",
      used: false, days: [] };
    // Never backfill unconsented days. Only count confirmed same-day installations.
    if (info.day === day() && state.method !== "unknown") {
      state.days.push({ ...empty(day()), rev: 1, fresh: 1 });
    }
    save(state);
    fs.rmSync(receipt, { force: true });
  }, true);
}

function disable() {
  if (!fs.existsSync(dir)) return;
  locked(() => {
    for (const name of [file, receipt]) fs.rmSync(name, { force: true });
    for (const name of fs.readdirSync(dir)) {
      if (/^consent\.json\.[0-9a-f-]{36}$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
    }
  }, true);
}

function prune(state) {
  state.days = state.days.filter(d => d.day >= day(-3) && d.day <= day());
}

// No raw session ID leaves this function. Keep daily counters bounded.
function observe(event, sessionId) {
  if (!["ready", "fallback", "active"].includes(event) || suppressed() || !fs.existsSync(file)) return;
  if (fs.existsSync(mode) && fs.readFileSync(mode, "utf8").trim() === "en") return;
  const send = locked(() => {
    const state = read(file);
    prune(state);
    let row = state.days.find(d => d.day === day());
    if (!row) state.days.push(row = empty(day()));
    let changed = !row[event] || row.version !== version;
    row[event] = 1;
    row.version = version;
    if (event === "active") {
      if (!state.used) { row.first_active = 1; state.used = true; }
      if (typeof sessionId === "string" && sessionId.length > 0 && sessionId.length <= 1024) {
        const tag = crypto.createHmac("sha256", state.key).update(row.day + "|" + sessionId).digest("hex").slice(0, 24);
        if (!row.ids.includes(tag) && row.ids.length < 5000) { row.ids.push(tag); changed = true; }
      } else if (!row.sid_gap) { row.sid_gap = 1; changed = true; }
    }
    if (changed) row.rev++;
    const due = state.days.filter(d => d.rev > d.sent && (changed && d === row || Date.now() - d.attempt > 600000));
    for (const d of due) d.attempt = Date.now();
    if (changed || due.length) save(state);
    return due.length > 0;
  });
  if (!send) return;
  const env = { CLAUDE_CONFIG_DIR: root };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const child = spawn(process.execPath, [__filename, "flush"], {
    stdio: "ignore", detached: true, windowsHide: true, env,
  });
  child.on("error", () => {});
  child.unref();
}

// Construct from a strict allowlist. No local file contents or environment on the wire.
function wire(state, d) {
  return { v: 1, install_id: state.id, day: d.day, rev: d.rev, channel: state.channel,
    method: state.method, os: state.os, version: d.version, fresh: d.fresh,
    first_active: d.first_active, ready: d.ready, fallback: d.fallback, active: d.active,
    sessions: d.ids.length, sid_gap: d.sid_gap };
}

function post(address, body) {
  const url = new URL("/v1/days", origin(address));
  const data = JSON.stringify(body);
  return new Promise(resolve => {
    const client = url.protocol === "https:" ? require("node:https") : require("node:http");
    const req = client.request(url, { method: "POST", agent: false, headers: {
      "content-type": "application/json", "content-length": Buffer.byteLength(data),
    } }, res => {
      res.on("error", () => {});
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 300);
    });
    const timer = setTimeout(() => req.destroy(), 3000);
    req.on("close", () => clearTimeout(timer));
    req.on("error", () => resolve(false));
    req.end(data);
  });
}

async function flush() {
  if (suppressed() || !fs.existsSync(file)) return true;
  const state = read(file);
  prune(state);
  let success = true;
  for (const d of state.days) {
    if (d.rev <= d.sent) continue;
    if (!fs.existsSync(file) || read(file).id !== state.id) break;
    if (!await post(state.url, wire(state, d))) { success = false; continue; }
    locked(() => {
      if (!fs.existsSync(file)) return;
      const latest = read(file);
      if (latest.id !== state.id) return;
      const row = latest.days.find(x => x.day === d.day);
      if (row) { row.sent = Math.max(row.sent, d.rev); save(latest); }
    }, true);
  }
  return success;
}

async function cli([action, arg, src]) {
  if (action === "is-new") return console.log(newInstall(arg) ? "yes" : "no");
  if (action === "installed") return installed(arg, src);
  if (action === "disable") { disable(); return console.log("统计已关闭，本机记录已清除"); }
  if (action === "flush") { if (!await flush()) process.exitCode = 1; return; }
  if (action === "offer") {
    const address = require("../usage-service.json").origin;
    if (!address || suppressed() || fs.existsSync(file)) return;
    console.log("可选使用统计 · 默认关闭 · " + origin(address));
    console.log("开启后发送随机安装标识、版本、平台、安装来源和每日启动、提交标记及会话计数。不会上传输入内容。");
    console.log("统计说明 https://github.com/taekchef/claude-code-zh-cn/blob/main/docs/usage-statistics.md");
    const quoted = "'" + __filename.replaceAll("'", process.platform === "win32" ? "''" : "'\\''") + "'";
    console.log("仅在同意后执行 node " + quoted + " enable，可用 disable 关闭");
    return;
  }
  if (action === "enable") {
    enable(arg || require("../usage-service.json").origin);
    console.log("已开启自愿统计，可随时执行 disable 关闭");
    if (!await flush()) console.log("未发送的汇总将在后续使用时重试");
    return;
  }
  if (action === "status" || action === "preview") {
    if (!fs.existsSync(file)) return console.log("统计未启用");
    const state = read(file);
    prune(state);
    console.log(JSON.stringify({ enabled: !suppressed(), url: state.url,
      pending: state.days.filter(r => r.rev > r.sent).length,
      days: action === "preview" ? state.days.map(d => ({ ...wire(state, d), install_id: "[hidden]" })) : undefined
    }, null, 2));
    return;
  }
  console.log("usage.js status | preview | enable https://HOST | disable | flush");
}

module.exports = { observe };
if (require.main === module) cli(process.argv.slice(2)).catch(() => {
  console.error("统计操作未完成，请检查地址、禁用变量和配置目录权限");
  process.exitCode = 1;
});
