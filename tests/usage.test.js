"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

async function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "usage-"));
  const cfg = path.join(home, ".claude");
  const plugin = path.join(cfg, "plugins/claude-code-zh-cn");
  const consent = path.join(cfg, ".cczh-usage/consent.json");
  const usage = path.resolve(__dirname, "../plugin/scripts/usage.js");
  const requests = [];
  const server = http.createServer((req, res) => {
    let data = "";
    req.on("data", part => { data += part; });
    req.on("end", () => {
      requests.push({ url: req.url, body: JSON.parse(data) });
      res.writeHead(server.reply || 204).end();
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }); });
  const url = "http://127.0.0.1:" + server.address().port;
  function run(entry, args, input, env = {}, code = 0) {
    return new Promise((resolve, reject) => {
      const proc = spawn(process.execPath, [entry, ...args], {
        env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || "", HOME: home,
          USERPROFILE: home, CLAUDE_CONFIG_DIR: cfg, ANTHROPIC_API_KEY: "never-upload", ...env }
      });
      let output = "", error = "";
      proc.stdout.on("data", s => { output += s; });
      proc.stderr.on("data", s => { error += s; });
      proc.on("error", reject);
      proc.on("close", n => n === code ? resolve(output.trim()) : reject(new Error(n + " " + error)));
      proc.stdin.end(input ? JSON.stringify(input) : "");
    });
  }
  const cli = (...args) => run(usage, args);
  const submit = (event, env) => run(path.resolve(__dirname, "../plugin/hooks/user-prompt-submit.js"), [], event, env);
  const view = async () => JSON.parse(await cli("preview"));
  return { home, cfg, plugin, consent, requests, server, url, usage, run, cli, submit, view };
}

test("published service is opt-in, showing an offer never enables reporting", async t => {
  const f = await fixture(t);
  const service = "https://cczh-usage.taekchef.workers.dev";
  const offer = await f.cli("offer");
  assert.ok(offer.includes(service));
  assert.match(offer, /默认关闭/);
  assert.match(offer, /docs\/usage-statistics\.md/);
  assert.equal(await f.run(f.usage, ["offer"], null, { DO_NOT_TRACK: "1" }), "");
  assert.equal(await f.cli("status"), "统计未启用");
  assert.equal(fs.existsSync(f.consent), false);
  // No installation receipt or observed events, so enabling has nothing to transmit.
  await f.cli("enable");
  const status = JSON.parse(await f.cli("status"));
  assert.deepEqual([status.enabled, status.url, status.pending], [true, service, 0]);
  assert.equal(await f.cli("offer"), "");
  await f.cli("disable");
  assert.equal(fs.existsSync(f.consent), false);
});

test("default off, local receipt is stable, downgrade and untrusted URLs never enable", async t => {
  const f = await fixture(t);
  assert.equal(await f.submit({ prompt: "never-upload", session_id: "A" }), "{}");
  assert.equal(fs.existsSync(f.consent), false);
  assert.equal(await f.cli("is-new", f.plugin), "yes");
  await f.cli("installed", "bash", "web");
  await f.cli("installed", "powershell", "partner");
  assert.equal(await f.cli("is-new", f.plugin), "no");
  assert.equal(fs.existsSync(f.consent), false);
  for (const url of ["http://example.org", "https://a:pw@localhost", "https://example.org/private"]) {
    await f.run(f.usage, ["enable", url], null, {}, 1);
  }
  await f.run(f.usage, ["enable", f.url], null, { DISABLE_TELEMETRY: "1" }, 1);
  assert.equal(f.requests.length, 0);
  await f.cli("enable", f.url);
  await f.cli("enable", f.url);
  assert.equal(f.requests.length, 1);
  const { body, url } = f.requests[0];
  assert.equal(url, "/v1/days");
  assert.deepEqual([body.fresh, body.method, body.channel, body.active], [1, "bash", "web", 0]);
  assert.equal((await f.view()).pending, 0);
  await f.cli("disable");
  assert.equal(fs.existsSync(f.consent), false);
  assert.equal(await f.submit({ prompt: "never-upload" }), "{}");
  assert.equal(f.requests.length, 1);
});

test("ordinary Chinese submissions deduplicate locally, protect content, and retry failed uploads", async t => {
  const f = await fixture(t);
  await f.cli("enable", f.url);
  const msg = { prompt: "never-upload", session_id: "raw-session", cwd: "/secret/path" };
  for (const m of [{...msg, prompt: "/help"}, {...msg, prompt: "  "}, {...msg, agent_id: "sub"}]) await f.submit(m);
  for (const flag of ["CI", "DO_NOT_TRACK", "DISABLE_TELEMETRY", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", "CCZH_DRY_RUN", "ZH_CN_SKILL_I18N_HOOK"]) {
    await f.submit(msg, { [flag]: "1" });
  }
  fs.mkdirSync(f.plugin, { recursive: true });
  fs.writeFileSync(path.join(f.plugin, ".language-mode"), "en");
  await f.submit(msg);
  assert.deepEqual((await f.view()).days, []);
  fs.writeFileSync(path.join(f.plugin, ".language-mode"), "zh-CN");
  f.server.reply = 503;
  await f.submit(msg);
  await f.submit(msg);
  await f.submit({...msg, session_id: "raw-session-2"});
  await f.submit({...msg, session_id: undefined});
  await f.run(f.usage, ["flush"], null, {}, 1);
  assert.equal((await f.view()).pending, 1);
  f.server.reply = 204;
  await f.cli("flush");
  const d = (await f.view()).days[0];
  assert.deepEqual([d.active, d.first_active, d.sessions, d.sid_gap, d.fresh, d.rev], [1, 1, 2, 1, 0, 3]);
  assert.equal((await f.view()).pending, 0);
  assert.doesNotMatch(JSON.stringify(f.requests) + fs.readFileSync(f.consent, "utf8"), /never-upload|raw-session|secret\/path/);
  assert.deepEqual(Object.keys(f.requests.at(-1).body).sort(),
    "active channel day fallback first_active fresh install_id method os ready rev sessions sid_gap v version".split(" "));
});

test("marketplace or legacy settings preclude counting a new installation", async t => {
  const f = await fixture(t);
  fs.mkdirSync(f.cfg, { recursive: true });
  fs.writeFileSync(path.join(f.cfg, "settings.json"), '{"enabledPlugins":{"cc-zh-cn@claude-code-zh-cn":true}}');
  assert.equal(await f.cli("is-new", f.plugin), "no");
  await f.cli("enable", f.url);
  assert.equal(f.requests.length, 0);
  fs.writeFileSync(f.consent, "{bad json");
  assert.equal(await f.submit({ prompt: "still works" }), "{}");
  await f.cli("disable");
});

test("startup and fallback only count on real session entry", { skip: process.platform === "win32" }, async t => {
  const f = await fixture(t);
  await f.cli("enable", f.url);
  for (const file of ["manifest.json", "scripts/usage.js", "hooks/session-start.js"]) {
    const dest = path.join(f.plugin, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "../plugin", file), dest);
  }
  const entry = path.join(f.plugin, "hooks/session-start.js");
  const child = path.join(f.plugin, "hooks/session-start");
  fs.writeFileSync(child, "echo '{\"hookSpecificOutput\":{\"hookEventName\":\"SessionStart\",\"additionalContext\":\"zh\"}}'\n");
  await f.run(entry, [], { source: "compact" });
  assert.equal((await f.view()).days.length, 0);
  await f.run(entry, [], { source: "startup" });
  fs.writeFileSync(child, "exit 1\n");
  await f.run(entry, [], { source: "resume" });
  await f.cli("flush");
  const d = (await f.view()).days[0];
  assert.deepEqual([d.ready, d.fallback, d.active], [1, 1, 0]);
});
