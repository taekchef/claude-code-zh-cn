"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const report = require.resolve("../plugin/scripts/terminal-report.js");
const { reportKind, translateLine } = require(report);
const verified = { mode: "verified", version: "2.1.352", patchedHash: "verified-copy" };

test("terminal report selection excludes JSON, interactive commands, and unverified builds", () => {
  for (const args of [
    [], ["doctor", "--help"], ["doctor", "--json"], ["remote-control"], ["remote-control", "--continue"],
    ["agents"], ["agents", "--json"], ["agents", "--add-dir", "list"], ["agents", "list", "--help"],
    ["plugin", "validate", ".", "--json"], ["plugin", "validate", "--json", "."],
    ["plugin", "validate", "--help"], ["plugin", "validate", ".", "other"],
    ["plugin", "validate", "--profile", "directory"], ["plugin", "list", "--json"],
    ["--print", "doctor"], ["--output-format", "stream-json"],
  ]) assert.equal(reportKind(verified, args), "", args.join(" "));
  for (const overrides of [{ mode: "english" }, { mode: "provisional" }, { version: "2.1.351" }, { version: "2.1.354" }, { patchedHash: "" }]) {
    assert.equal(reportKind({ ...verified, ...overrides }, ["doctor"]), "");
  }
  for (const version of ["2.1.352", "2.1.353"]) {
    assert.equal(reportKind({ ...verified, version }, ["doctor"]), "doctor");
    assert.equal(reportKind({ ...verified, version }, ["plugin", "validate", ".", "--json"]), "");
  }
  assert.equal(reportKind(verified, ["agents", "list"]), "agents-error");
  assert.equal(reportKind(verified, ["remote-control", "--help"]), "remote-help");
  assert.equal(reportKind(verified, ["plugin", "validate", "--strict", "my plugin"]), "validate");
  assert.equal(reportKind(verified, ["plugin", "validate", ".", "--profile", "directory"]), "validate");
});

test("dynamic values, technical identifiers and unrelated lines remain intact", () => {
  assert.equal(translateLine("doctor", "1 warning found"), "发现 1 条警告");
  assert.equal(translateLine("doctor", "23 warnings found"), "发现 23 条警告");
  assert.equal(translateLine("doctor", "Path: C:\\用户\\2 warnings found"), "路径：C:\\用户\\2 warnings found");
  assert.equal(translateLine("doctor", "Commit: abc123"), "提交：abc123");
  assert.equal(translateLine("doctor", "Platform: win32-x64"), "平台：win32-x64");
  assert.equal(translateLine("validate", "✘ Found 2 errors:"), "✘ 发现 2 个错误：");
  assert.equal(translateLine("validate", "⚠ Found 1 warning:"), "⚠ 发现 1 条警告：");
  assert.equal(translateLine("validate", "✘ Found 1 problem the plugin directory refuses a submission for:"), "✘ 有 1 个问题会导致插件目录拒收：");
  assert.equal(translateLine("remote-help", "  运行期间可用的快捷键：z to toggle between same-dir and worktree。"), "  运行期间按 z 可在 same-dir 和 worktree 间切换。");
  for (const kind of ["doctor", "validate", "remote-help"]) {
    for (const line of ['{"warnings":["5 warnings found"],"error":null}', "warning", "found", "file: 3 warnings found", "  ❯ field: ✘ Found 1 error:"]) {
      assert.equal(translateLine(kind, line), line);
    }
  }
});

test("original and partially localized CLI lines still produce the same complete interactive reports", () => {
  for (const [kind, english, native] of [
    ["validate", "Validating plugin manifest: C:\\Path: example", "正在校验 plugin 清单：C:\\Path: example"],
    ["validate", "Validating marketplace manifest: /tmp/Found 1 error", "正在校验 marketplace 清单：/tmp/Found 1 error"],
    ["validate", "× Found 3 errors:", "× 发现 3 errors:"],
    ["validate", "⚠ Found 1 warning:", "⚠ 发现 1 warning:"],
    ["validate", "‼ Found 3 plugin directory warnings:", "‼ 发现 3 条插件目录检查提示 · warnings:"],
    ["validate", "✘ Found 1 problem the plugin directory refuses a submission for:", "✘ 发现 1 problem，插件目录会因此拒收："],
    ["agents-error", "error: too many arguments for 'agents'. Expected 0 arguments but got 1.", "error: 位置参数过多 · too many arguments for 'agents'. Expected 0 arguments but got 1."],
    ["remote-help", "  运行期间可用的快捷键：w to toggle between same-dir and worktree。", "  运行期间可用的快捷键：w to toggle（在 same-dir 和 worktree 间切换）。"],
  ]) {
    const translated = translateLine(kind, english);
    assert.notEqual(translated, english);
    assert.equal(translateLine(kind, native), translated);
    assert.equal(translateLine(kind, translated), translated);
  }
});

test("agents only translates its own excess argument error on stderr", () => {
  const line = "error: too many arguments for 'agents'. Expected 0 arguments but got 2.";
  const script = 'process.stdout.write(process.argv[1]); process.stderr.write(process.argv[1]); process.exitCode = 1';
  const result = spawnSync(process.execPath, [report, "agents-error", process.execPath, "-e", script, line], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, line);
  assert.equal(result.stderr, "error: 'agents' 不接受位置参数，实际传入了 2 个。");
  assert.equal(translateLine("agents-error", line.replace("agents", "test")), line.replace("agents", "test"));
});

test("streaming reports keep split UTF-8, CRLF, stderr, arguments and exit status", () => {
  const script = `
    const text = Buffer.from("Path: " + process.argv[1] + "\\r\\n2 warnings found");
    process.stdout.write(text.subarray(0,7));
    setTimeout(() => {
      process.stdout.write(text.subarray(7));
      process.stderr.write("1 warning found\\n");
      process.exitCode = 7;
    }, 20)`;
  const example = "目录 & example";
  const result = spawnSync(process.execPath, [report, "doctor", process.execPath, "-e", script, example], { encoding: "utf8" });
  assert.equal(result.status, 7);
  assert.equal(result.stderr, "1 warning found\n");
  assert.equal(result.stdout, "路径：" + example + "\r\n发现 2 条警告");
});
