#!/usr/bin/env node
"use strict";

// 在覆盖 plugin/ 之前保留仍被旧版 CC 引用的规则。规则完全相同时共用一份文件。
const fs = require("node:fs");
const path = require("node:path");
const { files, fingerprint } = require("./version-patches.js");
const { buildSupportWindow } = require("./generate-plugin-support-window.js");

function sync(root, { check = false, refresh } = {}) {
  const plugin = path.join(root, "plugin");
  const dir = path.join(plugin, "patches");
  const indexPath = path.join(dir, "index.json");
  const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
  const support = buildSupportWindow(read(path.join(root, "scripts/upstream-compat.config.json")));
  const old = fs.existsSync(indexPath) ? read(indexPath) : { sets: {} };
  const current = fingerprint(root);
  const sets = {};
  let refreshed = false;
  for (const [key, entry] of Object.entries(support)) {
    const platform = key === "legacyNpmStable" ? "npm" : entry.platform;
    if (!platform) continue;
    for (const version of entry.versions) {
      const oldId = Object.keys(old.sets).find(id => old.sets[id][platform]?.includes(version));
      const live = key.endsWith("NativeExperimental") && version === entry.ceiling;
      const id = !oldId || live || refresh === version ? current : oldId;
      if (refresh === version) refreshed = true;
      const group = sets[id] ??= {};
      const versions = group[platform] ??= [];
      if (!versions.includes(version)) versions.push(version);
    }
  }
  if (refresh && !refreshed) throw Error("未找到要重新适配的 CC 版本：" + refresh);
  for (const id of Object.keys(sets)) {
    if (!/^[0-9a-f]{64}$/.test(id)) throw Error("补丁指纹格式错误");
    if (id === current) continue;
    const archive = path.join(dir, id);
    if (!check && !fs.existsSync(archive) && id === old.current && fingerprint(plugin) === id) {
      const tmp = fs.mkdtempSync(path.join(plugin, ".patch-archive-"));
      try {
        for (const file of files) {
          fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
          fs.copyFileSync(path.join(plugin, file), path.join(tmp, file));
        }
        if (fingerprint(tmp) !== id) throw Error("历史补丁归档失败");
        fs.renameSync(tmp, archive);
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    }
    if (fingerprint(archive) !== id) throw Error("历史补丁已改变：" + id);
  }
  const json = JSON.stringify({ current, sets }, null, 2) + "\n";
  if (check) {
    if (fingerprint(plugin) !== current || fs.readFileSync(indexPath, "utf8").replace(/\r\n/g, "\n") !== json)
      throw Error("补丁包未同步，请运行 bash scripts/sync-payload.sh");
  } else {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(indexPath, json);
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === "--check") &&
      !(args.length === 2 && args[0] === "--refresh" && /^\d+\.\d+\.\d+$/.test(args[1])))
    throw Error("Usage: sync-patch-sets.js [--check | --refresh <version>]");
  sync(path.resolve(__dirname, ".."), { check: args[0] === "--check", refresh: args[1] });
}

module.exports = { sync };
