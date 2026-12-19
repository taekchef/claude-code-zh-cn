"use strict";

// 只读取随插件分发的规则。平台与版本精确匹配，不访问网络，不执行索引提供的任意路径。
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const files = ["patch-cli.sh", "patch-cli.js", "cli-translations.json", "bun-binary-io.js",
  "scripts/patch-bytecode.js", "scripts/patch-aot.js"];

function fingerprint(root) {
  const hash = crypto.createHash("sha256");
  for (const file of files) {
    hash.update(file).update("\0").update(fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n")).update("\0");
  }
  return hash.digest("hex");
}

function selectPatch(root, platform, version) {
  const plugin = fs.existsSync(path.join(root, "plugin", ".claude-plugin", "plugin.json"))
    ? path.join(root, "plugin") : root;
  const supportFile = path.join(plugin, "support-window.json");
  const fallback = { root, id: "provisional", verified: false };
  // 独立维护工具和未公布的版本继续走现有的本机自检，绝不套用相邻版本的历史包。
  if (!fs.existsSync(supportFile) && !fs.existsSync(path.join(plugin, "patches")) &&
      !fs.existsSync(path.join(plugin, ".claude-plugin", "plugin.json"))) return fallback;
  const support = JSON.parse(fs.readFileSync(supportFile, "utf8"));
  const supported = platform === "npm" ? support.legacyNpmStable?.versions?.includes(version)
    : Object.values(support).some(entry => entry.platform === platform && entry.versions?.includes(version));
  if (!supported) return fallback;
  const dir = path.join(plugin, "patches");
  const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  const matches = Object.keys(index.sets).filter(id => index.sets[id][platform]?.includes(version));
  if (matches.length !== 1 || !/^[0-9a-f]{64}$/.test(matches[0])) {
    throw Error("没有唯一匹配的中文补丁：" + platform + " " + version);
  }
  const id = matches[0];
  const selected = id === index.current ? root : path.join(dir, id);
  if (fingerprint(selected) !== id) throw Error("中文补丁内容与版本记录不符：" + platform + " " + version);
  return { root: selected, id, verified: true };
}

module.exports = { files, fingerprint, selectPatch };
