#!/usr/bin/env node
"use strict";

// Optional statistics. This module never accepts a hook payload, prompt or settings object.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawn, spawnSync } = require("node:child_process");
const root = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
const dir = path.join(root, ".cczh-usage");
const file = path.join(dir, "consent.json");
const receipt = path.join(dir, "install.json");
const disabled = path.join(dir, "disabled");
const lock = path.join(dir, "write.lock");
const legacy = path.join(root, "plugins", "claude-code-zh-cn");
const mode = path.join(legacy, ".language-mode");
const pluginId = "cc-zh-cn@claude-code-zh-cn";
const version = require("../manifest.json").version;
const channels = ["readme", "web", "community", "partner"];
const day = (offset = 0) => new Date(Date.now() + 28800000 + offset * 86400000).toISOString().slice(0, 10);
const read = name => JSON.parse(fs.readFileSync(name, "utf8"));
const platform = () => process.platform === "linux" && /microsoft/i.test(os.release())
  ? "wsl" : ({ darwin: "mac", linux: "linux", win32: "win" }[process.platform] || "unknown");

function suppressed() {
  const e = process.env;
  return !!(e.CCZH_TELEMETRY === "0" || e.DISABLE_TELEMETRY || e.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC ||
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

function save(value, target = file) {
  const tmp = target + "." + crypto.randomUUID();
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, target);
  } finally { fs.rmSync(tmp, { force: true }); }
}

// Only local I/O under lock. A dead process must not prevent future opt-out.
function locked(action, wait = false) {
  const created = fs.mkdirSync(dir, { recursive: true, mode: 0o700 }) !== undefined;
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error("统计目录不可为链接");
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== "EEXIST" || i > (wait ? 100 : 2)) throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 15000) fs.rmdirSync(lock); } catch {}
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait ? 10 : 2);
    }
  }
  try { return action(created); } finally { fs.rmdirSync(lock); }
}

function newerThan(previous) {
  if (typeof previous !== "string" || !/^\d+\.\d+\.\d+$/.test(previous)) return false;
  const parts = previous.split(".").map(Number);
  for (const [i, n] of version.split(".").map(Number).entries()) {
    if (n !== parts[i]) return n > parts[i];
  }
  return false;
}

function registry() {
  try {
    const plugins = read(path.join(root, "plugins", "installed_plugins.json")).plugins;
    const entries = plugins[pluginId] || plugins["claude-code-zh-cn@claude-code-zh-cn"];
    return Array.isArray(entries) ? entries : [];
  } catch { return []; }
}

// A script install also registers the plugin. The live cache must match and
// there must be no script payload before we attribute a direct market install.
function marketplace() {
  const runtime = path.dirname(__dirname);
  if (fs.existsSync(path.join(runtime, ".pinned-release-source")) ||
      fs.existsSync(path.join(legacy, "manifest.json")) ||
      fs.existsSync(path.join(legacy, ".source-repo"))) return;
  const entry = registry().find(e => {
    if (e?.version !== version || typeof e.installPath !== "string" || !path.isAbsolute(e.installPath)) return false;
    try { return path.relative(runtime, fs.realpathSync(e.installPath)) === ""; }
    catch { return false; }
  });
  if (!entry) return;
  const at = Date.parse(entry.installedAt), updated = Date.parse(entry.lastUpdated);
  const result = { method: "market" };
  if (at > 0 && at <= updated && updated <= Date.now()) {
    if (at === updated) {
      result.channel = "market";
      result.day = new Date(at + 28800000).toISOString().slice(0, 10);
    } else {
      result.upgrade = "market";
    }
  }
  return result;
}

// Inspect the old manifest before the installer replaces it. Never persist its path.
function installKind(destination) {
  if (!destination) return "existing";
  let previous;
  try { previous = read(path.join(destination, "manifest.json")).version; } catch {}
  previous ||= registry().find(e => e?.scope === "user")?.version;
  if (newerThan(previous)) return "upgrade";
  if (previous || fs.existsSync(destination) || fs.existsSync(dir)) return "existing";
  for (const base of new Set([root, path.join(os.homedir(), ".claude")])) {
    if (fs.existsSync(path.join(base, "plugins", "claude-code-zh-cn"))) return "existing";
    for (const name of ["settings.json", "plugins/installed_plugins.json"]) {
      const p = path.join(base, name);
      if (fs.existsSync(p) && /claude-code-zh-cn|cc-zh-cn/.test(fs.readFileSync(p, "utf8"))) return "existing";
    }
  }
  return "new";
}

// Only after a successful install. No new ID or network here.
function installed(method, channel, kind) {
  if (!["bash", "powershell"].includes(method) || !["new", "upgrade"].includes(kind) || suppressed()) return;
  locked(created => {
    if (!created && optedOut()) return;
    if (kind === "new") {
      if (created) save({ method, channel: channels.includes(channel) ? channel : "unknown", day: day() }, receipt);
      return;
    }
    const target = fs.existsSync(file) ? file : receipt;
    const info = fs.existsSync(target) ? read(target) : {};
    info.pendingUpgrade = { version, method, channel: channels.includes(channel) ? channel : "unknown" };
    save(info, target);
  }, true);
}

function empty(date) {
  return { day: date, rev: 0, version, fresh: 0, first_active: 0, ready: 0,
    fallback: 0, active: 0, sid_gap: 0, ids: [], sent: 0, attempt: 0 };
}

function service() {
  return origin(require("../usage-service.json").origin);
}

function notice(url) {
  return "中文插件使用统计默认开启。输入 /zh stats off 可立即关闭，不影响中文功能。\n" +
    "首次普通提交后向 " + url + " 发送随机安装 ID、版本、系统、来源、安装与升级方式、首次使用间隔分组、每日启动与提交标记、启动异常分类、恢复标记和会话数。" +
    "日记录保留 90 天，不上传对话、代码或密钥。输入 /zh stats 查看状态。";
}

// v2.26 disable removed both files but could leave an empty directory.
function optedOut() {
  return fs.existsSync(disabled) || (fs.existsSync(dir) && !fs.existsSync(file) && !fs.existsSync(receipt));
}

function initialState(url, info, allowHistory = true) {
  const market = !info.method && !info.pendingUpgrade && marketplace();
  const state = { url, id: crypto.randomUUID(), key: crypto.randomBytes(32).toString("hex"),
    os: platform(), channel: channels.includes(info.channel) ? info.channel : market?.channel || "unknown",
    method: ["bash", "powershell"].includes(info.method) ? info.method : market?.method || "unknown",
    used: false, days: [] };
  if (info.pendingUpgrade) state.pendingUpgrade = info.pendingUpgrade;
  else if (allowHistory && market?.upgrade) state.pendingUpgrade = { version, method: "market", channel: "market" };
  const installedDay = info.day || market?.day;
  if (allowHistory && !state.pendingUpgrade && installedDay && installedDay <= day() && state.method !== "unknown") {
    state.installedDay = installedDay;
    if (installedDay === day()) state.days.push({ ...empty(day()), rev: 1, fresh: 1 });
  }
  return state;
}

function enable(address) {
  if (suppressed()) throw new Error("环境已禁用统计");
  return locked(created => {
    if (fs.existsSync(file) && !fs.existsSync(disabled)) {
      const existing = read(file).url;
      if (address && existing !== origin(address)) throw new Error("请先关闭原服务");
      return existing;
    }
    const url = address ? origin(address) : service();
    const info = fs.existsSync(receipt) && !fs.existsSync(disabled) ? read(receipt) : {};
    save(initialState(url, info, created || !optedOut()));
    fs.rmSync(receipt, { force: true });
    fs.rmSync(disabled, { force: true });
    return url;
  }, true);
}

function disable(uninstall = false) {
  if (uninstall && !fs.existsSync(dir)) return;
  locked(() => {
    // Write the preference first, even if cleanup is interrupted.
    if (!uninstall || optedOut()) {
      if (!fs.existsSync(disabled)) fs.writeFileSync(disabled, "off\n", { mode: 0o600, flag: "wx" });
    }
    for (const name of [file, receipt]) fs.rmSync(name, { force: true });
    for (const name of fs.readdirSync(dir)) {
      if (/^(consent|install)\.json\.[0-9a-f-]{36}$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
    }
  }, true);
  if (uninstall) { try { fs.rmdirSync(dir); } catch {} } // Never remove a saved opt-out.
}

function prune(state) {
  state.days = state.days.filter(d => d.day >= day(-3) && d.day <= day());
}

const reasons = ["missing_runtime", "launch_error", "exit_error", "invalid_output", "unknown"];
const delays = ["same_day", "next_day", "within_week", "later"];

// The order matters. A good start followed by a failure does not imply recovery.
function startup(row, event, reason) {
  if (event === "fallback" && !row.fallback) row.fallback_reason = reasons.includes(reason) ? reason : "unknown";
  if (event === "ready" && row.fallback && row.fallback_reason && !row.recovered) row.recovered = 1;
  row[event] = 1;
}

// No raw session ID leaves this function. Keep daily counters bounded.
function observe(event, sessionId, reason) {
  if (!["ready", "fallback", "active"].includes(event) || suppressed() || fs.existsSync(disabled)) return;
  if (event === "active" && !fs.existsSync(file) && !fs.existsSync(receipt)) return;
  if (fs.existsSync(mode) && fs.readFileSync(mode, "utf8").trim() === "en") return;
  const send = locked(created => {
    if (fs.existsSync(disabled) || (!created && optedOut())) return;
    let state, start;
    if (fs.existsSync(file)) {
      state = read(file);
    } else {
      const info = fs.existsSync(receipt) ? read(receipt) : {};
      const url = service();
      // SessionStart announces the destination before any automatic reporting.
      // No ID, queue or request until a subsequent ordinary submission.
      if (event !== "active") {
        if (info.notice?.day !== day() || info.notice.url !== url) info.notice = { day: day(), url };
        startup(info.notice, event, reason);
        save(info, receipt);
        return notice(url);
      }
      if (info.notice?.url !== url) return;
      if (info.notice.day === day()) start = info.notice;
      state = initialState(url, info);
    }
    const previous = state.lastVersion || state.days.at(-1)?.version;
    prune(state);
    let row = state.days.find(d => d.day === day());
    if (!row) state.days.push(row = empty(day()));
    if (start) {
      row.ready = start.ready ? 1 : 0;
      row.fallback = start.fallback ? 1 : 0;
      if (start.fallback_reason) row.fallback_reason = start.fallback_reason;
      if (start.recovered) row.recovered = 1;
    }
    let changed = !row[event] || row.version !== version;
    const pending = state.pendingUpgrade;
    if (pending?.version === version || newerThan(previous)) {
      if (!row.fresh) {
        const route = pending?.version === version ? pending : marketplace();
        row.upgrade = route?.method || "unknown";
        row.upgrade_channel = route?.method === "market" ? "market" : route?.channel || "unknown";
      }
      delete state.pendingUpgrade;
      changed = true;
    }
    state.lastVersion = version;
    const recovered = row.recovered;
    if (event === "active") row.active = 1;
    else startup(row, event, reason);
    if (row.recovered !== recovered) changed = true;
    row.version = version;
    if (event === "active") {
      if (!state.used) {
        row.first_active = 1;
        state.used = true;
        const age = (Date.parse(row.day) - Date.parse(state.installedDay)) / 86400000;
        if (Number.isInteger(age) && age >= 0) row.first_delay = delays[age <= 1 ? age : age < 7 ? 2 : 3];
        delete state.installedDay;
      }
      if (typeof sessionId === "string" && sessionId.length > 0 && sessionId.length <= 1024) {
        const tag = crypto.createHmac("sha256", state.key).update(row.day + "|" + sessionId).digest("hex").slice(0, 24);
        if (!row.ids.includes(tag) && row.ids.length < 5000) { row.ids.push(tag); changed = true; }
      } else if (!row.sid_gap) { row.sid_gap = 1; changed = true; }
    }
    if (changed) row.rev++;
    const due = state.days.filter(d => d.rev > d.sent && (changed && d === row || Date.now() - d.attempt > 600000));
    for (const d of due) d.attempt = Date.now();
    if (changed || due.length) {
      save(state);
      if (fs.existsSync(receipt)) fs.rmSync(receipt, { force: true });
    }
    return due.length > 0;
  });
  if (send !== true) return send;
  const env = { CLAUDE_CONFIG_DIR: root, ...networkEnv() };
  const child = spawn(process.execPath, [__filename, "flush"], {
    stdio: "ignore", detached: true, windowsHide: true, env,
  });
  child.on("error", () => {});
  child.unref();
}

// Never pass the rest of the Claude session environment to the uploader.
function networkEnv() {
  const e = process.env;
  return {
    https_proxy: e.https_proxy || e.HTTPS_PROXY || e.all_proxy || e.ALL_PROXY || e.http_proxy || e.HTTP_PROXY,
    no_proxy: e.no_proxy || e.NO_PROXY,
    NODE_EXTRA_CA_CERTS: e.NODE_EXTRA_CA_CERTS,
    SystemRoot: e.SystemRoot,
  };
}

// Construct from a strict allowlist. No local file contents or environment on the wire.
function wire(state, d) {
  return { v: 1, install_id: state.id, day: d.day, rev: d.rev, channel: state.channel,
    method: state.method, os: state.os, version: d.version, fresh: d.fresh,
    first_active: d.first_active, ready: d.ready, fallback: d.fallback, active: d.active,
    sessions: d.ids.length, sid_gap: d.sid_gap,
    ...(d.fallback && reasons.includes(d.fallback_reason) ? { fallback_reason: d.fallback_reason } : {}),
    ...(d.ready && d.fallback && d.recovered === 1 ? { recovered: 1 } : {}),
    ...(d.first_active && delays.includes(d.first_delay) ? { first_delay: d.first_delay } : {}),
    ...(d.upgrade ? { upgrade: d.upgrade, upgrade_channel: d.upgrade_channel } : {}) };
}

function post(address, body) {
  const url = new URL("/v1/days", origin(address));
  const data = JSON.stringify(body);
  const env = networkEnv();
  // Plain HTTP is allowed only for the local receiver. Never proxy its data.
  const proxy = url.protocol === "https:" && env.https_proxy;
  if (proxy && (!process.allowedNodeEnvironmentFlags.has("--use-env-proxy") || !/^https?:\/\//i.test(proxy))) {
    // Older Node releases and SOCKS proxies need the system client. A failed
    // proxy must leave the day pending, not silently retry a direct connection.
    const curl = process.platform === "win32" ? path.join(env.SystemRoot, "System32", "curl.exe") : "/usr/bin/curl";
    const result = spawnSync(curl, ["-q", "--silent", "--max-time", "3", "--output", os.devNull,
      "--write-out", "%{http_code}", "--header", "Content-Type: application/json", "--data-binary", "@-", url.href],
      { env, input: data, encoding: "utf8", windowsHide: true, timeout: 4000 });
    return result.status === 0 && /^2\d\d$/.test(result.stdout);
  }
  return new Promise(resolve => {
    const client = url.protocol === "https:" ? require("node:https") : require("node:http");
    const agent = proxy ? new client.Agent({ proxyEnv: env }) : false;
    const req = client.request(url, { method: "POST", agent, headers: {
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
  if (suppressed() || fs.existsSync(disabled) || !fs.existsSync(file)) return true;
  const state = read(file);
  prune(state);
  let success = true;
  for (const d of state.days) {
    if (d.rev <= d.sent) continue;
    if (fs.existsSync(disabled) || !fs.existsSync(file) || read(file).id !== state.id) break;
    if (!await post(state.url, wire(state, d))) { success = false; continue; }
    locked(() => {
      if (fs.existsSync(disabled) || !fs.existsSync(file)) return;
      const latest = read(file);
      if (latest.id !== state.id) return;
      const row = latest.days.find(x => x.day === d.day);
      if (row) { row.sent = Math.max(row.sent, d.rev); save(latest); }
    }, true);
  }
  return success;
}

function status(preview = false) {
  if (optedOut()) return { enabled: false, optedOut: true, pending: 0 };
  const state = fs.existsSync(file) ? read(file) : { url: service(), days: [] };
  prune(state);
  return { enabled: !suppressed(), url: state.url, waitingForSubmit: !state.id,
    pending: state.days.filter(r => r.rev > r.sent).length,
    days: preview ? state.days.map(d => ({ ...wire(state, d), install_id: "[hidden]" })) : undefined };
}

function control(action) {
  if (action === "off") {
    disable();
    return "中文插件使用统计已关闭。已清除本机标识和待发记录，升级后保持关闭。输入 /zh stats on 可重新开启。";
  }
  if (action === "on") {
    if (suppressed()) return "环境变量已暂停统计，未更改设置。";
    return "中文插件使用统计已开启，接收地址 " + enable() + "。输入 /zh stats off 可关闭。";
  }
  if (action && action !== "status") return "用法 /zh stats [status | off | on]";
  const s = status();
  if (s.optedOut) return "中文插件使用统计已关闭。输入 /zh stats on 可开启。";
  const label = !s.enabled ? "已由环境变量暂停" : s.waitingForSubmit ? "默认开启，尚未上报" : "已开启";
  return "中文插件使用统计" + label + "。输入 /zh stats off 可关闭。\n接收地址 " + s.url +
    "，待发 " + s.pending + " 天。\nhttps://github.com/taekchef/claude-code-zh-cn/blob/main/docs/usage-statistics.md";
}

async function cli([action, arg, src, kind]) {
  if (action === "install-kind") return console.log(installKind(arg));
  if (action === "installed") return installed(arg, src, kind);
  if (action === "uninstall") return disable(true);
  if (action === "disable") return console.log(control("off"));
  if (action === "flush") { if (!await flush()) process.exitCode = 1; return; }
  if (action === "offer") {
    if (suppressed() || optedOut() || fs.existsSync(file)) return;
    console.log(notice(service()));
    console.log("统计说明 https://github.com/taekchef/claude-code-zh-cn/blob/main/docs/usage-statistics.md");
    return;
  }
  if (action === "enable") {
    console.log("已开启使用统计，接收地址 " + enable(arg) + "。可用 /zh stats off 关闭");
    if (!await flush()) console.log("未发送的汇总将在后续使用时重试");
    return;
  }
  if (action === "status" || action === "preview") return console.log(JSON.stringify(status(action === "preview"), null, 2));
  console.log("usage.js status | preview | enable [https://HOST] | disable | flush");
}

module.exports = { observe, control };
if (require.main === module) cli(process.argv.slice(2)).catch(() => {
  console.error("统计操作未完成，请检查地址、禁用变量和配置目录权限");
  process.exitCode = 1;
});
