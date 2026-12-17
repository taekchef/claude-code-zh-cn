const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repoRoot = path.resolve(__dirname, "..");
const {
  runDoctor,
  STABLE_INSTALL_CMD,
  nativePlatformForTarget,
  isSupportedNativeVersion,
  bestNativeVersionForPlatform,
} = require(path.join(repoRoot, "scripts", "zh-cn-doctor.js"));

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function hasSqlite3() {
  return !spawnSync("sqlite3", ["--version"], { encoding: "utf8" }).error;
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function createCcSwitchDb(home, commonConfig, providers = []) {
  const dbFile = path.join(home, ".cc-switch", "cc-switch.db");
  const configFile = path.join(home, "common_config_claude.json");
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  writeJson(configFile, commonConfig);

  const providerSql = providers.length > 0
    ? [
        "create table providers (id text not null, app_type text not null, name text not null, settings_config text not null, meta text not null default '{}', is_current boolean not null default 0, sort_index integer, primary key(id, app_type));",
        ...providers.map((provider, index) => (
          `insert into providers(id,app_type,name,settings_config,meta,is_current,sort_index) values(${sqlString(provider.id)},${sqlString(provider.appType || "claude")},${sqlString(provider.name)},'{}',${sqlString(JSON.stringify(provider.meta || {}))},${provider.isCurrent ? 1 : 0},${index});`
        )),
      ]
    : [];

  const result = spawnSync(
    "sqlite3",
    [
      dbFile,
      [
        "create table settings (key text primary key, value text);",
        `insert into settings(key,value) values('common_config_claude', CAST(readfile(${sqlString(configFile)}) AS TEXT));`,
        ...providerSql,
      ].join(" ")
    ],
    { encoding: "utf8" }
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return dbFile;
}

function createFakeNpmClaudeLayout(home, cliBodyLines) {
  const cliFile = path.join(
    home,
    "lib",
    "node_modules",
    "@anthropic-ai",
    "claude-code",
    "cli.js"
  );
  const claudeBin = path.join(home, "bin", "claude");
  const relativeCli = path
    .relative(path.dirname(claudeBin), cliFile)
    .split(path.sep)
    .join("/");

  fs.mkdirSync(path.dirname(cliFile), { recursive: true });
  fs.mkdirSync(path.dirname(claudeBin), { recursive: true });
  fs.writeFileSync(cliFile, cliBodyLines.join("\n"));
  fs.writeFileSync(
    claudeBin,
    `#!/usr/bin/env node\nrequire(${JSON.stringify(relativeCli)});\n`,
    { mode: 0o755 }
  );

  return { cliFile, claudeBin };
}

function createFakeNativeDoctorPlugin(pluginRoot, {
  version = "2.1.150",
  depStatus = "ok",
  targetPath = "C:\\\\fake\\\\claude.exe",
  marker = "",
  supportWindow = {},
  containerLayout = "",
} = {}) {
  fs.mkdirSync(pluginRoot, { recursive: true });
  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  writeJson(path.join(pluginRoot, "support-window.json"), supportWindow);
  fs.writeFileSync(
    path.join(pluginRoot, "bun-binary-io.js"),
    `#!/usr/bin/env node
const cmd = process.argv[2];
if (cmd === "detect") process.stdout.write("native-bun:" + ${JSON.stringify(targetPath)});
else if (cmd === "version") process.stdout.write(${JSON.stringify(version)});
else if (cmd === "check-deps") process.stdout.write(${JSON.stringify(depStatus)});
else if (cmd === "hash") process.stdout.write("fakehash");
else if (cmd === "probe") process.stdout.write(${JSON.stringify(containerLayout)});
else process.stdout.write("");
`
  );
  if (marker) {
    fs.writeFileSync(path.join(pluginRoot, ".patched-version"), marker);
  }
}

function createHealthyRuntimeDoctorFixture() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-runtime-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const { claudeBin } = createFakeNpmClaudeLayout(home, [
    "#!/usr/bin/env node",
    "// Version: 2.1.112",
    'const x="快速安全检查";',
    "",
  ]);

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  fs.cpSync(path.join(repoRoot, "plugin", "support-window.json"), path.join(pluginRoot, "support-window.json"));
  fs.cpSync(path.join(repoRoot, "bun-binary-io.js"), path.join(pluginRoot, "bun-binary-io.js"));
  fs.writeFileSync(path.join(pluginRoot, ".patched-version"), "2.1.112|deadbeef\n");
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: Object.fromEntries(
      Array.from({ length: 120 }, (_, index) => [`Verb${index}`, `动词${index}`])
    ),
  });

  return { home, pluginRoot, claudeBin };
}

test("native receipt without a marker gives one consistent partial status", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-receipt-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude");
  fs.writeFileSync(targetPath, "#!/usr/bin/env node\nconsole.log('2.1.286')\n", { mode: 0o755 });
  fs.writeFileSync(`${targetPath}.zh-cn-backup`, "original");
  createFakeNativeDoctorPlugin(pluginRoot, { version: "2.1.286", targetPath, containerLayout: "bytecode" });
  const revision = require("../scripts/native-repair.js").revision(pluginRoot);
  const receipt = { version: "2.1.286", patchedHash: "fakehash", sourceHash: "fakehash", revision, patched: 1344 };
  writeJson(`${targetPath}.zh-cn-repair.json`, receipt);
  const run = () => runDoctor({ repoRoot, homeDir: home, pluginRoot, claudePath: targetPath, nativePlatform: "darwin-arm64", json: true, color: false });
  const result = run();
  assert.equal(result.layer4Status, "partial");
  assert.equal(result.layer4State.code, "partial");
  assert.match(result.checks.find(x => x.id === "layer4").detail, /1344/);
  assert.doesNotMatch(result.checks.find(x => x.id === "patch-marker").detail, /从未 patch/);
  assert.ok(!result.recommendations.some(x => x.includes("重跑") && x.includes("字节码")));
  for (const delta of [{ patchedHash: "stale" }, { version: "2.1.285" }, { revision: "old" }, { sourceHash: "wrong" }]) {
    writeJson(`${targetPath}.zh-cn-repair.json`, { ...receipt, ...delta });
    assert.notEqual(run().layer4State.code, "partial", JSON.stringify(delta));
  }
  fs.rmSync(home, { recursive: true, force: true });
});

test("runDoctor reports missing plugin and recommends install", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    json: true,
    color: false,
  });

  const plugin = result.checks.find((item) => item.id === "plugin");
  assert.equal(plugin.status, "fail");
  assert.ok(result.recommendations.some((line) => line.includes("./install.sh")));
  assert.equal(result.ok, false);
});

test("runDoctor reports invalid plugin manifest instead of crashing", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  fs.mkdirSync(pluginRoot, { recursive: true });
  fs.writeFileSync(path.join(pluginRoot, "manifest.json"), "{broken json\n");

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    json: true,
    color: false,
  });

  const plugin = result.checks.find((item) => item.id === "plugin");
  assert.equal(plugin.status, "fail");
  assert.match(plugin.detail, /manifest\.json/);
  assert.equal(result.ok, false);
});

test("ClawGod launcher takes precedence over adjacent npm files and a stale native receipt", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-cmd-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const { claudeBin } = createFakeNpmClaudeLayout(home, ["// Version: 2.1.112"]);
  const cmd = claudeBin + ".cmd";
  writeJson(path.join(pluginRoot, "manifest.json"), { name: "cc-zh-cn", version: "9.9.9" });
  fs.copyFileSync(path.join(repoRoot, "bun-binary-io.js"), path.join(pluginRoot, "bun-binary-io.js"));
  fs.writeFileSync(path.join(pluginRoot, ".patched-version"), "native|2.1.309|hash|revision");
  const run = () => runDoctor({ repoRoot, homeDir: home, pluginRoot, claudePath: cmd, json: true });
  fs.writeFileSync(cmd, '@echo off\r\nnode "%USERPROFILE%\\.clawgod\\cli.cjs" %*\r\n');
  const result = run();
  assert.equal(result.installKind, "clawgod");
  assert.equal(result.layer4Status, "skipped");
  assert.match(result.layer4State.detail, /ClawGod/);
  assert.equal(result.checks.find(item => item.id === "patch-marker").status, "warn");
  assert.match(result.recommendations.join("\n"), /Get-Command claude -All/);
  assert.doesNotMatch(result.recommendations.join("\n"), /2\.1\.112/);
  fs.writeFileSync(cmd, '@echo off\r\nnode "%~dp0..\\lib\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n');
  assert.equal(run().installKind, "npm");
});

test("runDoctor detects unpatched npm cli and stable version guidance", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const { claudeBin } = createFakeNpmClaudeLayout(home, [
    "#!/usr/bin/env node",
    "// Version: 2.1.112",
    'const x="Quick safety check";',
    "",
  ]);

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  fs.cpSync(path.join(repoRoot, "plugin", "support-window.json"), path.join(pluginRoot, "support-window.json"));
  fs.cpSync(path.join(repoRoot, "bun-binary-io.js"), path.join(pluginRoot, "bun-binary-io.js"));

  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: { Thinking: "思考中" },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "fail");
  assert.ok(result.recommendations.some((line) => line.includes("./install.sh")));
  assert.equal(result.cliVersion, "2.1.112");
  assert.equal(result.ok, false);
});

test("runDoctor checks all known npm residue probes before reporting Layer 4 ok", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const { claudeBin } = createFakeNpmClaudeLayout(home, [
    "#!/usr/bin/env node",
    "// Version: 2.1.112",
    'const safety="快速安全检查";',
    'const approval="This command requires approval";',
    'const btw="Use /btw to ask a quick side question without interrupting Claude\'s current work";',
    "",
  ]);

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  fs.cpSync(path.join(repoRoot, "plugin", "support-window.json"), path.join(pluginRoot, "support-window.json"));
  fs.cpSync(path.join(repoRoot, "bun-binary-io.js"), path.join(pluginRoot, "bun-binary-io.js"));
  fs.writeFileSync(path.join(pluginRoot, ".patched-version"), "2.1.112|deadbeef\n");

  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: Object.fromEntries(
      Array.from({ length: 120 }, (_, index) => [`Verb${index}`, `动词${index}`])
    ),
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "fail");
  assert.match(layer4.detail, /This command requires approval/);
  assert.match(layer4.detail, /Use \/btw/);
  assert.equal(result.ok, false);
});

test("runDoctor passes when npm cli sentinel is translated", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const { claudeBin } = createFakeNpmClaudeLayout(home, [
    "#!/usr/bin/env node",
    "// Version: 2.1.112",
    'const x="快速安全检查";',
    "",
  ]);

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  fs.cpSync(path.join(repoRoot, "plugin", "support-window.json"), path.join(pluginRoot, "support-window.json"));
  fs.cpSync(path.join(repoRoot, "bun-binary-io.js"), path.join(pluginRoot, "bun-binary-io.js"));
  fs.writeFileSync(path.join(pluginRoot, ".patched-version"), "2.1.112|deadbeef\n");

  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: Object.fromEntries(
      Array.from({ length: 120 }, (_, index) => [`Verb${index}`, `动词${index}`])
    ),
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "ok");
  assert.equal(result.ok, true);
  assert.equal(result.checks.some((item) => item.status === "fail"), false);
});

test("runDoctor counts current spinnerVerbs object shape", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: {
      mode: "replace",
      verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: "",
    json: true,
    color: false,
  });

  const settings = result.checks.find((item) => item.id === "settings");
  assert.equal(settings.status, "ok");
  assert.match(settings.detail, /187/);
});

test("runDoctor classifies HTTP 200 malformed as upstream or proxy issue", () => {
  const { home, pluginRoot, claudeBin } = createHealthyRuntimeDoctorFixture();

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    runtimeError: "API returned an empty or malformed response (HTTP 200)",
    json: true,
    color: false,
  });

  const runtime = result.checks.find((item) => item.id === "runtime-error");
  assert.equal(runtime.status, "warn");
  assert.match(runtime.detail, /不是汉化没生效/);
  assert.equal(result.runtimeIssue.code, "http-200-malformed");
  assert.equal(result.runtimeIssue.category, "upstream-or-proxy");
  assert.ok(result.recommendations.some((line) => line.includes("ANTHROPIC_BASE_URL")));
});

test("runDoctor classifies zsh killed as native runtime issue", () => {
  const { home, pluginRoot, claudeBin } = createHealthyRuntimeDoctorFixture();

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    runtimeError: "zsh: killed     claude",
    json: true,
    color: false,
  });

  const runtime = result.checks.find((item) => item.id === "runtime-error");
  assert.equal(runtime.status, "warn");
  assert.match(runtime.detail, /系统直接 killed/);
  assert.equal(result.runtimeIssue.code, "native-runtime-killed");
  assert.equal(result.runtimeIssue.category, "native-runtime");
  assert.ok(result.recommendations.some((line) => line.includes("codesign")));
});

test("runDoctor classifies proxy and gateway chain signals separately", () => {
  const { home, pluginRoot, claudeBin } = createHealthyRuntimeDoctorFixture();

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: claudeBin,
    runtimeError: "CC Switch -> EvoMap gateway ECONNREFUSED 127.0.0.1:15721",
    json: true,
    color: false,
  });

  const runtime = result.checks.find((item) => item.id === "runtime-error");
  assert.equal(runtime.status, "warn");
  assert.match(runtime.detail, /代理\/网关链路异常/);
  assert.equal(result.runtimeIssue.code, "proxy-gateway-chain");
  assert.ok(result.recommendations.some((line) => line.includes("provider 名")));
});

test("runDoctor warns when CC Switch common Claude config is missing zh-cn overlay", { skip: hasSqlite3() ? false : "requires sqlite3" }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-ccswitch-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: {
      mode: "replace",
      verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
    },
  });
  createCcSwitchDb(home, { env: { ANTHROPIC_BASE_URL: "https://example.test" } });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: "",
    json: true,
    color: false,
  });

  const ccSwitch = result.checks.find((item) => item.id === "cc-switch");
  assert.equal(ccSwitch.status, "warn");
  assert.match(ccSwitch.detail, /未包含完整中文设置/);
  assert.ok(result.recommendations.some((line) => line.includes("同意同步 CC Switch 通用配置")));
});

test("runDoctor accepts complete CC Switch common Claude config", { skip: hasSqlite3() ? false : "requires sqlite3" }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-ccswitch-ok-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: {
      mode: "replace",
      verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
    },
  });
  createCcSwitchDb(home, {
    language: "Chinese",
    spinnerTipsEnabled: true,
    spinnerVerbs: {
      mode: "replace",
      verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
    },
    spinnerTipsOverride: {
      excludeDefault: true,
      tips: Array.from({ length: 41 }, (_, index) => `提示${index}`),
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: "",
    json: true,
    color: false,
  });

  const ccSwitch = result.checks.find((item) => item.id === "cc-switch");
  assert.equal(ccSwitch.status, "ok");
  assert.match(ccSwitch.detail, /187/);
  assert.match(ccSwitch.detail, /41/);
});

test("runDoctor warns when CC Switch Claude providers do not write common config", { skip: hasSqlite3() ? false : "requires sqlite3" }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-ccswitch-providers-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "9.9.9" });
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: {
      mode: "replace",
      verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
    },
  });
  createCcSwitchDb(
    home,
    {
      language: "Chinese",
      spinnerTipsEnabled: true,
      spinnerVerbs: {
        mode: "replace",
        verbs: Array.from({ length: 187 }, (_, index) => `动词${index}`),
      },
      spinnerTipsOverride: {
        excludeDefault: true,
        tips: Array.from({ length: 41 }, (_, index) => `提示${index}`),
      },
    },
    [
      { id: "deepseek", name: "DeepSeek", meta: { apiFormat: "anthropic" } },
      { id: "zhipu", name: "Zhipu GLM", meta: { apiFormat: "anthropic", commonConfigEnabled: true } },
    ]
  );

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: "",
    json: true,
    color: false,
  });

  const ccSwitch = result.checks.find((item) => item.id === "cc-switch");
  assert.equal(ccSwitch.status, "warn");
  assert.match(ccSwitch.detail, /DeepSeek/);
  assert.ok(result.recommendations.some((line) => line.includes("勾选写入通用配置")));
});

test("runDoctor does not treat macOS native support as Windows native support", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");

  fs.writeFileSync(targetPath, "fake exe");
  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    supportWindow: {
      macosNativeExperimental: {
        platform: "darwin-arm64",
        versions: ["2.1.150"],
      },
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  const updater = result.checks.find((item) => item.id === "claude-updater");
  assert.equal(layer4.status, "warn");
  assert.match(layer4.detail, /不在已验证支持窗口/);
  assert.match(updater.detail, /DISABLE_AUTOUPDATER/);
  assert.ok(result.recommendations.some((line) => line.includes("docs/support-matrix.md")));
  assert.equal(result.layer4Status, "unsupported");
});

test("runDoctor explains Bun bytecode containers instead of a generic unsupported note", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-bytecode-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");

  fs.writeFileSync(targetPath, "fake exe");
  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    version: "2.1.246",
    containerLayout: "bytecode",
    supportWindow: {
      windowsNativeExperimental: {
        platform: "win32-x64",
        floor: "2.1.113",
        ceiling: "2.1.237",
        versions: ["2.1.237"],
      },
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "warn");
  assert.match(layer4.detail, /字节码汉化/);
  assert.match(layer4.detail, /尚未执行/);
  assert.equal(result.layer4Status, "needed");
  assert.ok(result.recommendations.some((line) => line.includes("重跑 install.ps1")));
  fs.writeFileSync(targetPath + ".zh-cn-backup", "stale backup");
  const stale = runDoctor({ repoRoot, homeDir: home, pluginRoot, claudePath: targetPath, nativePlatform: "win32-x64", json: true, color: false });
  assert.equal(stale.layer4Status, "needed", "a backup alone is not evidence of a current patch");

});

test("bestNativeVersionForPlatform picks the highest verified version per platform", () => {
  const support = {
    windowsNativeExperimental: {
      platform: "win32-x64",
      floor: "2.1.113",
      ceiling: "2.1.241",
      versions: ["2.1.237", "2.1.113", "2.1.241"],
    },
    macosNativeExperimental: {
      platform: "darwin-arm64",
      floor: "2.1.113",
      ceiling: "2.1.241",
      versions: ["2.1.237"],
    },
  };

  assert.equal(bestNativeVersionForPlatform(support, "win32-x64"), "2.1.241");
  assert.equal(bestNativeVersionForPlatform(support, "darwin-arm64"), "2.1.237");
  assert.equal(bestNativeVersionForPlatform(support, "linux-x64"), "");
  assert.equal(bestNativeVersionForPlatform(null, "win32-x64"), "");
});

test("doctor maps Linux architectures and reads the Linux x64 support window", () => {
  const support = {
    linuxNativeExperimental: {
      platform: "linux-x64",
      floor: "2.1.220",
      ceiling: "2.1.220",
      versions: ["2.1.220"],
    },
  };

  assert.equal(nativePlatformForTarget("/usr/bin/claude", "linux", "x64", "glibc"), "linux-x64");
  assert.equal(nativePlatformForTarget("/usr/bin/claude", "linux", "arm64", "glibc"), "linux-arm64");
  assert.equal(nativePlatformForTarget("/nvm/bin/claude.exe", "linux", "x64", "glibc"), "linux-x64");
  assert.equal(nativePlatformForTarget("/usr/bin/claude", "linux", "x64", "musl"), "linux-x64-musl");
  assert.equal(isSupportedNativeVersion("2.1.220", support, "linux-x64"), true);
  assert.equal(isSupportedNativeVersion("2.1.220", support, "linux-arm64"), false);
  assert.equal(isSupportedNativeVersion("2.1.220", support, "linux-x64-musl"), false);
});

test("runDoctor reports supported Windows native as needing node-lief or patch", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");
  const supportWindow = {
    windowsNativeExperimental: {
      platform: "win32-x64",
      versions: ["2.1.150"],
    },
  };

  fs.writeFileSync(targetPath, "fake exe");
  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    depStatus: "missing",
    supportWindow,
  });

  const missingDeps = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  let layer4 = missingDeps.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "fail");
  assert.equal(missingDeps.layer4Status, "needs-deps");
  assert.ok(missingDeps.recommendations.some((line) => line.includes("node-lief")));

  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    depStatus: "ok",
    supportWindow,
  });

  const needsPatch = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  layer4 = needsPatch.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "warn");
  assert.equal(needsPatch.layer4Status, "needed");
  assert.ok(needsPatch.recommendations.some((line) => line.includes("install.sh")));

  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    depStatus: "ok",
    marker: "native|2.1.150|fakehash|\n",
    supportWindow,
  });

  const ok = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  layer4 = ok.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "ok");
  assert.equal(ok.layer4Status, "ok");
});

test("runDoctor fails native runtime self-check when executable is killed", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-native-killed-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");

  fs.writeFileSync(targetPath, "#!/usr/bin/env bash\nkill -9 $$\n", { mode: 0o755 });
  createFakeNativeDoctorPlugin(pluginRoot, {
    version: "2.1.175",
    targetPath,
    depStatus: "ok",
    marker: "native|2.1.175|fakehash|\n",
    supportWindow: {
      windowsNativeExperimental: {
        platform: "win32-x64",
        versions: ["2.1.175"],
      },
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  const runtime = result.checks.find((item) => item.id === "native-runtime");
  assert.equal(runtime.status, "fail");
  assert.match(runtime.detail, process.platform === "win32" ? /UNKNOWN|error=/ : /SIGKILL|status=137/);
  assert.equal(result.ok, false);
  assert.ok(result.recommendations.some((line) => line.includes("恢复原始 native 二进制")));
});

test("runDoctor reports provisional native marker without treating it as published support", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");

  fs.writeFileSync(targetPath, "fake exe");
  createFakeNativeDoctorPlugin(pluginRoot, {
    version: "2.1.153",
    targetPath,
    depStatus: "ok",
    marker: "native|2.1.153|fakehash||provisional|win32-x64|sourcehash\n",
    supportWindow: {
      windowsNativeExperimental: {
        platform: "win32-x64",
        versions: ["2.1.152"],
        ceiling: "2.1.152",
      },
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  const marker = result.checks.find((item) => item.id === "patch-marker");
  const layer4 = result.checks.find((item) => item.id === "layer4");
  const updater = result.checks.find((item) => item.id === "claude-updater");
  assert.match(marker.detail, /provisional/);
  assert.equal(layer4.status, "warn");
  assert.match(layer4.detail, /本机自验证/);
  assert.match(layer4.detail, /尚未纳入已发布支持窗口/);
  assert.match(updater.detail, /DISABLE_AUTOUPDATER/);
  assert.ok(result.recommendations.some((line) => line.includes("docs/support-matrix.md")));
  assert.ok(result.recommendations.some((line) => line.includes("Updates")));
  assert.equal(result.layer4Status, "provisional");
});

test("runDoctor requires native marker hash to match current binary", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");
  const targetPath = path.join(home, "claude.exe");

  fs.writeFileSync(targetPath, "fake exe");
  createFakeNativeDoctorPlugin(pluginRoot, {
    targetPath,
    depStatus: "ok",
    marker: "native|2.1.150|stalehash|\n",
    supportWindow: {
      windowsNativeExperimental: {
        platform: "win32-x64",
        versions: ["2.1.150"],
      },
    },
  });

  const result = runDoctor({
    repoRoot,
    homeDir: home,
    pluginRoot,
    claudePath: targetPath,
    nativePlatform: "win32-x64",
    json: true,
    color: false,
  });

  const layer4 = result.checks.find((item) => item.id === "layer4");
  assert.equal(layer4.status, "warn");
  assert.match(layer4.detail, /hash/);
  assert.equal(result.layer4Status, "needed");
});

test("doctor --json accepts GitHub source slugs and still warns for missing local paths", () => {
  const { home, pluginRoot, claudeBin } = createHealthyRuntimeDoctorFixture();
  const sourceRepoFile = path.join(pluginRoot, ".source-repo");
  const runCli = () => spawnSync(process.execPath, [
    path.join(repoRoot, "scripts", "zh-cn-doctor.js"),
    "--json",
  ], {
    encoding: "utf8",
    env: {
      ...process.env,
      ZH_CN_DOCTOR_HOME: home,
      ZH_CN_DOCTOR_PLUGIN_ROOT: pluginRoot,
      ZH_CN_DOCTOR_CLAUDE: claudeBin,
      NO_COLOR: "1",
    },
  });

  fs.writeFileSync(sourceRepoFile, "taekchef/claude-code-zh-cn\n");
  const remoteResult = runCli();
  assert.equal(remoteResult.status, 0, remoteResult.stderr || remoteResult.stdout);
  const remotePayload = JSON.parse(remoteResult.stdout);
  const remoteUpdate = remotePayload.checks.find((item) => item.id === "auto-update");
  assert.equal(remoteUpdate.status, "ok");
  assert.match(remoteUpdate.detail, /taekchef\/claude-code-zh-cn/);

  const missingLocalPath = path.join(home, "missing-source-repo");
  fs.writeFileSync(sourceRepoFile, `${missingLocalPath}\n`);
  const localResult = runCli();
  assert.equal(localResult.status, 0, localResult.stderr || localResult.stdout);
  const localPayload = JSON.parse(localResult.stdout);
  const localUpdate = localPayload.checks.find((item) => item.id === "auto-update");
  assert.equal(localUpdate.status, "warn");
  assert.match(localUpdate.detail, /路径不存在/);
});

test("doctor.sh --json surfaces env overrides", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-doctor-cli-"));
  const pluginRoot = path.join(home, ".claude", "plugins", "claude-code-zh-cn");

  writeJson(path.join(pluginRoot, "manifest.json"), { name: "claude-code-zh-cn", version: "1.0.0" });
  writeJson(path.join(home, ".claude", "settings.json"), {
    language: "Chinese",
    spinnerVerbs: Object.fromEntries(
      Array.from({ length: 120 }, (_, index) => [`Verb${index}`, `动词${index}`])
    ),
  });

  const result = spawnSync(process.execPath, [
    path.join(repoRoot, "scripts", "zh-cn-doctor.js"),
    "--json",
    "--runtime-error",
    "Access denied (403)",
  ], {
    encoding: "utf8",
    env: {
      ...process.env,
      ZH_CN_DOCTOR_HOME: home,
      ZH_CN_DOCTOR_PLUGIN_ROOT: pluginRoot,
      ZH_CN_DOCTOR_CLAUDE: "",
      PATH: path.join(home, "empty-bin"),
      NO_COLOR: "1",
    },
  });

  assert.equal(result.status, 1, result.stderr || result.stdout);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.checks.some((item) => item.id === "plugin" && item.status === "ok"), true);
  assert.equal(payload.checks.some((item) => item.id === "claude" && item.status === "fail"), true);
  assert.equal(payload.runtimeIssue.code, "access-denied-403");
});

test("STABLE_INSTALL_CMD pins recommended npm version", () => {
  assert.match(STABLE_INSTALL_CMD, /@2\.1\.112/);
});
