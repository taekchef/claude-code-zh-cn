const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repoRoot = path.resolve(__dirname, "..");
const compatScript = path.join(repoRoot, "scripts", "verify-upstream-compat.js");
const productionConfig = path.join(repoRoot, "scripts", "upstream-compat.config.json");
const fixtureConfig = path.join(__dirname, "upstream-compat-fixtures", "config.json");
const fixturesDir = path.join(__dirname, "upstream-compat-fixtures", "packages");
const translationsFile = path.join(repoRoot, "cli-translations.json");
const posixOnly = process.platform === "win32" ? "requires a POSIX shell environment" : false;

function withPrependedPath(env, directory) {
  const inheritedPath = env.Path || env.PATH || "";
  const updatedPath = [directory, inheritedPath].filter(Boolean).join(path.delimiter);
  return {
    ...env,
    PATH: updatedPath,
    Path: updatedPath,
  };
}

function spawnCompat(args, options = {}) {
  const env = options.env || process.env;
  const childEnv = {
    ...env,
  };
  childEnv.Path = childEnv.Path || childEnv.PATH;
  return spawnSync(process.execPath, args, {
    ...options,
    env: childEnv,
  });
}

function runCompat(args = [], env = {}) {
  const childEnv = {
    ...process.env,
    ...env,
  };
  childEnv.Path = childEnv.Path || childEnv.PATH;
  return spawnSync(
    process.execPath,
    [compatScript, "--config", fixtureConfig, "--fixtures-dir", fixturesDir, ...args],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: childEnv,
    }
  );
}

function writePr10StyleTranslations() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-pr10-translations-"));
  const target = path.join(dir, "cli-translations.json");
  const entries = JSON.parse(fs.readFileSync(translationsFile, "utf8"))
    .filter((entry) => !entry.en.includes("Ultrareview launched for"))
    .filter((entry) => !entry.en.includes("This review bills as Extra Usage"));

  for (const entry of entries) {
    if (entry.en === "Advisor Tool") {
      entry.zh = "顾问工具";
    }
  }

  fs.writeFileSync(target, `${JSON.stringify(entries, null, 2)}\n`);
  return target;
}

function writeTranslationsWithout(englishFragment) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-missing-translation-"));
  const target = path.join(dir, "cli-translations.json");
  const entries = JSON.parse(fs.readFileSync(translationsFile, "utf8"))
    .filter((entry) => !entry.en.includes(englishFragment));
  fs.writeFileSync(target, `${JSON.stringify(entries, null, 2)}\n`);
  return target;
}

test("verify-upstream-compat rejects a shared package cache", { skip: process.platform === "win32" }, () => {
  const packagesDir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-insecure-cache-"));
  fs.chmodSync(packagesDir, 0o777);

  const result = spawnCompat(
    [compatScript, "--config", fixtureConfig, "--packages-dir", packagesDir, "--baseline", "1.0.0", "--skip-latest"],
    { cwd: repoRoot, encoding: "utf8" }
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must not be accessible by group or other users/);
});

test("verify-upstream-compat supports --baseline override without touching config", () => {
  const result = runCompat(["--baseline", "1.0.0", "--skip-latest", "--json"]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.deepEqual(
    payload.results.map((entry) => entry.version),
    ["1.0.0"]
  );
  assert.equal(payload.summary.pass, 1);
  assert.equal(payload.summary.fail, 0);
});

test("wrapped help keeps protocol tokens intact and still flags English prose beside them", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-wrapped-help-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const config = JSON.parse(fs.readFileSync(productionConfig, "utf8"));
  const audit = config.checks.displayAudit;
  audit.commands = [{ id: "sample_help", args: ["--help"] }];
  const sample = [
    "--system-prompt[-file]、--append-system-prompt[-file]、--add-dir（CLAUDE.md",
    "file_abc:doc.txt file_def:img.png）",
    "parent_tool_use_id 字段中标明父级工具调用的 ID",
    "prompt_suggestion",
    "开启 Claude in Chrome",
    "插件名@市场名",
  ];
  const leaks = [
    "--system-prompt[-file] Set the system prompt",
    "file_abc:doc.txt file_def:img.png download these files",
    "parent_tool_use_id is missing",
    "prompt_suggestion is enabled",
    "plugin@marketplace Install a plugin",
    "Claude in Chrome is enabled",
    "Pro tip", // 普通单词开头的 Pr 不能被当作独立的 PR。
  ];
  fs.mkdirSync(path.join(dir, "1.0.0"));
  fs.writeFileSync(path.join(dir, "1.0.0", "cli.js"),
    `console.log(${JSON.stringify([...sample, ...leaks].join("\n"))});`);
  const configPath = path.join(dir, "config.json");
  fs.writeFileSync(configPath, JSON.stringify(config));
  const result = runCompat(["--config", configPath, "--fixtures-dir", dir, "--baseline", "1.0.0", "--skip-latest", "--json"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const [entry] = JSON.parse(result.stdout).results;
  assert.deepEqual(entry.coverage.issues.map(issue => issue.match), leaks);
});

test("verify-upstream-compat appends latest version and reports display residue as partial coverage", () => {
  const result = runCompat(["--baseline", "1.0.0,1.0.1", "--latest-version", "1.0.2", "--json"]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.deepEqual(
    payload.results.map((entry) => entry.version),
    ["1.0.0", "1.0.1", "1.0.2"]
  );

  const partial = payload.results.find((entry) => entry.version === "1.0.1");
  assert.ok(partial, "expected 1.0.1 to be present in matrix output");
  assert.equal(partial.status, "pass");
  assert.equal(partial.runtimeStatus, "pass");
  assert.equal(partial.coverage.status, "partial");
  assert.deepEqual(partial.residue, [
    {
      kind: "sentinel",
      id: "future_probe",
      match: "Future untranslated probe",
    },
  ]);
  assert.deepEqual(partial.coverage.issues, [
    {
      source: "residue",
      kind: "sentinel",
      id: "future_probe",
      match: "Future untranslated probe",
    },
  ]);
});

test("verify-upstream-compat shows partial coverage in human-readable output", () => {
  const result = runCompat(["--baseline", "1.0.1", "--skip-latest"]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /1\.0\.1\tpass[\s\S]*coverage=partial\(1\)/);
  assert.match(result.stdout, /summary[\s\S]*coveragePartial=1/);
});

test("verify-upstream-compat reports a visible template residue as partial coverage", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-template-residue-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "1.0.1-template-residue", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    "#!/usr/bin/env node\nconsole.log(`Dynamic duration for ${42}`);\n"
  );

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  config.baseline = { versions: ["1.0.1-template-residue"], includeLatestFromNpm: false };
  config.checks.templateResidues = [
    { id: "dynamic_duration", pattern: "Dynamic duration for" },
  ];
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    { cwd: repoRoot, encoding: "utf8", env: process.env }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const [entry] = JSON.parse(result.stdout).results;
  assert.equal(entry.status, "pass");
  assert.equal(entry.runtimeStatus, "pass");
  assert.equal(entry.coverage.status, "partial");
  assert.deepEqual(entry.coverage.issues, [
    {
      source: "residue",
      kind: "template",
      id: "dynamic_duration",
      match: "Dynamic duration for",
    },
  ]);
});

test("verify-upstream-compat passes the 2.1.112 high-risk upstream text sample", () => {
  const result = runCompat(["--baseline", "2.1.112-risk", "--skip-latest", "--json"]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [risk] = payload.results;

  assert.equal(risk.version, "2.1.112-risk");
  assert.equal(risk.status, "pass");
  assert.deepEqual(risk.residue, []);
  assert.deepEqual(risk.missingRequired, []);
});

test("verify-upstream-compat reports a missing translate rule as partial coverage", () => {
  const translations = writeTranslationsWithout("Stop ultrareview");
  const result = runCompat([
    "--baseline",
    "2.1.112-risk",
    "--skip-latest",
    "--translations",
    translations,
    "--json",
  ]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const [risk] = JSON.parse(result.stdout).results;

  assert.equal(risk.status, "pass");
  assert.equal(risk.runtimeStatus, "pass");
  assert.equal(risk.coverage.status, "partial");
  assert.deepEqual(risk.missingRequired, [
    {
      kind: "upstream-text",
      id: "stop_ultrareview_label",
      rule: "translate",
      match: 'label:"停止 ultrareview"',
    },
  ]);
  assert.deepEqual(risk.coverage.issues, [
    {
      source: "upstream-text",
      kind: "upstream-text",
      id: "stop_ultrareview_label",
      rule: "translate",
      match: 'label:"停止 ultrareview"',
    },
  ]);
});

test("verify-upstream-compat catches PR #10-style high-risk text regressions", () => {
  const badTranslations = writePr10StyleTranslations();
  const result = runCompat([
    "--baseline",
    "2.1.112-risk",
    "--skip-latest",
    "--translations",
    badTranslations,
    "--json",
  ]);

  assert.equal(result.status, 1, "PR #10-style translations should fail the upstream text guard");
  const payload = JSON.parse(result.stdout);
  const [risk] = payload.results;

  assert.equal(risk.version, "2.1.112-risk");
  assert.equal(risk.status, "fail");
  assert.deepEqual(risk.missingRequired, [
    {
      kind: "upstream-text",
      id: "advisor_prompt_tool_name",
      rule: "preserve",
      match: "# Advisor Tool\n\nYou have access to an \\`advisor\\` tool",
    },
    {
      kind: "upstream-text",
      id: "advisor_dialog_title",
      rule: "preserve",
      match: "title:\"Advisor Tool\"",
    },
    {
      kind: "upstream-text",
      id: "ultrareview_billing_template",
      rule: "template",
      match: "body:`本次 review 会按 Extra Usage 计费（\\$\\{[^}]+\\}）。`",
    },
    {
      kind: "upstream-text",
      id: "ultrareview_launch_template",
      rule: "template",
      match:
        "text:`\\$\\{[^}]+\\}Ultrareview 已为 \\$\\{[^}]+\\} 启动（\\$\\{[^}]+\\}，云端运行）。跟踪：\\$\\{[^}]+\\}\\$\\{[^}]+\\}`",
    },
  ]);
});

test("verify-upstream-compat classifies native package shape", () => {
  const result = runCompat(["--baseline", "2.1.123-native-fixture", "--skip-latest", "--json"]);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;

  assert.equal(native.version, "2.1.123-native-fixture");
  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.equal(native.patchCount, 0);
  assert.deepEqual(native.residue, []);
  assert.match(native.skipReason, /native verification not enabled/);
  assert.equal(payload.summary.skip, 1);
});

test("verify-upstream-compat accepts native macOS flag and skips on non-macOS arm64", () => {
  const result = runCompat(
    ["--baseline", "2.1.123-native-fixture", "--skip-latest", "--native-macos-arm64", "--json"],
    { CCZH_NATIVE_VERIFY_PLATFORM: "linux-x64" }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;

  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.match(native.skipReason, /requires macOS arm64/);
});

test("verify-upstream-compat reports missing node-lief as native dependency skip", () => {
  const env = {
    CCZH_NATIVE_VERIFY_PLATFORM: "darwin-arm64",
    CCZH_NATIVE_FORCE_DEPS: "missing",
  };
  const args = ["--baseline", "2.1.123-native-fixture", "--skip-latest", "--native-macos-arm64", "--json"];
  const result = runCompat(args, env);

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;

  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.match(native.skipReason, /node-lief/);

  const strictResult = runCompat([...args, "--fail-on-skip"], env);
  assert.equal(strictResult.status, 1, strictResult.stderr || strictResult.stdout);
});

test("verify-upstream-compat patches and audits the Linux platform package", { skip: posixOnly }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-linux-native-"));
  const packagesDir = path.join(tmp, "cache");
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const packageDir = path.join(
    packagesDir,
    "_anthropic-ai_claude-code-linux-x64-2.1.220",
    "package"
  );
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "package.json"),
    JSON.stringify({ name: "@anthropic-ai/claude-code-linux-x64", version: "2.1.220" })
  );
  fs.writeFileSync(path.join(packageDir, "claude"), "fake ELF\n");

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  config.baseline = { versions: ["1.0.0"], includeLatestFromNpm: false };
  config.support = {
    linuxNativeExperimental: {
      platform: "linux-x64",
      packageName: "@anthropic-ai/claude-code-linux-x64",
      floor: "2.1.113",
      representatives: ["2.1.220"],
    },
  };
  config.checks = {
    sentinels: [],
    templateResidues: [],
    upstreamTextGuards: [],
    displayAudit: {
      commands: [{ id: "help", args: ["--help"] }],
      mustPreserve: [{ id: "localized_help", pattern: "中文帮助", command: "help" }],
    },
  };
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const fakeBinaryIo = path.join(tmp, "fake-binary-io.js");
  fs.writeFileSync(
    fakeBinaryIo,
    [
      "const fs = require('node:fs');",
      "const command = process.argv[2];",
      "if (command === 'check-deps') process.stdout.write('ok\\n');",
      "else if (command === 'detect') process.stdout.write('native-bun:elf\\n');",
      "else if (command === 'probe') process.stdout.write('source-js');",
      "else if (command === 'extract') fs.writeFileSync(process.argv[4], 'const label=\\\"Stop ultrareview\\\";\\n');",
      "else if (command === 'repack') {",
      "  fs.writeFileSync(process.argv[3], '#!/usr/bin/env node\\nif(process.argv.includes(\\\"--version\\\")) console.log(\\\"2.1.220 (Claude Code)\\\"); else console.log(\\\"中文帮助\\\");\\n');",
      "  fs.chmodSync(process.argv[3], 0o755);",
      "}",
      "else process.exit(2);",
      "",
    ].join("\n")
  );
  const binDir = path.join(tmp, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const fakeNode = path.join(binDir, "node");
  fs.writeFileSync(
    fakeNode,
    [
      "#!/usr/bin/env bash",
      "if [ \"$1\" = \"$CCZH_TEST_BINARY_IO_PATH\" ]; then",
      "  exec \"$CCZH_TEST_REAL_NODE\" \"$CCZH_TEST_FAKE_BINARY_IO\" \"${@:2}\"",
      "fi",
      "exec \"$CCZH_TEST_REAL_NODE\" \"$@\"",
      "",
    ].join("\n")
  );
  fs.chmodSync(fakeNode, 0o755);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--packages-dir", packagesDir, "--skip-latest", "--native-linux-x64", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: withPrependedPath(
        {
          ...process.env,
          CCZH_NATIVE_VERIFY_PLATFORM: "linux-x64",
          CCZH_TEST_BINARY_IO_PATH: path.join(
            require("../scripts/version-patches.js").selectPatch(repoRoot, "linux-x64", "2.1.220").root,
            "bun-binary-io.js"
          ),
          CCZH_TEST_FAKE_BINARY_IO: fakeBinaryIo,
          CCZH_TEST_REAL_NODE: process.execPath,
        },
        binDir
      ),
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.deepEqual(payload.baseline, ["2.1.220"]);
  const [native] = payload.results;
  assert.equal(native.status, "pass");
  assert.ok(native.patchCount > 0);
  assert.equal(native.nativeVerification.packageName, "@anthropic-ai/claude-code-linux-x64");
  assert.equal(native.nativeVerification.platform, "linux-x64");
  assert.equal(native.nativeVerification.codeSignature, "not-required");
  assert.match(native.nativeVerification.versionOutput, /2\.1\.220/);
  assert.equal(native.displayAudit.status, "pass");
  assert.equal(native.displayAudit.commandCount, 1);
});

test("verify-upstream-compat resolves new native macOS candidates to the platform package", { skip: posixOnly }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-native-package-resolve-"));
  const packagesDir = path.join(tmp, "cache");
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const requestsPath = path.join(tmp, "npm-requests.txt");
  const binDir = path.join(tmp, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const fakeNpm = path.join(binDir, "npm");
  fs.writeFileSync(
    fakeNpm,
    [
      "#!/usr/bin/env node",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      "const { execFileSync } = require('node:child_process');",
      "const spec = process.argv[3];",
      "fs.appendFileSync(process.env.CCZH_NPM_REQUESTS, `${spec}\\n`);",
      "const root = process.cwd();",
      "const staging = path.join(root, 'pack-staging');",
      "fs.rmSync(staging, { recursive: true, force: true });",
      "const packageDir = path.join(staging, 'package');",
      "fs.mkdirSync(packageDir, { recursive: true });",
      "const isPlatformPackage = spec.startsWith('@anthropic-ai/claude-code-darwin-arm64@');",
      "fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: spec.replace(/@2\\.1\\.139$/, ''), version: '2.1.139' }));",
      "if (isPlatformPackage) {",
      "  fs.writeFileSync(path.join(packageDir, 'claude'), '#!/bin/sh\\n');",
      "} else {",
      "  fs.mkdirSync(path.join(packageDir, 'bin'), { recursive: true });",
      "  fs.writeFileSync(path.join(packageDir, 'bin', 'claude.exe'), 'wrapper\\n');",
      "}",
      "execFileSync('tar', ['-czf', 'claude-code-2.1.139.tgz', '-C', staging, 'package'], { cwd: root });",
      "process.stdout.write('claude-code-2.1.139.tgz\\n');",
      "",
    ].join("\n")
  );
  fs.chmodSync(fakeNpm, 0o755);

  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["2.1.139"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.checks = {
    sentinels: [],
    templateResidues: [],
    upstreamTextGuards: [],
  };
  fixtureConfigJson.support = {
    macosNativeExperimental: {
      platform: "darwin-arm64",
      packageName: "@anthropic-ai/claude-code-darwin-arm64",
      floor: "2.1.113",
      representatives: ["2.1.138"],
    },
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [
      compatScript,
      "--config",
      configPath,
      "--packages-dir",
      packagesDir,
      "--baseline",
      "2.1.139",
      "--skip-latest",
      "--native-macos-arm64",
      "--json",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: withPrependedPath(
        {
          ...process.env,
          CCZH_NATIVE_VERIFY_PLATFORM: "linux-x64",
          CCZH_NPM_REQUESTS: requestsPath,
        },
        binDir
      ),
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.deepEqual(fs.readFileSync(requestsPath, "utf8").trim().split(/\r?\n/), [
    "@anthropic-ai/claude-code-darwin-arm64@2.1.139",
  ]);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;
  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.match(native.skipReason, /requires macOS arm64/);
});

test("verify-upstream-compat uses Windows native representatives as the default native baseline", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-windows-native-baseline-"));
  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["1.0.0"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.support = {
    windowsNativeExperimental: {
      platform: "win32-x64",
      packageName: "@anthropic-ai/claude-code-win32-x64",
      floor: "2.1.113",
      representatives: ["2.1.123-native-fixture"],
    },
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [
      compatScript,
      "--config",
      configPath,
      "--fixtures-dir",
      fixturesDir,
      "--skip-latest",
      "--native-windows-x64",
      "--json",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        CCZH_NATIVE_VERIFY_PLATFORM: "linux-x64",
      },
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.deepEqual(
    payload.results.map((entry) => entry.version),
    ["2.1.123-native-fixture"]
  );
  const [native] = payload.results;
  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.match(native.skipReason, /requires Windows x64/);
});

test("verify-upstream-compat accepts root-level Windows platform claude.exe packages", { skip: posixOnly }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-windows-root-exe-"));
  const packagesDir = path.join(tmp, "cache");
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const requestsPath = path.join(tmp, "npm-requests.txt");
  const binDir = path.join(tmp, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const fakeNpm = path.join(binDir, "npm");
  fs.writeFileSync(
    fakeNpm,
    [
      "#!/usr/bin/env node",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      "const { execFileSync } = require('node:child_process');",
      "const spec = process.argv[3];",
      "fs.appendFileSync(process.env.CCZH_NPM_REQUESTS, `${spec}\\n`);",
      "const root = process.cwd();",
      "const staging = path.join(root, 'pack-staging');",
      "fs.rmSync(staging, { recursive: true, force: true });",
      "const packageDir = path.join(staging, 'package');",
      "fs.mkdirSync(packageDir, { recursive: true });",
      "fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: '@anthropic-ai/claude-code-win32-x64', version: '2.1.113' }));",
      "fs.writeFileSync(path.join(packageDir, 'claude.exe'), 'MZ fake pe\\n');",
      "execFileSync('tar', ['-czf', 'claude-code-win32-x64-2.1.113.tgz', '-C', staging, 'package'], { cwd: root });",
      "process.stdout.write('claude-code-win32-x64-2.1.113.tgz\\n');",
      "",
    ].join("\n")
  );
  fs.chmodSync(fakeNpm, 0o755);

  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["1.0.0"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.support = {
    windowsNativeExperimental: {
      platform: "win32-x64",
      packageName: "@anthropic-ai/claude-code-win32-x64",
      floor: "2.1.113",
      representatives: ["2.1.113"],
    },
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [
      compatScript,
      "--config",
      configPath,
      "--packages-dir",
      packagesDir,
      "--skip-latest",
      "--native-windows-x64",
      "--json",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: withPrependedPath(
        {
          ...process.env,
          CCZH_NATIVE_VERIFY_PLATFORM: "linux-x64",
          CCZH_NPM_REQUESTS: requestsPath,
        },
        binDir
      ),
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const packageRequests = fs
    .readFileSync(requestsPath, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter((request) => request.startsWith("@anthropic-ai/"));
  assert.deepEqual(packageRequests, ["@anthropic-ai/claude-code-win32-x64@2.1.113"]);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;
  assert.equal(native.kind, "native");
  assert.equal(native.status, "skip");
  assert.match(native.skipReason, /requires Windows x64/);
});

test("verify-upstream-compat verifies Windows native-wrapper packages", { skip: posixOnly }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-windows-wrapper-exe-"));
  const packagesDir = path.join(tmp, "cache");
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const requestsPath = path.join(tmp, "npm-requests.txt");
  const binDir = path.join(tmp, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const fakeNpm = path.join(binDir, "npm");
  fs.writeFileSync(
    fakeNpm,
    [
      "#!/usr/bin/env node",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      "const { execFileSync } = require('node:child_process');",
      "const spec = process.argv[3];",
      "fs.appendFileSync(process.env.CCZH_NPM_REQUESTS, `${spec}\\n`);",
      "const root = process.cwd();",
      "const staging = path.join(root, 'pack-staging');",
      "fs.rmSync(staging, { recursive: true, force: true });",
      "const packageDir = path.join(staging, 'package');",
      "fs.mkdirSync(path.join(packageDir, 'bin'), { recursive: true });",
      "fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: '@anthropic-ai/claude-code-win32-x64', version: '2.1.113' }));",
      "fs.writeFileSync(path.join(packageDir, 'bin', 'claude.exe'), 'MZ fake wrapper pe\\n');",
      "execFileSync('tar', ['-czf', 'claude-code-win32-x64-2.1.113.tgz', '-C', staging, 'package'], { cwd: root });",
      "process.stdout.write('claude-code-win32-x64-2.1.113.tgz\\n');",
      "",
    ].join("\n")
  );
  fs.chmodSync(fakeNpm, 0o755);

  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["1.0.0"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.support = {
    windowsNativeExperimental: {
      platform: "win32-x64",
      packageName: "@anthropic-ai/claude-code-win32-x64",
      floor: "2.1.113",
      representatives: ["2.1.113"],
    },
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [
      compatScript,
      "--config",
      configPath,
      "--packages-dir",
      packagesDir,
      "--skip-latest",
      "--native-windows-x64",
      "--json",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: withPrependedPath(
        {
          ...process.env,
          CCZH_NATIVE_FORCE_DEPS: "ok",
          CCZH_NATIVE_VERIFY_PLATFORM: "win32-x64",
          CCZH_NPM_REQUESTS: requestsPath,
        },
        binDir
      ),
    }
  );

  assert.equal(result.status, 1, "fake wrapper binary should reach native verification and fail detection");
  const packageRequests = fs
    .readFileSync(requestsPath, "utf8")
    .trim()
    .split(/\r?\n/)
    .filter((request) => request.startsWith("@anthropic-ai/"));
  assert.deepEqual(packageRequests, ["@anthropic-ai/claude-code-win32-x64@2.1.113"]);
  const payload = JSON.parse(result.stdout);
  const [native] = payload.results;
  assert.equal(native.kind, "native-wrapper");
  assert.equal(native.status, "fail");
  assert.doesNotMatch(native.error, /requires platform package/);
  assert.equal(native.nativeVerification.platform, "win32-x64");
});

test("verify-upstream-compat keeps runtime green and reports partial coverage for user-visible English", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-display-audit-config-"));
  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["1.0.3-display"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.checks.displayAudit = {
    commands: [{ id: "top_help", args: ["--help"] }],
    blockedPhrases: [
      {
        id: "future_display_sentence",
        pattern: "Future display-only untranslated sentence",
      },
    ],
    maxUntranslatedLines: 0,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixturesDir, "--skip-latest", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: process.env,
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [entry] = payload.results;

  assert.equal(entry.version, "1.0.3-display");
  assert.equal(entry.status, "pass");
  assert.equal(entry.runtimeStatus, "pass");
  assert.equal(entry.coverage.status, "partial");
  assert.equal(payload.summary.pass, 1);
  assert.equal(payload.summary.fail, 0);
  assert.equal(payload.summary.coveragePartial, 1);
  assert.equal(entry.displayAudit.status, "partial");
  assert.equal(entry.displayAudit.warningCount, 3);
  assert.deepEqual(entry.displayAudit.issues, [
    {
      kind: "display",
      id: "future_display_sentence",
      command: "top_help",
      match: "Future display-only untranslated sentence",
    },
    {
      kind: "display-untranslated-line",
      id: "top_help_line_4",
      command: "top_help",
      match: "--future                                          Future display-only untranslated sentence",
    },
    {
      kind: "display-untranslated-line",
      id: "top_help_line_5",
      command: "top_help",
      match: "--mixed                                           Load MCP 服务器 from JSON files or strings",
    },
  ]);
});

test("verify-upstream-compat hard-fails when syntax prevents a required help command from running", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-display-command-failure-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "1.0.4-help-failure", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    "#!/usr/bin/env node\nif (process.argv.includes('--help')) {\n"
  );

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  config.baseline = { versions: ["1.0.4-help-failure"], includeLatestFromNpm: false };
  config.checks.displayAudit = {
    commands: [{ id: "top_help", args: ["--help"] }],
    maxUntranslatedLines: 0,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    { cwd: repoRoot, encoding: "utf8", env: process.env }
  );

  assert.equal(result.status, 1);
  const [entry] = JSON.parse(result.stdout).results;
  assert.equal(entry.status, "fail");
  assert.equal(entry.runtimeStatus, "fail");
  assert.equal(entry.coverage.status, "complete");
  assert.equal(entry.displayAudit.status, "fail");
  assert.equal(entry.displayAudit.issues[0].kind, "display-command");
});

test("verify-upstream-compat hard-fails when a must-preserve display term disappears", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-display-preserve-failure-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "1.0.4-preserve-failure", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    "#!/usr/bin/env node\nconsole.log('用法：claude [选项]');\nprocess.exit(0);\n"
  );

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  config.baseline = { versions: ["1.0.4-preserve-failure"], includeLatestFromNpm: false };
  config.checks.displayAudit = {
    commands: [{ id: "top_help", args: ["--help"] }],
    mustPreserve: [{ id: "top_model_flag", command: "top_help", pattern: "--model" }],
    maxUntranslatedLines: 0,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    { cwd: repoRoot, encoding: "utf8", env: process.env }
  );

  assert.equal(result.status, 1);
  const [entry] = JSON.parse(result.stdout).results;
  assert.equal(entry.status, "fail");
  assert.equal(entry.runtimeStatus, "fail");
  assert.equal(entry.coverage.status, "complete");
  assert.equal(entry.displayAudit.status, "fail");
  assert.equal(entry.displayAudit.issues[0].kind, "display-preserve");
});

test("verify-upstream-compat fails when display audit silently skips expected surfaces", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-display-count-config-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "1.0.4-display-count", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    [
      "#!/usr/bin/env node",
      "if (process.argv[2] === '--help') {",
      "  console.log('用法：claude [options]');",
      "  process.exit(0);",
      "}",
      "process.exit(2);",
      "",
    ].join("\n")
  );

  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: ["1.0.4-display-count"],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.checks.displayAudit = {
    minCommandCount: 2,
    commands: [
      { id: "top_help", args: ["--help"] },
      { id: "missing_help", args: ["missing", "--help"], optional: true },
    ],
    maxUntranslatedLines: 0,
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: process.env,
    }
  );

  assert.equal(result.status, 1, "skipped display surfaces should block generated matrix drift");
  const payload = JSON.parse(result.stdout);
  const [entry] = payload.results;

  assert.equal(entry.status, "fail");
  assert.equal(entry.runtimeStatus, "fail");
  assert.equal(entry.coverage.status, "complete");
  assert.equal(entry.displayAudit.status, "fail");
  assert.equal(entry.displayAudit.commandCount, 1);
  assert.match(entry.displayAudit.issues[0].match, /expected at least 2 audited surfaces, got 1/);
});

test("production upstream compat config guards issue #70 native permission UI residues", () => {
  const config = JSON.parse(fs.readFileSync(productionConfig, "utf8"));
  const guardIds = new Set([
    ...(config.checks.sentinels || []).map((entry) => entry.id),
    ...(config.checks.templateResidues || []).map((entry) => entry.id),
    ...(config.checks.upstreamTextGuards || []).map((entry) => entry.id),
  ]);

  assert.deepEqual(
    [
      "native_permission_title",
      "native_permission_title_unsandboxed_residue",
      "native_permission_waiting_escaped",
      "native_permission_yes_option_label",
      "native_permission_no_option_label",
      "native_permission_dont_ask_again_prefix",
      "compact_duration_zero_seconds",
      "compact_duration_template_units",
    ].filter((id) => !guardIds.has(id)),
    []
  );
});

test("production upstream compat config guards issue #80 visible native residues", () => {
  const config = JSON.parse(fs.readFileSync(productionConfig, "utf8"));
  const guardIds = new Set([
    ...(config.checks.sentinels || []).map((entry) => entry.id),
    ...(config.checks.templateResidues || []).map((entry) => entry.id),
    ...(config.checks.upstreamTextGuards || []).map((entry) => entry.id),
  ]);

  assert.deepEqual(
    [
      "issue80_jetbrains_install_notice",
      "issue80_model_switch_notice",
      "issue80_model_session_scope_notice",
      "issue80_code_review_command_description",
      "issue80_simplify_command_description",
      "issue80_advisor_command_description",
      "issue80_background_command_description",
      "issue80_clear_command_description",
      "issue80_batch_command_description",
      "issue80_claude_in_chrome_command_description",
      "issue80_fewer_permission_prompts_command_description",
      "issue80_prompt_simplify_command_description",
      "issue80_schedule_command_description",
      "issue80_run_command_description",
      "issue80_run_skill_generator_command_description",
      "issue122_advisor_short_description",
      "issue122_autocompact_short_description",
      "issue122_batch_menu_description",
      "issue122_claude_api_menu_description",
      "issue122_claude_in_chrome_menu_description",
      "issue122_config_short_description",
      "issue122_daemon_short_description",
      "issue122_debug_menu_description",
      "issue122_design_sync_menu_description",
      "issue122_fewer_permission_prompts_menu_description",
      "issue122_focus_short_description",
      "issue122_goal_short_description",
      "issue122_keybindings_short_description",
      "issue122_loops_short_description",
      "issue122_memory_short_description",
      "issue122_permissions_short_description",
      "issue122_remote_control_short_description",
      "issue122_remote_env_short_description",
      "issue122_schedule_short_description",
      "issue122_schedule_menu_description",
      "issue122_run_menu_description",
      "issue122_run_skill_generator_menu_description",
      "issue122_simplify_menu_description",
      "issue122_tasks_short_description",
      "issue122_ultraplan_short_description",
      "issue122_ultrareview_short_description",
      "issue122_version_short_description",
      "issue122_web_setup_short_description",
      "issue122_workflows_short_description",
      "issue122_commit_pr_prompt_description",
      "issue122_update_config_menu_description",
      "issue122_loop_menu_description",
      "issue122_cowork_plugin_long_description",
      "issue122_design_sync_long_description",
      "issue122_claude_api_long_description",
      "issue122_run_long_description",
      "issue122_run_skill_generator_long_description",
      "issue122_verify_skill_description",
    ].filter((id) => !guardIds.has(id)),
    []
  );
});

test("verify-upstream-compat reports unpatched issue #70 native UI source residues as partial coverage", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-native-ui-guard-config-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "9.9.70-native-ui", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    [
      "#!/usr/bin/env node",
      "if (process.argv.includes('--help')) {",
      "  console.log('用法：claude [options]');",
      "  process.exit(0);",
      "}",
      "const permissionTitle = 'Bash command (unsandboxed)';",
      'function compactZero() { return"0s"; }',
      "function compactUnits(value) { return`${value}h ${value}m`; }",
      "console.log(permissionTitle, compactZero(), compactUnits(1));",
      "",
    ].join("\n")
  );

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(productionConfig, "utf8"));
  config.baseline = {
    versions: ["9.9.70-native-ui"],
    includeLatestFromNpm: false,
  };
  delete config.checks.displayAudit;
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: process.env,
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  const [entry] = payload.results;
  const residueIds = entry.residue.map((item) => item.id);

  assert.equal(entry.status, "pass");
  assert.equal(entry.runtimeStatus, "pass");
  assert.equal(entry.coverage.status, "partial");
  assert.deepEqual(residueIds, [
    "native_permission_title_unsandboxed_residue",
  ]);
});

test("compact duration guards do not flag unrelated protocol duration abbreviations", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-compact-duration-scope-"));
  const fixtures = path.join(tmp, "packages");
  const packageDir = path.join(fixtures, "9.9.71-duration-scope", "package");
  fs.mkdirSync(packageDir, { recursive: true });
  fs.writeFileSync(
    path.join(packageDir, "cli.js"),
    [
      "#!/usr/bin/env node",
      "if (process.argv.includes('--help')) {",
      "  console.log('用法：claude [options]');",
      "  process.exit(0);",
      "}",
      "function protocolDuration(value) { return`${value.seconds}s`; }",
      "function relativeDuration(value) { return`${value}d`; }",
      "console.log(protocolDuration({ seconds: 1 }), relativeDuration(1));",
      "",
    ].join("\n")
  );

  const configPath = path.join(tmp, "config.json");
  const config = JSON.parse(fs.readFileSync(productionConfig, "utf8"));
  config.baseline = {
    versions: ["9.9.71-duration-scope"],
    includeLatestFromNpm: false,
  };
  delete config.checks.displayAudit;
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--fixtures-dir", fixtures, "--skip-latest", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: process.env,
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("verify-upstream-compat refreshes a corrupt downloaded package cache", { skip: posixOnly }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-corrupt-cache-"));
  const packagesDir = path.join(tmp, "cache");
  fs.mkdirSync(packagesDir, { recursive: true, mode: 0o700 });
  const packageName = "@anthropic-ai/claude-code";
  const version = "1.0.5-corrupt-cache";
  const safePackageName = packageName.replace(/[^a-zA-Z0-9_.-]+/g, "_");
  const badPackageDir = path.join(packagesDir, `${safePackageName}-${version}`, "package");
  fs.mkdirSync(badPackageDir, { recursive: true });
  fs.writeFileSync(path.join(badPackageDir, "stale.txt"), "bad cache\n");

  const binDir = path.join(tmp, "bin");
  fs.mkdirSync(binDir, { recursive: true });
  const fakeNpm = path.join(binDir, "npm");
  fs.writeFileSync(
    fakeNpm,
    [
      "#!/usr/bin/env node",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      "const { execFileSync } = require('node:child_process');",
      "const root = process.cwd();",
      "const staging = path.join(root, 'pack-staging');",
      "const packageDir = path.join(staging, 'package');",
      "fs.mkdirSync(packageDir, { recursive: true });",
      "fs.writeFileSync(path.join(packageDir, 'package.json'), JSON.stringify({ name: '@anthropic-ai/claude-code', version: '1.0.5-corrupt-cache' }));",
      "fs.writeFileSync(path.join(packageDir, 'cli.js'), `#!/usr/bin/env node\\nconsole.log('Quick safety check')\\n`);",
      "execFileSync('tar', ['-czf', 'claude-code-1.0.5-corrupt-cache.tgz', '-C', staging, 'package'], { cwd: root });",
      "process.stdout.write('claude-code-1.0.5-corrupt-cache.tgz\\n');",
      "",
    ].join("\n")
  );
  fs.chmodSync(fakeNpm, 0o755);

  const configPath = path.join(tmp, "config.json");
  const fixtureConfigJson = JSON.parse(fs.readFileSync(fixtureConfig, "utf8"));
  fixtureConfigJson.baseline = {
    versions: [version],
    includeLatestFromNpm: false,
  };
  fixtureConfigJson.checks = {
    sentinels: [],
    templateResidues: [],
    upstreamTextGuards: [],
  };
  fs.writeFileSync(configPath, `${JSON.stringify(fixtureConfigJson, null, 2)}\n`);

  const result = spawnCompat(
    [compatScript, "--config", configPath, "--packages-dir", packagesDir, "--skip-latest", "--json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: withPrependedPath(
        {
          ...process.env,
        },
        binDir
      ),
    }
  );

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.existsSync(path.join(badPackageDir, "stale.txt")), false);
  assert.equal(fs.existsSync(path.join(badPackageDir, "cli.js")), true);
  assert.equal(fs.existsSync(path.join(badPackageDir, "package.json")), true);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.summary.pass, 1);
});
