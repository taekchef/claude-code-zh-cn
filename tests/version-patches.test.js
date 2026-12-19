"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { sync } = require("../scripts/sync-patch-sets.js");
const { files, fingerprint, selectPatch } = require("../scripts/version-patches.js");
const root = path.resolve(__dirname, "..");

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-rules-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const plugin = path.join(dir, "plugin");
  fs.cpSync(path.join(root, "plugin"), plugin, { recursive: true });
  for (const file of [...files, "scripts/upstream-compat.config.json"]) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(dir, file));
  }
  function publish(options = {}) {
    sync(dir, options);
    for (const file of files) fs.copyFileSync(path.join(dir, file), path.join(plugin, file));
    sync(dir, { check: true });
  }
  return { dir, plugin, publish };
}

test("the packaged index covers each published platform and version, offline", () => {
  const bundled = path.join(root, "plugin");
  const index = require("../plugin/patches/index.json");
  const support = require("../plugin/support-window.json");
  const windows = require("../plugin/patches/windows-builds.json");
  assert.deepEqual(Object.keys(windows).sort(), [...support.windowsNativeExperimental.versions].sort());
  assert.ok(Object.values(windows).every(value => /^[0-9a-f]{64}$/.test(value)));
  assert.equal(fingerprint(bundled), index.current);
  sync(root, { check: true });
  for (const [key, cfg] of Object.entries(support)) {
    const platform = key === "legacyNpmStable" ? "npm" : cfg.platform;
    if (!platform) continue;
    for (const version of cfg.versions) {
      assert.equal(Object.values(index.sets).filter(group => group[platform]?.includes(version)).length, 1);
    }
  }
  assert.equal(selectPatch(bundled, "linux-arm64", "2.1.352").verified, false);
  assert.equal(selectPatch(bundled, "win32-x64", "2.1.999").verified, false);
  assert.equal(selectPatch(bundled, "win32-x64", "2.1.115").verified, false);
});

test("a changed engine is archived once and the standalone Marketplace payload follows CC upgrades and downgrades", t => {
  const { dir, plugin, publish } = fixture(t);
  const old = selectPatch(plugin, "npm", "2.1.104");
  const previous = selectPatch(plugin, "linux-x64", "2.1.351");
  const latest = require("../plugin/support-window.json").linuxNativeExperimental.ceiling;
  const table = path.join(dir, "cli-translations.json");
  const updated = JSON.parse(fs.readFileSync(table));
  updated.find(row => row.en === "Edit file").zh = "新版编辑";
  fs.writeFileSync(table, JSON.stringify(updated));
  fs.appendFileSync(path.join(dir, "patch-cli.js"), "\n// changed engine\n");
  publish();
  const active = selectPatch(plugin, "linux-x64", latest);
  assert.equal(active.root, plugin);
  assert.notEqual(active.id, previous.id);
  assert.equal(selectPatch(plugin, "linux-x64", "2.1.351").id, previous.id);
  assert.equal(selectPatch(plugin, "npm", "2.1.104").id, old.id);
  publish({ refresh: "2.1.112" });
  assert.equal(selectPatch(plugin, "npm", "2.1.112").id, active.id);
  // 仅搬走 plugin/，模拟 Marketplace 用户没有仓库脚本、git 记录或启动器。
  const cache = path.join(dir, "cache with spaces");
  fs.renameSync(plugin, cache);
  const cli = path.join(dir, "cli.js");
  const backup = cli + ".zh-cn-backup";
  for (const [version, expected] of [["2.1.104", "编辑文件"], ["2.1.112", "新版编辑"], ["2.1.104", "编辑文件"]]) {
    const input = "// Version: " + version + '\nconst text="Edit file";\n';
    fs.writeFileSync(cli, input);
    const result = spawnSync(process.execPath, [path.join(cache, "patch-cli.js"), cli,
      path.join(cache, "cli-translations.json"), "--backup", backup], { cwd: cache, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(cli, "utf8"), input.replace("Edit file", expected), result.stderr || version);
    assert.equal(fs.readFileSync(backup, "utf8"), input);
  }
  const archive = selectPatch(cache, "npm", "2.1.104").root;
  assert.notEqual(archive, cache);
  fs.appendFileSync(path.join(archive, "patch-cli.js"), "\n// invalid\n");
  const input = '// Version: 2.1.104\nconst text="Edit file";';
  fs.writeFileSync(cli, input);
  const status = path.join(dir, "status");
  const failed = spawnSync(process.execPath, [path.join(cache, "patch-cli.js"), cli,
    path.join(cache, "cli-translations.json"), "--status", status], { encoding: "utf8" });
  assert.match(failed.stderr, /patch-selection-failed/);
  assert.equal(fs.readFileSync(status, "utf8").trim(), "error");
  assert.equal(fs.readFileSync(cli, "utf8"), input);
});

test("trusted versions cannot silently use a different or damaged patch", t => {
  const { plugin } = fixture(t);
  const index = path.join(plugin, "patches/index.json");
  const data = JSON.parse(fs.readFileSync(index));
  delete data.sets[selectPatch(plugin, "npm", "2.1.104").id].npm;
  fs.writeFileSync(index, JSON.stringify(data));
  assert.throws(() => selectPatch(plugin, "npm", "2.1.104"), /唯一匹配/);
  fs.appendFileSync(path.join(plugin, "scripts/patch-bytecode.js"), " ");
  assert.throws(() => selectPatch(plugin, "win32-x64", require("../plugin/support-window.json").windowsNativeExperimental.ceiling), /内容与版本记录不符/);
  fs.unlinkSync(path.join(plugin, "support-window.json"));
  assert.throws(() => selectPatch(plugin, "npm", "2.1.104"), /support-window/);
});
