#!/usr/bin/env node

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync, spawnSync } = require("node:child_process");

const isWindows = process.platform === "win32";
const repoRoot = path.resolve(__dirname, "..");
const defaultConfigPath = path.join(__dirname, "upstream-compat.config.json");
const patchCliPath = path.join(repoRoot, "patch-cli.js");
const translationsPath = path.join(repoRoot, "cli-translations.json");

function execFile(cmd, args, opts) {
  if (isWindows) {
    return execFileSync(cmd, args, { ...opts, shell: true });
  }
  return execFileSync(cmd, args, opts);
}

function spawnFile(cmd, args, opts) {
  return spawnSync(cmd, args, isWindows ? { ...opts, shell: true } : opts);
}

function fail(message) {
  throw new Error(message);
}

function compactError(error) {
  return [error.stderr, error.stdout, error.message]
    .filter(Boolean)
    .map((part) => String(part).trim())
    .filter(Boolean)
    .join("\n");
}

function parseArgs(argv) {
  const args = {
    config: defaultConfigPath,
    failOnSkip: false,
    json: false,
    skipLatest: false,
    nativeMacosArm64: false,
    nativeLinuxX64: false,
    nativeWindowsX64: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--config":
        args.config = argv[++i];
        break;
      case "--baseline":
        args.baseline = argv[++i];
        break;
      case "--fixtures-dir":
        args.fixturesDir = argv[++i];
        break;
      case "--packages-dir":
        args.packagesDir = argv[++i];
        break;
      case "--translations":
        args.translations = argv[++i];
        break;
      case "--latest-version":
        args.latestVersion = argv[++i];
        break;
      case "--skip-latest":
        args.skipLatest = true;
        break;
      case "--fail-on-skip":
        args.failOnSkip = true;
        break;
      case "--verify-install":
        args.verifyInstall = true;
        break;
      case "--native-macos-arm64":
        args.nativeMacosArm64 = true;
        break;
      case "--native-linux-x64":
        args.nativeLinuxX64 = true;
        break;
      case "--native-windows-x64":
        args.nativeWindowsX64 = true;
        break;
      case "--json":
        args.json = true;
        break;
      default:
        fail(`Unknown argument: ${arg}`);
    }
  }

  return args;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseBaselineOverride(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      fail("--baseline JSON value must be an array");
    }
    return parsed.map((value) => String(value));
  }
  return trimmed.split(",").map((part) => part.trim()).filter(Boolean);
}

function normalizeCheckList(entries, kind, options = {}) {
  return (entries || []).map((entry, index) => {
    if (typeof entry === "string") {
      return { kind, id: `${kind}_${index}`, pattern: entry };
    }

    if (!entry || typeof entry !== "object") {
      fail(`Invalid ${kind} entry at index ${index}`);
    }

    if (!entry.id) {
      fail(`Missing id for ${kind} entry at index ${index}`);
    }

    if (!entry.pattern && !entry.regex) {
      fail(`Missing pattern/regex for ${kind} entry "${entry.id}"`);
    }

    return {
      kind,
      id: entry.id,
      ...(options.includeRule ? { rule: entry.rule || null } : {}),
      sourcePattern: entry.sourcePattern || null,
      sourceRegex: entry.sourceRegex || null,
      pattern: entry.pattern || null,
      regex: entry.regex || null,
    };
  });
}

function normalizeDisplayCheckList(entries, kind) {
  return (entries || []).map((entry, index) => {
    if (typeof entry === "string") {
      return { kind, id: `${kind}_${index}`, pattern: entry, command: null };
    }

    if (!entry || typeof entry !== "object") {
      fail(`Invalid ${kind} display audit entry at index ${index}`);
    }

    if (!entry.id) {
      fail(`Missing id for ${kind} display audit entry at index ${index}`);
    }

    if (!entry.pattern && !entry.regex) {
      fail(`Missing pattern/regex for ${kind} display audit entry "${entry.id}"`);
    }

    return {
      kind,
      id: entry.id,
      command: entry.command || null,
      pattern: entry.pattern || null,
      regex: entry.regex || null,
    };
  });
}

function normalizeDisplayAudit(audit) {
  if (!audit) return null;

  const commands = (audit.commands || []).map((command, index) => {
    if (!command || typeof command !== "object") {
      fail(`Invalid display audit command at index ${index}`);
    }
    if (!Array.isArray(command.args)) {
      fail(`Display audit command "${command.id || index}" must define args`);
    }

    return {
      id: command.id || `command_${index}`,
      args: command.args.map(String),
      optional: Boolean(command.optional),
      timeoutMs: command.timeoutMs || audit.timeoutMs || 20000,
    };
  });
  const minCommandCount = Number.isInteger(audit.minCommandCount) ? audit.minCommandCount : commands.length;
  if (minCommandCount < 0 || minCommandCount > commands.length) {
    fail(`displayAudit.minCommandCount must be between 0 and ${commands.length}`);
  }

  return {
    commands,
    minCommandCount,
    blockedPhrases: normalizeDisplayCheckList(audit.blockedPhrases, "display"),
    mustPreserve: normalizeDisplayCheckList(audit.mustPreserve, "display-preserve"),
    allowedEnglishLineRegexes: audit.allowedEnglishLineRegexes || [],
    allowedEnglishTerms: audit.allowedEnglishTerms || [],
    minEnglishWords: audit.minEnglishWords || 2,
    maxUntranslatedLines: Number.isInteger(audit.maxUntranslatedLines) ? audit.maxUntranslatedLines : 0,
  };
}

function loadConfig(configPath) {
  const config = readJson(configPath);
  if (!config.packageName) {
    fail("upstream compat config must define packageName");
  }
  if (!config.baseline || !Array.isArray(config.baseline.versions)) {
    fail("upstream compat config must define baseline.versions");
  }

  return {
    ...config,
    checks: {
      sentinels: normalizeCheckList(config.checks?.sentinels, "sentinel"),
      templateResidues: normalizeCheckList(config.checks?.templateResidues, "template"),
      upstreamTextGuards: normalizeCheckList(config.checks?.upstreamTextGuards, "upstream-text", {
        includeRule: true,
      }),
      displayAudit: normalizeDisplayAudit(config.checks?.displayAudit),
    },
  };
}

function fetchLatestVersion(packageName) {
  const versions = JSON.parse(
    execFile("npm", ["view", packageName, "versions", "--json"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    })
  );
  if (!Array.isArray(versions) || versions.length === 0) {
    fail(`No npm versions returned for ${packageName}`);
  }
  return String(versions[versions.length - 1]);
}

function uniqueVersions(versions) {
  return [...new Set(versions.filter(Boolean).map((value) => String(value)))];
}

function semverParts(version) {
  const match = String(version || "").match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return match.slice(1).map((part) => Number.parseInt(part, 10));
}

function compareSemver(a, b) {
  const left = semverParts(a);
  const right = semverParts(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    const delta = left[index] - right[index];
    if (delta !== 0) return delta;
  }
  return 0;
}

function nativeSupportConfig(config, args) {
  if (args.nativeWindowsX64) {
    return config.support?.windowsNativeExperimental || null;
  }
  if (args.nativeLinuxX64) {
    return config.support?.linuxNativeExperimental || null;
  }
  if (args.nativeMacosArm64) {
    return config.support?.macosNativeExperimental || null;
  }
  return null;
}

function resolveVersions(config, args) {
  const nativeConfig = nativeSupportConfig(config, args);
  const nativeBaseline =
    nativeConfig && nativeConfig.unsupported !== true && Array.isArray(nativeConfig.representatives)
      ? nativeConfig.representatives
      : null;
  const baseline = parseBaselineOverride(args.baseline) || nativeBaseline || config.baseline.versions;
  const versions = uniqueVersions(baseline);

  if (args.skipLatest) {
    return versions;
  }

  if (args.latestVersion) {
    return uniqueVersions([...versions, args.latestVersion]);
  }

  if (config.baseline.includeLatestFromNpm) {
    return uniqueVersions([...versions, fetchLatestVersion(config.packageName)]);
  }

  return versions;
}

function findFixturePackage(fixturesDir, version) {
  const packageDir = path.join(fixturesDir, version, "package");
  if (fs.existsSync(packageDir)) {
    return packageDir;
  }

  const directDir = path.join(fixturesDir, version);
  if (fs.existsSync(directDir)) {
    return directDir;
  }

  fail(`Fixture package for version ${version} not found in ${fixturesDir}`);
}

function downloadedPackageShapeError(packageDir) {
  if (!fs.existsSync(packageDir)) {
    return "missing package/";
  }

  if (!fs.existsSync(path.join(packageDir, "package.json"))) {
    return "missing package.json";
  }

  if (fs.existsSync(path.join(packageDir, "cli.js"))) {
    return null;
  }

  if (fs.existsSync(path.join(packageDir, "claude"))) {
    return null;
  }

  if (fs.existsSync(path.join(packageDir, "claude.exe"))) {
    return null;
  }

  if (fs.existsSync(path.join(packageDir, "bin", "claude.exe"))) {
    return null;
  }

  return "missing cli.js or native executable";
}

function downloadPackage(packageName, version, packagesDir) {
  const safePackageName = packageName.replace(/[^a-zA-Z0-9_.-]+/g, "_");
  const versionRoot = path.join(packagesDir, `${safePackageName}-${version}`);
  const packageDir = path.join(versionRoot, "package");
  if (fs.existsSync(packageDir)) {
    const shapeError = downloadedPackageShapeError(packageDir);
    if (!shapeError) {
      return packageDir;
    }
    fs.rmSync(versionRoot, { recursive: true, force: true });
  }

  fs.mkdirSync(versionRoot, { recursive: true });
  const tarball = execFile("npm", ["pack", `${packageName}@${version}`, "--silent", "--cache", path.join(versionRoot, ".npm")], {
    cwd: versionRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

  execFile("tar", ["-xzf", tarball, "-C", "."], {
    cwd: versionRoot,
    stdio: ["ignore", "ignore", "pipe"],
  });

  fs.rmSync(path.join(versionRoot, tarball), { force: true });
  fs.rmSync(path.join(versionRoot, ".npm"), { recursive: true, force: true });
  if (!fs.existsSync(packageDir)) {
    fail(`Downloaded package ${packageName}@${version} did not unpack to package/`);
  }

  const shapeError = downloadedPackageShapeError(packageDir);
  if (shapeError) {
    fail(`Downloaded package ${packageName}@${version} is incomplete: ${shapeError}`);
  }

  return packageDir;
}

function ensurePrivatePackagesDir(packagesDir) {
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(packagesDir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    fail(`Package cache must be a private directory: ${packagesDir}`);
  }
  if (typeof process.getuid === "function" && stat.uid !== process.getuid()) {
    fail(`Package cache is not owned by the current user: ${packagesDir}`);
  }
  if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
    fail(`Package cache must not be accessible by group or other users: ${packagesDir}`);
  }
}

function resolvePackageName(config, args, version) {
  const nativeConfig = nativeSupportConfig(config, args);
  if ((args.nativeMacosArm64 || args.nativeLinuxX64 || args.nativeWindowsX64) && nativeConfig?.packageName) {
    const floorComparison = nativeConfig.floor ? compareSemver(version, nativeConfig.floor) : null;
    const isKnownRepresentative = (nativeConfig.representatives || []).map(String).includes(String(version));
    if ((floorComparison !== null && floorComparison >= 0) || isKnownRepresentative) {
      return nativeConfig.packageName;
    }
  }

  return config.packageName;
}

function resolvePackageDir(config, args, version) {
  if (args.fixturesDir) {
    return findFixturePackage(args.fixturesDir, version);
  }

  const packagesDir = args.packagesDir || path.join(args.workDir, "packages");
  ensurePrivatePackagesDir(packagesDir);
  return downloadPackage(resolvePackageName(config, args, version), version, packagesDir);
}

function runPatch(cliSource, version, args) {
  const cliFile = path.join(args.workDir, `${version}.cli.js`);
  fs.copyFileSync(cliSource, cliFile);
  const output = execFile("node", [patchCliPath, cliFile, args.translations || translationsPath], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

  return {
    cliFile,
    patchCount: Number.parseInt(output || "0", 10) || 0,
  };
}

function classifyPackage(packageDir) {
  if (fs.existsSync(path.join(packageDir, "cli.js"))) {
    return "legacy";
  }

  if (fs.existsSync(path.join(packageDir, "claude"))) {
    return "native";
  }

  if (fs.existsSync(path.join(packageDir, "claude.exe"))) {
    return "native";
  }

  if (fs.existsSync(path.join(packageDir, "bin", "claude.exe"))) {
    return "native-wrapper";
  }

  return "unknown";
}

function currentNativePlatform() {
  return process.env.CCZH_NATIVE_VERIFY_PLATFORM || `${process.platform}-${process.arch}`;
}

function nativeSkipResult(version, kind, skipReason, extra = {}) {
  return {
    version,
    kind,
    status: "skip",
    patchCount: 0,
    residue: [],
    missingRequired: [],
    skipReason,
    ...extra,
  };
}

function nativeFailResult(version, kind, error, extra = {}) {
  return {
    version,
    kind,
    status: "fail",
    patchCount: 0,
    residue: [],
    missingRequired: [],
    error,
    ...extra,
  };
}

function checkNativeDeps(binaryIoPath) {
  if (process.env.CCZH_NATIVE_FORCE_DEPS) {
    return process.env.CCZH_NATIVE_FORCE_DEPS;
  }

  return execFile("node", [binaryIoPath, "check-deps"], {
    cwd: repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

// 在原版程序上直接调用市场插件的 Hook，不安装启动器，不依赖已打过的界面补丁。
function verifySessionReports(binary, home) {
  const plugin = path.join(repoRoot, "plugin");
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_BIN: binary, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    DISABLE_AUTOUPDATER: "1", DISABLE_TELEMETRY: "1",
  };
  for (const [prompt, expected] of [
    ["/zh doctor", /Claude Code 诊断[\s\S]*平台：/],
    ["/cc-zh-cn:zh plugin validate .", /发现 1 个错误[\s\S]*目录中没有清单文件[\s\S]*校验失败[\s\S]*命令退出码：1/],
    ["/zh remote-control --help", /按 \S+ 可在 same-dir 和 worktree 间切换/],
    ["/zh agents list", /实际传入了 1 个[\s\S]*命令退出码：1/],
  ]) {
    // 临时 HOME 仍会让 doctor 调用 security 试写钥匙串。Node 和 Claude 都用绝对路径启动。
    const macDoctor = process.platform === "darwin" && prompt === "/zh doctor";
    const output = JSON.parse(execFileSync(process.execPath, [path.join(plugin, "hooks", "user-prompt-submit.js")], {
      cwd: home, env: macDoctor ? { ...env, PATH: "/var/empty" } : env,
      input: JSON.stringify({ prompt }), encoding: "utf8", timeout: 120000,
    }));
    if (output.continue !== false || !expected.test(output.stopReason)) fail(`本地中文报告校验失败：${prompt}`);
    if (macDoctor && !output.stopReason.includes("无法运行钥匙串工具")) {
      fail("macOS 诊断测试未报告钥匙串工具不可用，请检查测试隔离和中文提示");
    }
  }
}

// 直接调用原生文件。这里不能经过启动器或 /zh，否则会漏掉市场安装的回退。
function verifyDirectReports(original, translated, home, version) {
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", NO_COLOR: "1",
  };
  function run(binary, args) {
    const macDoctor = process.platform === "darwin" && args[0] === "doctor";
    const result = spawnSync(binary, args, {
      cwd: home, env: macDoctor ? { ...env, PATH: "/var/empty" } : env,
      encoding: "utf8", windowsHide: true, timeout: 60000,
    });
    if (result.error || result.signal || result.status === null) fail(`原生命令未完成：${args.join(" ")}`);
    return result;
  }
  const checks = [
    [["doctor"], 0, /Claude Code 诊断[\s\S]*提交：[a-f0-9]+[\s\S]*平台：[\s\S]*路径：/],
    [["plugin", "validate", "."], 1, /正在校验 plugin 清单：[\s\S]*发现 1 error[\s\S]*校验失败/],
    [["remote-control", "--help"], 0, /在 same-dir 和 worktree 间切换/],
    [["agents", "list"], 1, /位置参数过多[\s\S]*'agents'/],
  ];
  if (compareSemver(version, "2.1.353") >= 0) {
    checks.push(
      [["plugin", "migrate", "--help"], 0, /迁移到新的插件市场[\s\S]*--yes[\s\S]*执行迁移/],
      [["plugin", "search", "--help"], 0, /在 Anthropic 目录中搜索可安装的插件/],
      [["plugin", "disable", "--help"], 0, /默认开启的内置插件除外/],
    );
  }
  for (const [args, status, pattern] of checks) {
    const result = run(translated, args);
    if (args[0] === "doctor") {
      const before = run(original, args);
      const commit = before.stdout.match(/^Commit: ([0-9a-f]{12})\r?$/m)?.[1];
      if (before.status !== status || !commit || result.stdout.match(/^提交：([0-9a-f]{12})\r?$/m)?.[1] !== commit) {
        fail("doctor 中文报告的提交号或退出码与原版不符");
      }
    }
    if (result.status !== status || !pattern.test(args[0] === "agents" ? result.stderr : result.stdout)) {
      fail(`原生中文报告或退出码有误：${args.join(" ")}`);
    }
  }
  const sample = path.join(home, "sample plugin", ".claude-plugin");
  fs.mkdirSync(sample, { recursive: true });
  fs.writeFileSync(path.join(sample, "plugin.json"), JSON.stringify({ name: "sample" }));
  for (const args of [
    ["plugin", "validate", ".", "--json"],
    ["plugin", "validate", "sample plugin", "--profile", "directory", "--json"],
    ["agents", "--json"],
  ]) {
    const before = run(original, args), after = run(translated, args);
    JSON.parse(before.stdout);
    if (before.status !== after.status || before.stdout !== after.stdout || before.stderr !== after.stderr) {
      fail(`原生命令 JSON 或退出码发生变化：${args.join(" ")}`);
    }
  }
}

function runNativeVerification(config, args, version, packageDir, kind) {
  if (!args.nativeMacosArm64 && !args.nativeLinuxX64 && !args.nativeWindowsX64) {
    return nativeSkipResult(version, kind, "native verification not enabled");
  }

  const expectedPlatform = args.nativeWindowsX64 ? "win32-x64" : args.nativeLinuxX64 ? "linux-x64" : "darwin-arm64";
  if (currentNativePlatform() !== expectedPlatform) {
    if (args.nativeWindowsX64) {
      return nativeSkipResult(version, kind, "native verification requires Windows x64");
    }
    if (args.nativeLinuxX64) {
      return nativeSkipResult(version, kind, "native verification requires Linux x64");
    }
    return nativeSkipResult(version, kind, "native verification requires macOS arm64");
  }

  const patch = require("./version-patches.js").selectPatch(repoRoot, expectedPlatform, version);
  const selectedIo = path.join(patch.root, "bun-binary-io.js");
  let depStatus;
  try {
    depStatus = checkNativeDeps(selectedIo);
  } catch (error) {
    return nativeSkipResult(version, kind, `node-lief dependency check failed: ${compactError(error)}`);
  }

  if (depStatus !== "ok") {
    return nativeSkipResult(version, kind, "node-lief dependency missing");
  }

  const canVerifyNativePackage = kind === "native" || (args.nativeWindowsX64 && kind === "native-wrapper");
  if (!canVerifyNativePackage) {
    return nativeSkipResult(version, kind, "native verification requires platform package");
  }

  const windowsRootBinary = path.join(packageDir, "claude.exe");
  const binaryPath = args.nativeWindowsX64
    ? (fs.existsSync(windowsRootBinary) ? windowsRootBinary : path.join(packageDir, "bin", "claude.exe"))
    : path.join(packageDir, "claude");
  const tmpDir = args.workDir;
  const extractedJs = path.join(tmpDir, "extracted.js");
  const patchedBinary = path.join(tmpDir, args.nativeWindowsX64 ? "claude-patched.exe" : "claude-patched");

  try {
    const selectedTranslations = args.translations || path.join(patch.root, "cli-translations.json");
    const detectOutput = execFile("node", [selectedIo, "detect", binaryPath], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();

    if (!detectOutput.startsWith("native-bun:")) {
      return nativeFailResult(version, kind, `native detect returned ${detectOutput || "empty"}`, {
        nativeVerification: {
          packageName: resolvePackageName(config, args, version),
          platform: expectedPlatform,
          detect: detectOutput || "empty",
        },
      });
    }

    const container = execFile("node", [selectedIo, "probe", binaryPath], {
      cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    fs.copyFileSync(binaryPath, patchedBinary);
    fs.chmodSync(patchedBinary, 0o755);
    let patchCount, bytecodePatch, bytecodeLifecycle;
    let residue = [], missingRequired = [];
    if (container === "bytecode") {
      const engine = path.join(patch.root, "scripts", "patch-bytecode.js");
      const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
      const originalHash = hash(patchedBinary);
      const emptyTranslations = path.join(tmpDir, "empty-translations.json");
      fs.writeFileSync(emptyTranslations, "[]");
      const noMatch = spawnFile("node", [engine, "patch", patchedBinary, emptyTranslations, "--json", "--main-table-only"], { encoding: "utf8" });
      if (noMatch.status === 0 || hash(patchedBinary) !== originalHash) fail("bytecode no-match must fail without changing the executable");
      bytecodePatch = JSON.parse(execFile("node", [engine, "patch", patchedBinary, selectedTranslations, "--json"], {
        cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      }));
      patchCount = bytecodePatch.patched;
      const patchedHash = hash(patchedBinary);
      const repeated = JSON.parse(execFile("node", [engine, "patch", patchedBinary, selectedTranslations, "--json"], { encoding: "utf8" }));
      if (repeated.changed !== false || hash(patchedBinary) !== patchedHash) fail("repeated bytecode patch changed the executable");
      bytecodeLifecycle = { noMatch: "ok", repeat: "ok", originalHash };
    } else {
      execFile("node", [selectedIo, "extract", binaryPath, extractedJs], {
        cwd: repoRoot, stdio: ["ignore", "ignore", "pipe"],
      });
      const original = fs.readFileSync(extractedJs, "utf8");
      const patchOutput = execFile("bash", [path.join(patch.root, "patch-cli.sh"), extractedJs], {
        cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
      }).trim();
      patchCount = Number.parseInt(patchOutput || "0", 10) || 0;
      const patched = fs.readFileSync(extractedJs, "utf8");
      residue = collectResidue(patched, config.checks);
      missingRequired = collectMissingRequired(original, patched, config.checks);
      execFile("node", [selectedIo, "repack", patchedBinary, extractedJs], {
        cwd: repoRoot, stdio: ["ignore", "ignore", "pipe"],
      });
    }
    if (process.platform === "darwin" && args.nativeMacosArm64) {
      execFile("codesign", ["--verify", "--strict", "--verbose=4", patchedBinary], {
        cwd: repoRoot,
        stdio: ["ignore", "ignore", "pipe"],
      });
    }

    const tempHome = path.join(tmpDir, "home");
    fs.mkdirSync(tempHome, { recursive: true });
    const versionOutput = execFile(patchedBinary, ["--version"], {
      cwd: tmpDir,
      encoding: "utf8",
      timeout: 20000,
      env: {
        ...process.env,
        HOME: tempHome,
        XDG_CONFIG_HOME: path.join(tempHome, ".config"),
        XDG_CACHE_HOME: path.join(tempHome, ".cache"),
        XDG_DATA_HOME: path.join(tempHome, ".local", "share"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    const displayAudit = runDisplayAudit(config, {
      run: (runArgs, runtimeOptions) =>
        spawnFile(patchedBinary, runArgs, {
          ...runtimeOptions,
          encoding: "utf8",
        }),
    });

    const assessment = assessCompatibility(
      residue,
      missingRequired,
      displayAudit,
      patchCount <= 0 || !versionOutput.includes(version)
    );
    if (bytecodeLifecycle) {
      const checkReports = args.verifyInstall && require("../plugin/scripts/terminal-report.js").reportVersions.has(version);
      if (checkReports) verifyDirectReports(binaryPath, patchedBinary, tempHome, version);
      execFile("node", [path.join(repoRoot, "scripts", "patch-bytecode.js"), "restore", patchedBinary], { stdio: ["ignore", "ignore", "pipe"] });
      const restoredHash = crypto.createHash("sha256").update(fs.readFileSync(patchedBinary)).digest("hex");
      if (restoredHash !== bytecodeLifecycle.originalHash) fail("bytecode uninstall did not restore the original executable");
      bytecodeLifecycle = { noMatch: "ok", repeat: "ok", uninstall: "ok" };
      if (args.verifyInstall) {
        if (checkReports) {
          bytecodeLifecycle.directReports = "ok";
          verifySessionReports(patchedBinary, tempHome);
          bytecodeLifecycle.sessionReports = "ok";
        }
        Object.assign(bytecodeLifecycle, JSON.parse(execFile("node", [path.join(repoRoot, "scripts", "verify-native-install.js"), patchedBinary], {
          encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
        })));
      }
    }

    const marketplace = args.verifyInstall && patch.verified
      ? require("./verify-marketplace-install.js").verifyMarketplace({
          source: binaryPath, version, platform: expectedPlatform, workDir: tmpDir, env: process.env,
        })
      : undefined;

    return {
      version,
      kind,
      ...assessment,
      patchCount,
      residue,
      missingRequired,
      nativeVerification: {
        patchSet: patch.id, marketplace,
        packageName: resolvePackageName(config, args, version),
        platform: expectedPlatform,
        detect: detectOutput.split(":")[0],
        container,
        extract: container === "bytecode" ? "not-applicable" : "ok",
        repack: container === "bytecode" ? "not-applicable" : "ok",
        ...(bytecodePatch ? { bytecodePatch: "ok", bytecodeTranslations: bytecodePatch, bytecodeLifecycle } : {}),
        codeSignature: args.nativeLinuxX64 ? "not-required" : "ok",
        versionOutput,
      },
      ...(displayAudit ? { displayAudit } : {}),
    };
  } catch (error) {
    return nativeFailResult(version, kind, compactError(error), {
      nativeVerification: {
        packageName: resolvePackageName(config, args, version),
        platform: expectedPlatform,
      },
    });
  }
}

function collectResidue(text, checks) {
  const residue = [];
  for (const check of [...checks.sentinels, ...checks.templateResidues]) {
    if (check.pattern && text.includes(check.pattern)) {
      residue.push({
        kind: check.kind,
        id: check.id,
        match: check.pattern,
      });
      continue;
    }

    if (check.regex) {
      const pattern = new RegExp(check.regex, "g");
      const match = text.match(pattern);
      if (match && match[0]) {
        residue.push({
          kind: check.kind,
          id: check.id,
          match: match[0],
        });
      }
    }
  }

  return residue;
}

function checkMatches(text, check, source = false) {
  const pattern = source ? check.sourcePattern : check.pattern;
  const regex = source ? check.sourceRegex : check.regex;
  const normalizedText = text.replace(/\r\n?/g, "\n");

  if (pattern && normalizedText.includes(pattern.replace(/\r\n?/g, "\n"))) {
    return true;
  }

  if (regex) {
    const compiled = new RegExp(regex, "g");
    return compiled.test(normalizedText);
  }

  return false;
}

function collectMissingRequired(originalText, patchedText, checks) {
  const missing = [];
  for (const check of checks.upstreamTextGuards) {
    const hasSourceMatcher = Boolean(check.sourcePattern || check.sourceRegex);
    if (hasSourceMatcher && !checkMatches(originalText, check, true)) {
      continue;
    }
    if (!hasSourceMatcher && !checkMatches(originalText, check)) {
      continue;
    }
    if (checkMatches(patchedText, check)) {
      continue;
    }

    missing.push({
      kind: check.kind,
      id: check.id,
      rule: check.rule || "required",
      match: check.pattern || check.regex,
    });
  }

  return missing;
}

function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
}

function commandMatches(check, commandId) {
  return !check.command || check.command === commandId;
}

function displayCheckMatches(text, check) {
  if (check.pattern && text.includes(check.pattern)) {
    return check.pattern;
  }

  if (check.regex) {
    const compiled = new RegExp(check.regex, "g");
    const match = text.match(compiled);
    if (match && match[0]) {
      return match[0];
    }
  }

  return null;
}

function hasCjk(text) {
  return /[\u3400-\u9fff]/.test(text);
}

function removeAllowedEnglishTerms(text, audit) {
  let result = text;
  for (const term of audit.allowedEnglishTerms) {
    // 只移除完整术语，避免 PR 把 --system-prompt 和 prompt_suggestion 拆成英文残片。
    result = result.replace(new RegExp(`\\b${escapeRegExp(term)}\\b`, "gi"), " ");
  }
  return result;
}

function isLikelyUntranslatedLine(line, audit, allowedLineRegexes) {
  const trimmed = stripAnsi(line).trim();
  if (!trimmed) {
    return false;
  }

  if (allowedLineRegexes.some((regex) => regex.test(trimmed))) {
    return false;
  }

  const hasChineseText = hasCjk(trimmed);
  const userText = trimmed.replace(/^\s*(?:[-\w|,]+(?:\s+(?:<[^>]+>|\[[^\]]+\]|\S+))*\s{2,})/, " ");
  const scrubbed = removeAllowedEnglishTerms(userText, audit)
    .replace(/`[^`]*`/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/'[^']*'/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/--?[A-Za-z0-9][A-Za-z0-9-]*/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\b[A-Z][A-Z0-9_]{1,}\b/g, " ")
    .replace(/\b[A-Za-z]:[\\/][^\s]+/g, " ")
    .replace(/[~./][^\s]*/g, " ")
    .replace(/[\u3400-\u9fff]+/g, " ")
    .replace(/[{}[\]():,|=+*#$\\]/g, " ");

  // is、in、or 和 to 也是下方识别中英文混排的词，不能在分词时丢掉。
  const words = scrubbed.match(/[A-Za-z][A-Za-z']+/g) || [];
  const naturalWords = words.filter((word) => word !== word.toUpperCase());
  if (naturalWords.length < audit.minEnglishWords) {
    return false;
  }

  if (!hasChineseText) {
    return true;
  }

  const mixedPhraseIndicators = new Set([
    "are",
    "from",
    "ignored",
    "import",
    "include",
    "includes",
    "in",
    "is",
    "list",
    "load",
    "only",
    "or",
    "shown",
    "that",
    "to",
    "use",
  ]);
  return naturalWords.some((word) => mixedPhraseIndicators.has(word.toLowerCase()));
}

function auditDisplayText(output, audit, commandId) {
  const issues = [];
  const allowedLineRegexes = audit.allowedEnglishLineRegexes.map((pattern) => new RegExp(pattern));

  for (const check of audit.blockedPhrases) {
    if (!commandMatches(check, commandId)) continue;
    const match = displayCheckMatches(output, check);
    if (!match) continue;
    issues.push({
      kind: check.kind,
      id: check.id,
      command: commandId,
      match,
    });
  }

  for (const check of audit.mustPreserve) {
    if (!commandMatches(check, commandId)) continue;
    const match = displayCheckMatches(output, check);
    if (match) continue;
    issues.push({
      kind: check.kind,
      id: check.id,
      command: commandId,
      match: check.pattern || check.regex,
    });
  }

  const lines = output.split(/\r?\n/);
  const untranslatedLineIssues = [];
  lines.forEach((line, index) => {
    if (!isLikelyUntranslatedLine(line, audit, allowedLineRegexes)) {
      return;
    }

    untranslatedLineIssues.push({
      kind: "display-untranslated-line",
      id: `${commandId}_line_${index + 1}`,
      command: commandId,
      match: stripAnsi(line).trim(),
    });
  });

  if (untranslatedLineIssues.length > audit.maxUntranslatedLines) {
    issues.push(...untranslatedLineIssues.slice(audit.maxUntranslatedLines));
  }

  return issues;
}

function isDisplayCoverageIssue(issue) {
  return issue?.kind === "display" || issue?.kind === "display-untranslated-line";
}

function isolatedRuntimeEnv(tmpDir) {
  const home = path.join(tmpDir, "home");
  fs.mkdirSync(home, { recursive: true });
  return {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: path.join(home, ".config"),
    XDG_CACHE_HOME: path.join(home, ".cache"),
    XDG_DATA_HOME: path.join(home, ".local", "share"),
    NO_COLOR: "1",
    FORCE_COLOR: "0",
    CI: "1",
  };
}

function runDisplayAudit(config, runtime) {
  const audit = config.checks.displayAudit;
  if (!audit || audit.commands.length === 0) {
    return null;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-display-audit-"));
  try {
    return auditCommands(audit, runtime, tmpDir);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function auditCommands(audit, runtime, tmpDir) {
  const commands = [], issues = [];
  const env = isolatedRuntimeEnv(tmpDir);

  for (const command of audit.commands) {
    const result = runtime.run(command.args, {
      cwd: tmpDir,
      env,
      timeout: command.timeoutMs,
    });
    const stdout = result.stdout || "";
    const stderr = result.stderr || "";
    const output = `${stdout}${stderr ? `\n${stderr}` : ""}`;
    const commandSummary = {
      id: command.id,
      args: command.args,
      status: result.status,
    };

    if (result.error) {
      if (command.optional) {
        commands.push({ ...commandSummary, audit: "skip", error: result.error.message });
        continue;
      }

      const issue = {
        kind: "display-command",
        id: `${command.id}_error`,
        command: command.id,
        match: result.error.message,
      };
      issues.push(issue);
      commands.push({ ...commandSummary, audit: "fail", issueCount: 1 });
      continue;
    }

    if (result.status !== 0) {
      if (command.optional) {
        commands.push({ ...commandSummary, audit: "skip" });
        continue;
      }

      const issue = {
        kind: "display-command",
        id: `${command.id}_exit_${result.status}`,
        command: command.id,
        match: output.trim().slice(0, 300),
      };
      issues.push(issue);
      commands.push({ ...commandSummary, audit: "fail", issueCount: 1 });
      continue;
    }

    const commandIssues = auditDisplayText(output, audit, command.id);
    const commandFailures = commandIssues.filter((issue) => !isDisplayCoverageIssue(issue));
    const commandWarnings = commandIssues.filter(isDisplayCoverageIssue);
    issues.push(...commandIssues);
    commands.push({
      ...commandSummary,
      audit: commandFailures.length > 0 ? "fail" : commandWarnings.length > 0 ? "partial" : "pass",
      issueCount: commandIssues.length,
      warningCount: commandWarnings.length,
    });
  }

  const commandCount = commands.filter((command) => command.audit !== "skip").length;
  if (commandCount < audit.minCommandCount) {
    const skipped = commands
      .filter((command) => command.audit === "skip")
      .map((command) => command.id)
      .join(", ");
    issues.push({
      kind: "display-command-count",
      id: "minimum_display_surfaces",
      match: `expected at least ${audit.minCommandCount} audited surfaces, got ${commandCount}; skipped: ${skipped || "-"}`,
    });
  }

  const warnings = issues.filter(isDisplayCoverageIssue);
  const failures = issues.filter((issue) => !isDisplayCoverageIssue(issue));

  return {
    status: failures.length > 0 ? "fail" : warnings.length > 0 ? "partial" : "pass",
    commandCount,
    issueCount: issues.length,
    warningCount: warnings.length,
    failureCount: failures.length,
    commands,
    issues,
    warnings,
    failures,
  };
}

function assessCompatibility(residue, missingRequired, displayAudit, extraHardFailure = false) {
  const residueWarnings = residue.filter((issue) => issue.kind === "sentinel" || issue.kind === "template");
  const residueFailures = residue.filter((issue) => issue.kind !== "sentinel" && issue.kind !== "template");
  const missingWarnings = missingRequired.filter((issue) => issue.rule === "translate");
  const missingFailures = missingRequired.filter((issue) => issue.rule !== "translate");
  const displayWarnings = displayAudit?.warnings || [];
  const coverageIssues = [
    ...residueWarnings.map((issue) => ({ source: "residue", ...issue })),
    ...missingWarnings.map((issue) => ({ source: "upstream-text", ...issue })),
    ...displayWarnings.map((issue) => ({ source: "display-audit", ...issue })),
  ];
  const hardFailure =
    extraHardFailure ||
    residueFailures.length > 0 ||
    missingFailures.length > 0 ||
    displayAudit?.status === "fail";

  return {
    status: hardFailure ? "fail" : "pass",
    runtimeStatus: hardFailure ? "fail" : "pass",
    coverage: {
      status: coverageIssues.length > 0 ? "partial" : "complete",
      issueCount: coverageIssues.length,
      issues: coverageIssues,
    },
  };
}

function evaluateVersion(config, args, version) {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-upstream-compat-"));
  const originalPath = process.env.PATH;
  try {
    if (process.platform === "darwin") {
      // 补丁自检和帮助命令也会预读登录信息。仅在本次验证里拒绝 security，保留其他工具。
      const bin = path.join(workDir, "bin");
      fs.mkdirSync(bin);
      fs.symlinkSync("/usr/bin/false", path.join(bin, "security"));
      process.env.PATH = bin + path.delimiter + originalPath;
    }
    return verifyPackage(config, { ...args, workDir }, version);
  } finally {
    if (process.platform === "darwin") process.env.PATH = originalPath;
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function verifyPackage(config, args, version) {
  const packageDir = resolvePackageDir(config, args, version);
  const kind = classifyPackage(packageDir);

  if (kind !== "legacy") {
    if (kind === "native" || kind === "native-wrapper") {
      return runNativeVerification(config, args, version, packageDir, kind);
    }

    fail(`Unsupported package shape for version ${version}`);
  }

  const cliSource = path.join(packageDir, "cli.js");
  if (!fs.existsSync(cliSource)) {
    fail(`cli.js not found for version ${version}`);
  }

  const { cliFile, patchCount } = runPatch(cliSource, version, args);
  const patched = fs.readFileSync(cliFile, "utf8");
  const original = fs.readFileSync(cliSource, "utf8");
  const residue = collectResidue(patched, config.checks);
  const missingRequired = collectMissingRequired(original, patched, config.checks);
  const displayAudit = runDisplayAudit(config, {
    run: (runArgs, runtimeOptions) =>
      spawnFile("node", [cliFile, ...runArgs], {
        ...runtimeOptions,
        encoding: "utf8",
      }),
  });

  const assessment = assessCompatibility(residue, missingRequired, displayAudit);
  return {
    version,
    kind,
    ...assessment,
    patchCount,
    residue,
    missingRequired,
    ...(displayAudit ? { displayAudit } : {}),
  };
}

function buildSummary(results) {
  return results.reduce(
    (summary, result) => {
      summary[result.status] = (summary[result.status] || 0) + 1;
      if (result.coverage?.status === "partial") {
        summary.coveragePartial += 1;
      }
      return summary;
    },
    { pass: 0, fail: 0, skip: 0, coveragePartial: 0 }
  );
}

function printHuman(payload) {
  console.log("version\tstatus\tpatches\tresidue");
  for (const result of payload.results) {
    const residueSummary = result.residue.length
      ? result.residue.map((entry) => `${entry.kind}:${entry.id}`).join(",")
      : "-";
    const missingSummary = result.missingRequired.length
      ? result.missingRequired.map((entry) => `${entry.kind}:${entry.id}`).join(",")
      : "-";
    const skipSummary = result.skipReason ? `;skip=${result.skipReason}` : "";
    const coverageSummary = result.coverage?.status === "partial"
      ? `;coverage=partial(${result.coverage.issueCount})`
      : "";
    console.log(
      `${result.version}\t${result.status}\t${result.patchCount}\t${residueSummary};missing=${missingSummary}${coverageSummary}${skipSummary}`
    );
  }
  console.log(
    `summary\tpass=${payload.summary.pass}\tfail=${payload.summary.fail}\tskip=${payload.summary.skip}\tcoveragePartial=${payload.summary.coveragePartial}`
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = loadConfig(path.resolve(args.config));
  const versions = resolveVersions(config, args);
  const results = versions.map((version) => evaluateVersion(config, args, version));
  const payload = {
    packageName: config.packageName,
    baseline: versions,
    results,
    summary: buildSummary(results),
  };

  if (args.json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    printHuman(payload);
  }

  process.exitCode = payload.summary.fail > 0 || (args.failOnSkip && payload.summary.skip > 0) ? 1 : 0;
}

main();
