"use strict";

// 模拟 Marketplace 的安装目录和持久化数据，只运行随插件发布的 Hook。不会调用安装器。
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");

function verifyMarketplace({ source, version, platform, workDir, env }) {
  const repo = path.resolve(__dirname, "..");
  const patch = require("./version-patches.js").selectPatch(repo, platform, version);
  // 新版候选必须先通过官方包验证、发布索引，才能测试命中与 Windows 退出交接。
  if (!patch.verified) return;
  const home = fs.mkdtempSync(path.join(workDir, "marketplace-"));
  try {
    const config = path.join(home, ".claude");
    const id = "cc-zh-cn@claude-code-zh-cn";
    const cache = path.join(config, "plugins", "cache", "claude-code-zh-cn", "cc-zh-cn", "verification");
    const state = path.join(config, "plugins", "data", id);
    const win = platform === "win32-x64";
    const bin = path.join(home, "upstream bin");
    const target = path.join(bin, win ? "claude.exe" : "claude");
    fs.mkdirSync(bin);
    fs.mkdirSync(state, { recursive: true });
    fs.cpSync(path.join(repo, "plugin"), cache, { recursive: true });
    fs.writeFileSync(path.join(config, "plugins/installed_plugins.json"), JSON.stringify({
      version: 2, plugins: { [id]: [{ scope: "user", installPath: cache }] },
    }));
    fs.writeFileSync(path.join(config, "settings.json"), JSON.stringify({ enabledPlugins: { [id]: true } }));
    fs.copyFileSync(source, target);
    fs.chmodSync(target, 0o755);
    const vars = { ...env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: config, CLAUDE_PLUGIN_ROOT: cache,
      CLAUDE_PLUGIN_DATA: state, PATH: bin + path.delimiter + env.PATH, ZH_CN_DISABLE_AUTO_UPDATE: "1",
      DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" };
    for (const key of ["ZH_CN_REAL_CLAUDE", "ZH_CN_PRELAUNCH", "ZH_CN_LAUNCHER_BIN_DIR", "ZH_CN_MARKETPLACE_SOURCE"]) delete vars[key];
    const opts = { env: vars, cwd: home, timeout: 180000, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] };
    const run = (script, args, input = "") => execFileSync(process.execPath, [path.join(cache, script), ...args], { ...opts, input });
    const { hash } = require(path.join(cache, "scripts/native-repair.js"));
    const original = hash(target);
    const output = JSON.parse(run("hooks/session-start.js", [], JSON.stringify({ hook_event_name: "SessionStart", source: "startup" })));
    assert.equal(output.hookSpecificOutput.hookEventName, "SessionStart");
    if (win) {
      assert.equal(hash(target), original, "SessionStart must leave the running Windows EXE untouched");
      // 使用已退出的真实子进程，复现 SessionEnd 后台进程等待父进程退出后的处理。
      const child = spawnSync(process.execPath, ["-e", ""], opts);
      assert.equal(child.status, 0);
      run("hooks/session-end.js", ["--finish", String(child.pid)]);
    }
    const reason = path.join(state, ".native-repair-error");
    assert.notEqual(hash(target), original, fs.existsSync(reason) ? fs.readFileSync(reason, "utf8") : output.systemMessage);
    const receipt = JSON.parse(fs.readFileSync(target + ".zh-cn-repair.json", "utf8"));
    assert.equal(receipt.version, version);
    assert.equal(receipt.patchSet, patch.id);
    assert.equal(receipt.sourceHash, original);
    assert.equal(receipt.patchedHash, hash(target));
    assert.match(execFileSync(target, ["--help"], opts), /[\u3400-\u9fff]/u);
    assert.equal(fs.existsSync(path.join(config, "bin", win ? "claude.ps1" : "claude")), false);
    run("scripts/native-repair.js", ["restore", target, state]);
    assert.equal(hash(target), original);
    return "ok";
  } finally {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  }
}

module.exports = { verifyMarketplace };
