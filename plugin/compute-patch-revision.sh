#!/usr/bin/env bash

compute_patch_revision() {
    local root="${1:?compute_patch_revision requires a root path}"

    node - "$root" <<'NODE'
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const root = process.argv[2];
// 与 scripts/install-json-helper.js 的 PATCH_REVISION_FILES 保持一致（后者为权威来源）
const files = [
  "patch-cli.sh",
  "patch-cli.js",
  "cli-translations.json",
  "bun-binary-io.js",
  "compute-patch-revision.sh",
  "scripts/patch-bytecode.js",
  "scripts/patch-aot.js",
  "scripts/native-repair.js",
  "scripts/version-patches.js",
  "patches/index.json",
];
const hash = crypto.createHash("sha256");

for (const file of files) {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) continue;
  hash.update(file);
  hash.update("\0");
  hash.update(fs.readFileSync(target));
  hash.update("\0");
}

process.stdout.write(hash.digest("hex").slice(0, 16));
NODE
}
