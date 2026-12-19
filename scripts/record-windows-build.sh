#!/usr/bin/env bash
# 发布时一次性验证官方清单。用户侧只需随插件分发的 SHA-256 表。
# https://code.claude.com/docs/en/setup#verify-the-manifest-signature
set -euo pipefail
cd "$(dirname "$0")/.."
version="${1:-}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Expected a CC version" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export GNUPGHOME="$work"
base="https://downloads.claude.ai/claude-code-releases/$version/manifest.json"
curl --proto '=https' -fsSL https://downloads.claude.ai/keys/claude-code.asc -o "$work/key"
curl --proto '=https' -fsSL "$base" -o "$work/manifest.json"
curl --proto '=https' -fsSL "$base.sig" -o "$work/signature"
gpg --batch --import "$work/key"
gpg --batch --status-fd 1 --verify "$work/signature" "$work/manifest.json" > "$work/status"
grep -Eq '^\[GNUPG:\] VALIDSIG .* 31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE$' "$work/status"
node - "$version" "$work/manifest.json" <<'NODE'
const fs = require("node:fs");
const [version, file] = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(file));
const build = manifest.platforms["win32-x64"];
const target = "plugin/patches/windows-builds.json";
const builds = JSON.parse(fs.readFileSync(target));
if (manifest.version !== version || build?.binary !== "claude.exe" || !/^[a-f0-9]{64}$/.test(build.checksum)
    || !require("./plugin/support-window.json").windowsNativeExperimental.versions.includes(version)
    || (builds[version] && builds[version] !== build.checksum)) throw Error("Windows 官方版本或指纹不符");
builds[version] = build.checksum;
fs.writeFileSync(target, JSON.stringify(builds, null, 2) + "\n");
NODE
