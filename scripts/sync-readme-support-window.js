#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const defaultReadmePath = path.join(repoRoot, "README.md");
const defaultConfigPath = path.join(repoRoot, "scripts", "upstream-compat.config.json");
const markers = ["badges", "support-systems", "install-advice"];

function fail(message) {
  throw new Error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function parseArgs(argv) {
  const args = {
    write: false,
    readme: defaultReadmePath,
    config: defaultConfigPath,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--write") {
      args.write = true;
      continue;
    }
    if (arg === "--check") {
      args.write = false;
      continue;
    }
    if (arg === "--readme") {
      args.readme = path.resolve(argv[++i]);
      continue;
    }
    if (arg === "--config") {
      args.config = path.resolve(argv[++i]);
      continue;
    }
    if (arg === "-h" || arg === "--help") {
      args.help = true;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return args;
}

function usage() {
  return [
    "Usage: node scripts/sync-readme-support-window.js [--check|--write] [--readme README.md] [--config scripts/upstream-compat.config.json]",
    "",
    "Checks or rewrites README support-window snippets from scripts/upstream-compat.config.json.",
    "Generated blocks:",
    "- README support badges",
    "- README support system choice table",
    "- README install advice table",
    "",
  ].join("\n");
}

function requireEntry(entry, label) {
  if (!entry || typeof entry !== "object") {
    fail(`Missing support entry: ${label}`);
  }
  return entry;
}

function supportEntries(config) {
  const support = config.support || {};
  return {
    npmStable: requireEntry(support.npm?.stable, "support.npm.stable"),
    macosInstaller: requireEntry(
      support.macosOfficialInstaller?.experimental || support.macosOfficialInstaller,
      "support.macosOfficialInstaller"
    ),
    macosNative: support.macosNativeExperimental || null,
    linuxInstaller: requireEntry(support.linuxOfficialInstaller, "support.linuxOfficialInstaller"),
    linuxNative: support.linuxNativeExperimental || null,
    windowsNpm: requireEntry(
      support.windowsNpmPowerShell?.stable || support.windowsNpmPowerShell,
      "support.windowsNpmPowerShell"
    ),
    windowsNative: requireEntry(support.windowsNativeExe, "support.windowsNativeExe"),
    windowsNativeExperimental: support.windowsNativeExperimental || null,
  };
}

function isSemver(version) {
  return /^\d+\.\d+\.\d+$/.test(String(version || ""));
}

function semverParts(version) {
  if (!isSemver(version)) return null;
  return version.split(".").map((part) => Number.parseInt(part, 10));
}

function renderRange(entry) {
  if (!entry || entry.unsupported) return "-";
  if (entry.floor && entry.ceiling) {
    return `${entry.floor} - ${entry.ceiling}`;
  }
  return entry.floor || entry.ceiling || "-";
}

function renderBadgeRange(entry) {
  return renderRange(entry).replace(/ - /g, "--").replace(/\s+/g, "%20");
}

function renderBadges(config) {
  const { npmStable, macosNative, linuxNative, windowsNativeExperimental } = supportEntries(config);
  const lines = [
    `[![npm](https://img.shields.io/badge/npm-${renderBadgeRange(
      npmStable
    )}-green)](./docs/support-matrix.md)`,
  ];

  if (macosNative && macosNative.unsupported !== true) {
    lines.push(
      `[![macOS native](https://img.shields.io/badge/macos%20native-${renderBadgeRange(
        macosNative
      )}-green)](./docs/support-matrix.md)`
    );
  }

  if (linuxNative && linuxNative.unsupported !== true) {
    lines.push(
      `[![Linux native](https://img.shields.io/badge/linux%20native-${renderBadgeRange(
        linuxNative
      )}-green)](./docs/support-matrix.md)`
    );
  }

  if (windowsNativeExperimental && windowsNativeExperimental.unsupported !== true) {
    lines.push(
      `[![Windows native](https://img.shields.io/badge/windows%20native-${renderBadgeRange(
        windowsNativeExperimental
      )}-green)](./docs/support-matrix.md)`
    );
  }

  return lines.join("\n");
}

const nativeWithoutLief = ["2.1.352", "2.1.353"];

function nativeDependencies(entry, dependency = "node-lief") {
  const verified = nativeWithoutLief.filter((version) =>
    entry.representatives?.includes(version)
  );
  const exception = verified.length ? `已核验的官方版 ${verified.join("、")} 免装，其余构建` : "";
  return `${exception}需要 \`${dependency}\``;
}

function renderSupportSystems(config) {
  const {
    npmStable,
    macosInstaller,
    macosNative,
    linuxNative,
    windowsNpm,
    windowsNativeExperimental,
  } = supportEntries(config);
  const stablePinned = npmStable.ceiling || npmStable.representatives?.at(-1) || npmStable.floor;
  const nativeBoundary = nextMajorBoundary(npmStable);
  const hasExcluded =
    (macosNative?.excluded?.length || 0) + (windowsNativeExperimental?.excluded?.length || 0) > 0;

  return [
    "| 平台 / 安装形态 | 已验证版本窗口 | 说明 |",
    "|------|-----------|------|",
    `| macOS / Linux / WSL · npm 全局安装 | \`${renderRange(npmStable)}\` | 翻译最完整；launcher 启动前自修复 + \`session-start\` 兜底 |`,
    `| macOS · 官方安装器（native） | \`${renderRange(macosInstaller)}\` | 需要 \`node-lief\` |`,
    ...(macosNative && macosNative.unsupported !== true
      ? [
          `| macOS · native binary（arm64） | \`${renderRange(macosNative)}\` 内的已验证版本 | ${nativeDependencies(macosNative)}；个别版本未收录，见支持矩阵 |`,
        ]
      : []),
    ...(linuxNative && linuxNative.unsupported !== true
      ? [
          `| Linux · native binary（x64 glibc） | \`${renderRange(linuxNative)}\` | ${nativeDependencies(linuxNative, "node-lief >=1.3.0")}；未收录版本先本机验证，不含 arm64、musl |`,
        ]
      : []),
    `| Windows · npm（PowerShell） | \`${renderRange(windowsNpm)}\` | 用 install.ps1，需 PowerShell 5.1+ |`,
    ...(windowsNativeExperimental && windowsNativeExperimental.unsupported !== true
      ? [
          `| Windows · native .exe（x64） | \`${renderRange(windowsNativeExperimental)}\` 内的已验证版本 | ${nativeDependencies(windowsNativeExperimental)}；个别版本未收录，见支持矩阵 |`,
        ]
      : [
          "| Windows · native .exe（x64） | 暂无已验证版本 | 会明确跳过 CLI Patch，仅 Layer 1~3 生效 |",
        ]),
    "| Linux · 其他官方安装器形态 | 暂无已验证版本 | 仅 Layer 1~3 生效 |",
    "",
    "> - **macOS / Windows 版本号不是运行门禁**：高于已知 native 下限、且仍能被识别的新版会先在本机临时副本上翻译并执行启动自检；通过后才替换。已有词条继续中文，新文案原样保留英文。",
    ...(linuxNative && linuxNative.unsupported !== true
      ? [
          `> - **Linux 本机验证**：Linux x64 glibc 的未收录版本先按程序结构和启动自检验证；不支持 arm64、musl，不代表未来版本全量兼容。`,
        ]
      : []),
    "> - **失败不伤 CLI**：补丁、重打包或启动自检任一步失败，都会保留或恢复原文件；失败只影响中文覆盖，不影响 Claude Code 使用。",
    "> - **Windows** 请正常退出所有 Claude Code 窗口。用户范围的 Marketplace 插件会在退出后核对版本与官方程序的 SHA-256，再应用匹配的补丁。部分旧版仍需 node-lief。已安装启动器的用户仍可在下次启动时自动完成自检和汉化。",
    "> - **格式变化才停手**：如果未来版本不再是可识别的 native 格式、依赖缺失、提取失败或启动自检失败，只跳过 Layer 4，Layer 1~3 继续生效。",
    "> - **矩阵只记录证据**：纯上游兼容证据可以更新支持矩阵，不要求插件升版；只有插件代码、翻译或 manifest 变化才发布新版。",
    `> - **已验证版本完整清单**${hasExcluded ? "（含个别未收录版本）" : ""}见 [docs/support-matrix.md](./docs/support-matrix.md)，由脚本自动生成。`,
    `> - Claude Code 从 \`${nativeBoundary}\` 起 npm 主包切换为 native binary，不再包含旧的 \`cli.js\`；要最完整的翻译请用 \`npm install -g @anthropic-ai/claude-code@${stablePinned}\`。`,
  ].join("\n");
}

function nextMajorBoundary(entry) {
  const ceiling = entry.ceiling || entry.representatives?.at(-1);
  const parts = semverParts(ceiling);
  if (!parts) return "2.1.113";
  parts[2] += 1;
  return parts.join(".");
}

function renderInstallAdvice(config) {
  const { npmStable, macosInstaller, macosNative, linuxNative, windowsNativeExperimental } = supportEntries(config);
  const stablePinned = npmStable.ceiling || npmStable.representatives?.at(-1) || npmStable.floor;
  const macosInstallerPinned = macosInstaller.ceiling || stablePinned;

  return [
    "| 安装方式 | 中文化程度 |",
    "|---------|-----------|",
    `| \`npm install -g @anthropic-ai/claude-code@${stablePinned}\` | 最完整（推荐） |`,
    "| `npm install -g @anthropic-ai/claude-code`（latest） | macOS / Windows native 新版先本机自检；Linux x64 glibc 新版先本机自检 |",
    `| \`curl -fsSL https://claude.ai/install.sh \\| bash -s ${macosInstallerPinned}\` | 官方安装器指定已验证旧版本（需要 \`node-lief\`） |`,
    "| `curl -fsSL https://claude.ai/install.sh \\| sh`（latest） | macOS 新版先本机自检；Linux x64 glibc 新版先本机自检 |",
    ...(linuxNative && linuxNative.unsupported !== true
      ? [
          `| \`curl -fsSL https://claude.ai/install.sh \\| bash -s ${linuxNative.ceiling}\` | Linux x64 glibc 已验证版本（${nativeWithoutLief.includes(linuxNative.ceiling) ? "已核验的官方版免装 `node-lief`" : "需要 `node-lief >=1.3.0`"}）；不含 arm64、musl 或未验证版本 |`,
        ]
      : []),
    ...(windowsNativeExperimental && windowsNativeExperimental.unsupported !== true
      ? [
          `| \`powershell -File install.ps1\` | Windows：旧 npm cli.js 最完整；native .exe \`${renderRange(windowsNativeExperimental)}\` 内的已验证版本，${nativeDependencies(windowsNativeExperimental)} |`,
        ]
      : [
          "| `powershell -File install.ps1` | Windows：旧 npm cli.js 最完整；native .exe 会跳过 CLI Patch |",
        ]),
    ...(macosNative && macosNative.unsupported !== true
      ? [
          "",
          `> **native binary 说明**：官方安装器和新版 npm 包安装的是原生程序。插件会按容器格式翻译：源码构建提取并写回 JS，字节码构建在原字符串占位内写入中文；译文超过占位长度时保留英文。两条路径均在启动自检通过后记录成功，macOS 还会重新签名。已验证版本见[支持矩阵](./docs/support-matrix.md)，不代表完整中文覆盖。${linuxNative && linuxNative.unsupported !== true ? `Linux x64 glibc 未收录版本须通过本机验证，需要 \`node-lief >=1.3.0\`。` : ""}Windows 更新 Claude Code 后，请正常退出所有 Claude Code 窗口。`,
        ]
      : []),
    "",
    "安装脚本会自动检测安装方式，无需手动选择。",
  ].join("\n");
}

function renderBlocks(config) {
  return {
    badges: renderBadges(config),
    "support-systems": renderSupportSystems(config),
    "install-advice": renderInstallAdvice(config),
  };
}

function replaceBlock(text, name, body) {
  const start = `<!-- readme-support-window:${name}:start -->`;
  const end = `<!-- readme-support-window:${name}:end -->`;
  const startIndex = text.indexOf(start);
  const endIndex = text.indexOf(end);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    fail(`README missing generated block markers for ${name}`);
  }

  return `${text.slice(0, startIndex + start.length)}\n${body}\n${text.slice(endIndex)}`;
}

function syncReadme(text, config) {
  const blocks = renderBlocks(config);
  let next = text;
  for (const name of markers) {
    next = replaceBlock(next, name, blocks[name]);
  }
  return next;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(usage());
    return;
  }

  const config = readJson(args.config);
  const original = fs.readFileSync(args.readme, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  const normalizedOriginal = original.replace(/\r\n?/g, "\n");
  const normalizedNext = syncReadme(normalizedOriginal, config);

  if (normalizedNext !== normalizedOriginal) {
    if (args.write) {
      fs.writeFileSync(args.readme, normalizedNext.replace(/\n/g, newline));
      process.stdout.write(`readme support window updated: ${path.relative(repoRoot, args.readme)}\n`);
    } else {
      console.error(`${path.relative(repoRoot, args.readme)}: README support window is stale`);
      console.error("run `node scripts/sync-readme-support-window.js --write` to refresh README");
      process.exit(1);
    }
  }

  process.stdout.write("readme support window OK\n");
}

try {
  main();
} catch (error) {
  console.error(`sync-readme-support-window: ${error.message}`);
  process.exit(1);
}
