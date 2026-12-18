"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { parseArgs, sessionReport, localize } = require("../plugin/scripts/session-report.js");
const { classifyReport } = require("../plugin/scripts/terminal-report.js");

test("only explicit report arguments are accepted, with Windows paths and spaces preserved", () => {
  const where = "C:\\插件 & demo\\tools";
  const args = parseArgs('plugin validate --strict "' + where + '" --profile directory');
  assert.deepEqual(args, ["plugin", "validate", "--strict", where, "--profile", "directory"]);
  assert.equal(classifyReport(args), "validate");
  assert.deepEqual(parseArgs("plugin validate 'My plugin'"), ["plugin", "validate", "My plugin"]);
  for (const text of [
    "doctor && echo hi", "doctor\nwhoami", "plugin validate .;touch", "plugin validate $(id)",
    'plugin validate "unfinished', "plugin validate . --json", "plugin validate --help", "plugin install test",
    "plugin validate . --profile user", "agents", "agents --json", "remote-control", "remote-control --continue",
  ]) {
    assert.match(sessionReport(text, () => assert.fail("must not start CLI for " + text)), /可用的中文报告/);
  }
});

test("plaintext reports translate the display fragments without changing paths or an existing translation", () => {
  const input = "Claude Code doctor\r\nPlatform: linux-x64\r\nPath: /tmp/Search: /CLI 2 warnings found\r\nSearch: OK (bundled)\r\n1 warning found";
  const expected = "Claude Code 诊断\n平台：linux-x64\n路径：/tmp/Search: /CLI 2 warnings found\n搜索：正常（内置）\n发现 1 条警告";
  assert.equal(localize("doctor", input), expected);
  assert.equal(localize("doctor", expected), expected);
  assert.equal(localize("doctor", "Managed settings (remote): not fetched — not available with a custom ANTHROPIC_BASE_URL"), "托管设置（远程）：未获取，使用自定义 ANTHROPIC_BASE_URL 时不可用");
  assert.equal(localize("validate", "Validating plugin manifest: /tmp/Validation passed\n✘ Found 12 errors:"), "正在校验插件清单：/tmp/Validation passed\n✘ 发现 12 个错误：");
  assert.equal(localize("agents-error", "error: too many arguments for 'agents'. Expected 0 arguments but got 2."), "error: 'agents' 不接受位置参数，实际传入了 2 个。");
  assert.match(localize("remote-help", "  运行期间可用的快捷键：z to toggle between same-dir and worktree。"), /按 z 可在/);
});

test("PowerShell and Git Bash validation reports keep their own markers and the same translated text", () => {
  for (const [windows, standard, en, zh] of [
    ["× ", "✘ ", "Found 1 error:", "发现 1 个错误："],
    ["‼ ", "⚠ ", "Found 3 warnings:", "发现 3 条警告："],
    ["‼ ", "⚠ ", "Found 1 plugin directory warning:", "插件目录检查发现 1 条警告："],
    ["  > ", "  ❯ ", "version: Invalid input: expected string, received number", "version：输入无效，应为 string，实际为 number"],
    ["  > ", "  ❯ ", "directory: No manifest found in directory. Expected .claude-plugin/marketplace.json or .claude-plugin/plugin.json", "目录中没有清单文件。需要 .claude-plugin/marketplace.json 或 .claude-plugin/plugin.json"],
    ["× ", "✘ ", "Validation failed", "校验失败"],
    ["√ ", "✔ ", "Validation passed with warnings", "校验通过，有警告"],
  ]) {
    for (const marker of [windows, standard]) {
      assert.equal(localize("validate", marker + en), marker + zh);
    }
  }
  const untouched = "  > myField: × Found 1 error:\n√ user text\n‼ unknown warning";
  assert.equal(localize("validate", untouched), untouched);
});

test("marketplace and short names keep local requests out of the model without switching the user's language", t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cczh-session-report-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const plugin = path.resolve(__dirname, "../plugin");
  // Windows 安装和卸载脚本用这句标记区分插件命令与用户自建的同名命令。
  assert.match(fs.readFileSync(path.join(plugin, "commands/zh.md"), "utf8"), /This command is handled by the claude-code-zh-cn UserPromptSubmit hook/);
  const config = path.join(home, ".claude");
  const state = path.join(config, "plugins", "claude-code-zh-cn");
  fs.mkdirSync(state, { recursive: true });
  const mode = path.join(state, ".language-mode");
  const settings = path.join(config, "settings.json");
  fs.writeFileSync(mode, "en\n");
  fs.writeFileSync(settings, '{"keep":true}\n');
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: config,
    CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_BIN: path.join(home, "no-cli"),
  };
  const send = prompt => {
    const result = spawnSync(process.execPath, [path.join(plugin, "hooks", "user-prompt-submit.js")], {
      env, cwd: home, encoding: "utf8", input: JSON.stringify({ prompt }),
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  for (const prompt of ["/zh doctor", "/cc-zh-cn:zh agents list", "/zh plugin validate .", "/zh remote-control --help"]) {
    const output = send(prompt);
    assert.equal(output.continue, false);
    assert.match(output.stopReason, /未找到支持本地报告/);
  }
  assert.match(send("/zh plugin validate . --json").stopReason, /JSON/);
  for (const prompt of ["/doctor", "run /zh doctor", "/other:zh doctor", "/zh-report", "claude doctor"]) {
    assert.deepEqual(send(prompt), {});
  }
  assert.equal(fs.readFileSync(mode, "utf8"), "en\n");
  assert.equal(fs.readFileSync(settings, "utf8"), '{"keep":true}\n');
});
