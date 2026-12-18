const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const repoRoot = path.resolve(__dirname, "..");
const preflightScript = path.join(repoRoot, "scripts", "preflight.sh");
const contributing = path.join(repoRoot, "CONTRIBUTING.md");
const ciWorkflow = path.join(repoRoot, ".github", "workflows", "ci.yml");

function read(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

test("preflight script is the local entrypoint for repo checks", () => {
  assert.equal(fs.existsSync(preflightScript), true, "missing scripts/preflight.sh");

  const syntax = spawnSync("bash", ["-n", preflightScript], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout);

  const script = read(preflightScript);
  for (const snippet of [
    "bash -n install.sh",
    "bash -n uninstall.sh",
    "bash -n doctor.sh",
    "bash -n plugin/bin/doctor",
    "bash -n plugin/bin/claude-launcher",
    "bash -n plugin/hooks/session-start",
    "bash -n plugin/hooks/notification",
    "bash -n plugin/profile/claude-code-zh-cn.sh",
    "node --check bun-binary-io.js",
    "node --check plugin/bun-binary-io.js",
    "node --check plugin/patch-cli.js",
    "node --check plugin/scripts/zh-cn-doctor.js",
    "node --check scripts/check-payload-sources.js",
    "node --check scripts/check-pr-autoclose-keywords.js",
    "node --check scripts/check-support-boundary.js",
    "node --check scripts/check-translation-sentinels.js",
    "node --check scripts/generate-support-matrix.js",
    "node --check scripts/generate-upstream-text-diff.js",
    "node --check scripts/install-json-helper.js",
    "node --check scripts/prepare-native-failure-handoff.js",
    "node --check scripts/prepare-native-release-closeout.js",
    "node --check scripts/promote-native-candidate.js",
    "node --check scripts/sync-doc-derived-counts.js",
    "node --check scripts/sync-readme-support-window.js",
    "node --check scripts/verify-release-state.js",
    "node --check scripts/verify-upstream-compat.js",
    "--release-state",
    "--skip-release-state",
    "node scripts/check-payload-sources.js --base",
    "node scripts/check-pr-autoclose-keywords.js",
    "node scripts/check-support-boundary.js",
    "node scripts/sync-readme-support-window.js --check",
    "node scripts/sync-doc-derived-counts.js --check",
    "node --test --test-concurrency=4 tests/*.test.js",
    "node scripts/verify-release-state.js --github-repo taekchef/claude-code-zh-cn",
    "npm pack @anthropic-ai/claude-code@${VERSION} --silent",
    "node scripts/check-translation-sentinels.js",
    "node scripts/generate-support-matrix.js",
    "git diff --exit-code docs/support-matrix.md",
  ]) {
    assert.match(script, escapeSnippet(snippet), `missing preflight command: ${snippet}`);
  }
});

test("the support matrix generator owns the single upstream compatibility run", () => {
  const script = read(preflightScript);
  const generator = read(path.join(repoRoot, "scripts", "generate-support-matrix.js"));
  assert.doesNotMatch(script, /^run node scripts\/verify-upstream-compat\.js/m);
  assert.equal(script.match(/^run node scripts\/generate-support-matrix\.js/gm).length, 1);
  assert.match(generator, /const compatScriptPath = path\.join\(__dirname, "verify-upstream-compat\.js"\)/);
  assert.match(generator, /const args = \[compatScriptPath, "--json"\]/);
  assert.match(generator, /const compat = runCompatMatrix\(\)/);
});

test("release-state is an explicit maintainer gate, not default contributor preflight", () => {
  const script = read(preflightScript);

  assert.match(script, /RUN_RELEASE_STATE=0/);
  assert.match(script, /--release-state\)/);
  assert.match(script, /RUN_RELEASE_STATE=1/);
  assert.match(script, /Skipped by default; run with --release-state/);
  assert.match(script, /node scripts\/verify-release-state\.js --github-repo taekchef\/claude-code-zh-cn/);
});

test("CI uses preflight as the Ubuntu job entrypoint", () => {
  const workflow = read(ciWorkflow);

  assert.match(workflow, /Check PR body auto-close keywords/);
  assert.match(workflow, /PR_BODY: \$\{\{ github\.event\.pull_request\.body \}\}/);
  assert.match(workflow, /node scripts\/check-pr-autoclose-keywords\.js --body-env PR_BODY/);
  assert.match(workflow, /bash scripts\/preflight\.sh --base "\$\{\{ github\.event\.pull_request\.base\.sha \}\}" --skip-release-state/);
  assert.match(workflow, /bash scripts\/preflight\.sh --skip-payload-source --skip-release-state/);
  assert.match(workflow, /windows-install-smoke:/);
  assert.match(workflow, /windows-2025-vs2026/);
  assert.doesNotMatch(workflow, /windows-latest/);
  assert.match(workflow, /node --test tests\/install-smoke\.test\.js/);
});

test("test remains mandatory when scope detection fails or only the website changes", () => {
  const workflow = read(ciWorkflow);
  const triggers = workflow.split("permissions:")[0];
  assert.match(triggers, /^  pull_request:/m);
  assert.match(triggers, /^  workflow_dispatch:/m);
  assert.doesNotMatch(triggers, /^  push:|^    paths(-ignore)?:/m);
  assert.ok(workflow.includes("if: ${{ !cancelled() }}"));
  assert.ok(workflow.includes("if: needs.changes.result != 'success'"));
  assert.ok(workflow.includes("if: needs.changes.outputs.docs == 'true'"));
  assert.ok(workflow.includes("if: needs.changes.outputs.website == 'true'"));
  assert.ok(workflow.includes("node --test tests/preflight.test.js tests/native-display-localization.test.js"));
});

test("known paths select appropriate checks and unknown files retain the full native matrix", () => {
  const { scopeFor, nativeVersions } = require("../scripts/ci-plan.js");
  assert.equal(scopeFor(["README.md", "site/index.html", "docs/guide.md"]), "docs");
  assert.equal(scopeFor(["analytics/src/events.mjs", "tests/analytics.test.js"]), "analytics");
  assert.equal(scopeFor(["docs/support-matrix.md", "tests/preflight.test.js"]), "checks");
  assert.equal(scopeFor(["verbs/zh-CN.json", "plugin/verbs/zh-CN.json", "site/catalog.js"]), "current");
  assert.equal(scopeFor(["plugin/commands/zh.md", "plugin/tips/zh-CN.json"]), "current");
  for (const file of ["cli-translations.json", "install.sh", "plugin/hooks/session-start.js",
    "plugin/skills/zh-cn-setup/SKILL.md", ".github/workflows/ci.yml", "new-file"]) {
    assert.equal(scopeFor(["README.md", file]), "full", file);
  }
  assert.equal(scopeFor([]), "full");
  const { support } = require("../scripts/upstream-compat.config.json");
  for (const scope of ["docs", "checks", "analytics"]) assert.deepEqual(nativeVersions(scope), {});
  const current = nativeVersions("current");
  assert.equal(current.macos, support.macosNativeExperimental.ceiling);
  assert.equal(current.linux, support.linuxNativeExperimental.ceiling);
  assert.deepEqual(current.windows, [{ shard: 0, versions: support.windowsNativeExperimental.ceiling }]);
  const full = nativeVersions("full");
  assert.deepEqual(full.linux.split(","), support.linuxNativeExperimental.representatives);
  assert.deepEqual(full.macos.split(","), support.macosNativeExperimental.representatives.filter(v =>
    v.localeCompare("2.1.242", "en", { numeric: true }) >= 0));
  const windows = full.windows.flatMap(group => group.versions.split(","));
  assert.deepEqual(windows.sort(), [...support.windowsNativeExperimental.representatives].sort());
});

test("mixed edits retain website and analytics coverage without triggering unrelated installation checks", () => {
  const { planFor } = require("../scripts/ci-plan.js");
  const analytics = "analytics/src/events.mjs";
  assert.deepEqual(planFor([analytics]), { scope: "analytics", docs: false, website: false });
  assert.deepEqual(planFor([analytics, "site/index.html", "README.md"]), { scope: "analytics", docs: true, website: true });
  assert.deepEqual(planFor(["docs/guide.md"]), { scope: "docs", docs: true, website: true });
  const mixed = planFor(["site/catalog.js", "plugin/scripts/usage.js", analytics]);
  assert.equal(mixed.scope, "sample");
  assert.equal(mixed.website, true);
  assert.equal(mixed.docs, false);
  assert.equal(planFor(["verbs/zh-CN.json"]).website, true);
  assert.equal(planFor(["cli-translations.json"]).website, true);
});

test("ordinary fixes cover both ends of each platform's tested window; patching and setup still run every version", () => {
  const { scopeFor, nativeVersions } = require("../scripts/ci-plan.js");
  const checks = ["AGENTS.md", "scripts/verify-native-install.js", "scripts/verify-upstream-compat.js"];
  assert.equal(scopeFor(checks), "sample");
  assert.equal(scopeFor(["plugin/scripts/session-report.js", "plugin/commands/zh.md", "tests/session-report.test.js"]), "sample");
  assert.equal(scopeFor(["plugin/scripts/usage.js", "analytics/src/metrics.mjs"]), "sample");
  for (const file of ["plugin/scripts/patch-bytecode.js", "bun-binary-io.js", "plugin/bin/claude-launcher", "install.ps1", "scripts/ci-plan.js"]) {
    assert.equal(scopeFor([...checks, file]), "full", file);
  }
  const sample = nativeVersions("sample");
  const full = nativeVersions("full");
  for (const os of ["linux", "macos"]) {
    const versions = full[os].split(",");
    assert.equal(sample[os], [versions[0], versions.at(-1)].join(","));
  }
  const { representatives } = require("../scripts/upstream-compat.config.json").support.windowsNativeExperimental;
  assert.deepEqual(sample.windows, [{ shard: 0, versions: [representatives[0], representatives.at(-1)].join(",") }]);
});

test("version promotion includes every addition and the previously verified ceiling, even across gaps", () => {
  const { scopeFor, nativeVersions } = require("../scripts/ci-plan.js");
  const next = require("../scripts/upstream-compat.config.json");
  const base = structuredClone(next);
  const files = ["scripts/upstream-compat.config.json", "plugin/support-window.json", "docs/support-matrix.md",
    "plugin/manifest.json", "plugin/.claude-plugin/plugin.json", "cli-translations.json", "plugin/cli-translations.json"];
  for (const platform of ["macos", "windows"]) {
    const entry = base.support[platform + "NativeExperimental"];
    entry.representatives.splice(-2);
    entry.ceiling = entry.representatives.at(-1);
    entry.excluded = entry.excluded.filter(v => v.localeCompare(entry.ceiling, "en", { numeric: true }) < 0);
    entry.verification = entry.verification.split(" · ").slice(0, -2).join(" · ");
  }
  assert.equal(scopeFor(files, base, next), "candidate");
  const plan = nativeVersions("candidate", base, next);
  assert.equal(plan.macos, next.support.macosNativeExperimental.representatives.slice(-3).join(","));
  assert.equal(plan.linux, next.support.linuxNativeExperimental.ceiling);
  assert.deepEqual(plan.windows, [{ shard: 0, versions: next.support.windowsNativeExperimental.representatives.slice(-3).join(",") }]);
  assert.equal(scopeFor([...files, "scripts/patch-aot.js"], base, next), "full");
  assert.equal(scopeFor(files, next, next), "full");
  for (const change of [
    c => c.support.macosNativeExperimental.representatives.shift(),
    c => c.support.windowsNativeExperimental.excluded.shift(),
    c => c.support.linuxNativeExperimental.requires.push("new dependency"),
    c => c.checks.displayAudit.commands.pop(),
    c => c.support.windowsNativeExperimental.verification = "rewritten",
  ]) {
    const edited = structuredClone(next);
    change(edited);
    assert.equal(scopeFor(files, base, edited), "full");
  }
});

test("only pull requests and single-commit candidate automation use the first-parent diff", () => {
  const { useChangedFiles } = require("../scripts/ci-plan.js");
  const bot = { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR: "github-actions[bot]", GITHUB_REF_NAME: "codex/native-latest-2.1.352" };
  assert.equal(useChangedFiles({ GITHUB_EVENT_NAME: "pull_request" }), true);
  assert.equal(useChangedFiles(bot), true);
  assert.equal(useChangedFiles({ ...bot, GITHUB_ACTOR: "maintainer" }), false);
  assert.equal(useChangedFiles({ ...bot, GITHUB_REF_NAME: "main" }), false);
  assert.equal(useChangedFiles({ ...bot, GITHUB_EVENT_NAME: "schedule" }), false);
});

test("weekly regression runs preflight and the analytics shortcut has its own test", () => {
  const workflow = read(ciWorkflow);
  assert.match(workflow, /^  schedule:\s*(?:#.*\s*)?- cron:/m);
  assert.match(workflow, /if: github\.event_name != 'pull_request'\s+run: bash scripts\/preflight\.sh --skip-payload-source/);
  assert.match(workflow, /if: needs\.changes\.outputs\.scope == 'analytics'\s+run: node --test tests\/analytics\.test\.js/);
});

test("CONTRIBUTING points contributors at the one-command preflight", () => {
  const text = read(contributing);

  assert.match(text, /bash scripts\/preflight\.sh/);
  assert.match(text, /本地校验/);
  assert.match(text, /普通贡献者不需要 GitHub CLI、tag 或 GitHub Release/);
  assert.match(text, /bash scripts\/preflight\.sh --release-state/);
  assert.match(text, /维护者发布闸门/);
  assert.doesNotMatch(text, /release-state \| `node scripts\/verify-release-state\.js --github-repo taekchef\/claude-code-zh-cn`/);
});

function escapeSnippet(snippet) {
  return new RegExp(snippet.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}
