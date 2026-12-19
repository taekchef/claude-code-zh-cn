"use strict";

// Windows 的 SessionStart 只留下待处理记录。退出时一次性处理该记录，
// 不拦截命令、不在启动目录写文件，也不在会话期间替换被占用的 EXE。
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const builds = require("../patches/windows-builds.json");
const { hash, languageMode, repair, restore } = require("../scripts/native-repair.js");

function read(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch { return null; }
}

function pendingRequest(state) {
  const request = read(path.join(state, ".native-patch-pending.json"));
  if (request?.reason !== "language-switch" &&
      !(request?.reason === "running-executable-locked" && Object.hasOwn(builds, request.version))) return null;
  const target = request.target;
  if (typeof target !== "string" || !/^[A-Za-z]:[\\/]/.test(target) || !/\.exe$/i.test(target)) return null;
  return target;
}

function matchesBuild(version, sourceHash) {
  if (!/^[a-f0-9]{64}$/.test(sourceHash)) return false;
  // 切换语言的交接记录可能没有版本号，仍必须有完整原始文件的官方指纹。
  return version == null ? Object.values(builds).includes(sourceHash) : builds[version] === sourceHash;
}

function finish(state, target) {
  const config = process.env.CLAUDE_CONFIG_DIR || path.join(require("node:os").homedir(), ".claude");
  const id = "cc-zh-cn@claude-code-zh-cn";
  const entries = read(path.join(config, "plugins", "installed_plugins.json"))?.plugins?.[id];
  if (!entries?.some(entry => entry.scope === "user") ||
      read(path.join(config, "settings.json"))?.enabledPlugins?.[id] !== true) return;
  if (pendingRequest(state) !== target || fs.realpathSync(target) !== target) return;

  // 不信任交接文件中的路径。只允许已核验的发行包，或由同一发行包生成且备份完好的副本。
  const { version } = read(path.join(state, ".native-patch-pending.json")) || {};
  const current = hash(target);
  const receipt = read(target + ".zh-cn-repair.json");
  const patched = receipt?.patchedHash === current && receipt.sourceHash === builds[receipt.version] &&
    typeof receipt.sourceHash === "string" && hash(target + ".zh-cn-backup") === receipt.sourceHash;
  const sourceHash = patched ? receipt.sourceHash : current;
  if (!matchesBuild(version, sourceHash)) return;
  if (languageMode() === "en") {
    if (patched) restore(target, state);
  } else {
    repair(target, state);
  }
  // 还原前已经是原版，或切换请求没有版本号时，普通的修复流程不会消费这条记录。
  if (pendingRequest(state) === target) {
    fs.rmSync(path.join(state, ".native-patch-pending.json"), { force: true });
  }
  fs.rmSync(path.join(state, ".native-repair-error"), { force: true });
}

function main() {
  const state = process.env.CLAUDE_PLUGIN_DATA;
  if (process.platform !== "win32" || !state || process.env.CCZH_DRY_RUN === "1") return;
  const target = pendingRequest(state);
  if (!target) return;
  if (process.argv[2] !== "--finish") {
    const event = JSON.parse(fs.readFileSync(0, "utf8"));
    if (event.hook_event_name !== "SessionEnd" || !["prompt_input_exit", "other"].includes(event.reason)) return;
    const child = spawn(process.execPath, [__filename, "--finish", String(process.ppid)], {
      detached: true, stdio: "ignore", windowsHide: true, cwd: __dirname,
    });
    child.unref();
    return;
  }
  const pid = Number(process.argv[3]);
  if (!Number.isSafeInteger(pid) || pid <= 0) return;
  // SessionEnd 在父进程退出前调用。超过原生修复锁的等待时间，留给下次退出重试。
  const deadline = Date.now() + 30000;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  while (Date.now() < deadline) {
    try { process.kill(pid, 0); }
    catch (error) {
      if (error.code === "ESRCH") finish(state, target);
      return;
    }
    Atomics.wait(wait, 0, 0, 100);
  }
}

module.exports = { pendingRequest, matchesBuild };
if (require.main === module) {
  try { main(); }
  catch (error) {
    try {
      fs.writeFileSync(path.join(process.env.CLAUDE_PLUGIN_DATA, ".native-repair-error"), error.message);
    } catch {}
  }
}
