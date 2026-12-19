"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { fingerprint } = require("../scripts/version-patches.js");

// 安装与 Hook 测试在隔离副本中替换了二进制读写器和补丁脚本。只登记测试副本的真实指纹。
module.exports = function indexFixture(plugin) {
  const current = fingerprint(plugin);
  const group = {};
  for (const entry of Object.values(JSON.parse(fs.readFileSync(path.join(plugin, "support-window.json"))))) {
    const platform = entry.platform || "npm";
    group[platform] = [...new Set([...(group[platform] || []), ...entry.versions])];
  }
  fs.writeFileSync(path.join(plugin, "patches/index.json"), JSON.stringify({ current, sets: { [current]: group } }));
};
