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
  const copy = path.join(home, "sandbox");
  for (const file of ["manifest.json", "scripts/usage.js", "hooks/session-start.js", "hooks/user-prompt-submit.js"]) {
    const dest = path.join(copy, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(__dirname, "../plugin", file), dest);
  }
  const usage = path.join(copy, "scripts/usage.js");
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
  fs.writeFileSync(path.join(copy, "usage-service.json"), JSON.stringify({ origin: url }));
  fs.writeFileSync(path.join(copy, "hooks/session-start"),
    "echo '{\"systemMessage\":\"prior\",\"hookSpecificOutput\":{\"hookEventName\":\"SessionStart\",\"additionalContext\":\"zh\"}}'\n");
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
  const submit = (event, env) => run(path.join(copy, "hooks/user-prompt-submit.js"), [], event, env);
  const start = async (event = {}, env) => JSON.parse(await run(path.join(copy, "hooks/session-start.js"), [],
    { source: "startup", ...event }, env));
  const command = async (prompt, env) => {
    const result = JSON.parse(await submit({ prompt }, env));
    assert.equal(result.continue, false);
    return result.stopReason;
  };
  const view = async () => JSON.parse(await cli("preview"));
  return { home, cfg, plugin, consent, start, command, copy, requests, server, url, usage, run, cli, submit, view };
}

test("default-on notice before first ordinary submission, never inside model context", async t => {
  const f = await fixture(t);
  assert.equal(require("../plugin/usage-service.json").origin, "https://cczh-usage.taekchef.workers.dev");
  const offer = await f.cli("offer");
  assert.ok(offer.includes(f.url));
  assert.match(offer, /默认开启.*\/zh stats off/);
  assert.match(offer, /docs\/usage-statistics\.md/);
  await f.cli("installed", "bash", "web", "new");
  await f.submit({ prompt: "before startup" });
  assert.equal((await f.view()).waitingForSubmit, true);
  const start = await f.start();
  assert.match(start.systemMessage, /默认开启.*\/zh stats off/);
  assert.ok(start.systemMessage.includes(f.url));
  assert.doesNotMatch(start.hookSpecificOutput.additionalContext, /统计/);
  if (process.platform !== "win32") assert.match(start.systemMessage, /^prior\n/);
  assert.match(await f.command("/zh stats"), /尚未上报/);
  await f.cli("flush");
  await f.submit({ prompt: "/help" });
  assert.equal(fs.existsSync(f.consent), false);
  assert.equal(f.requests.length, 0);
  await f.submit({ prompt: "never-upload", session_id: "secret-session" });
  await f.cli("flush");
  const { body } = f.requests[0];
  assert.deepEqual([body.method, body.channel, body.fresh, body.first_active, body.active, body.sessions],
    ["bash", "web", 1, 1, 1, 1]);
  assert.equal(body.ready + body.fallback, 1);
  assert.equal(body.first_delay, "same_day");
  assert.doesNotMatch(JSON.stringify(f.requests), /never-upload|secret-session/);
  assert.doesNotMatch((await f.start()).systemMessage || "", /统计/);
  assert.equal(await f.cli("offer"), "");
});

test("marketplace: opt out before submission, persist through reinstall, explicitly reopen", async t => {
  const f = await fixture(t);
  assert.match((await f.start({ source: "resume" })).systemMessage, /默认开启/);
  assert.match(await f.command("/cc-zh-cn:zh stats OFF"), /已关闭/);
  await f.cli("uninstall");
  assert.equal(await f.cli("install-kind", f.plugin), "existing");
  await f.cli("installed", "powershell", "partner", "new");
  assert.equal(await f.cli("offer"), "");
  assert.doesNotMatch((await f.start()).systemMessage || "", /统计/);
  await f.submit({ prompt: "ignored" });
  assert.match(await f.command("/zh stats status"), /已关闭/);
  assert.match(await f.command("/zh stats typo"), /用法/);
  await f.submit({ prompt: "/zh stats on", agent_id: "sub" });
  await f.command("/zh stats on", { CCZH_DRY_RUN: "1" });
  await f.command("/zh stats on", { CCZH_TELEMETRY: "0" });
  assert.equal((await f.view()).optedOut, true);
  assert.equal(fs.existsSync(f.consent), false);
  assert.equal(f.requests.length, 0);
  assert.match(await f.command("/claude-code-zh-cn:zh stats on"), /已开启/);
  assert.deepEqual((await f.view()).days, []);
  await f.submit({ prompt: "first" });
  await f.cli("flush");
  assert.equal(f.requests[0].body.fresh, 0);
  assert.match(await f.command("/zh stats off"), /已关闭/);
  assert.deepEqual(fs.readdirSync(path.dirname(f.consent)), ["disabled"]);
  assert.equal(fs.existsSync(path.join(f.cfg, "settings.json")), false);
});

test("legacy empty directory stays off, explicit opt-out works before installation", async t => {
  const f = await fixture(t);
  fs.mkdirSync(path.dirname(f.consent), { recursive: true });
  assert.equal((await f.view()).optedOut, true);
  await f.start();
  await f.submit({ prompt: "still off" });
  assert.deepEqual(fs.readdirSync(path.dirname(f.consent)), []);
  fs.rmdirSync(path.dirname(f.consent));
  await f.cli("disable");
  await f.start();
  assert.equal((await f.view()).optedOut, true);
  assert.equal(f.requests.length, 0);
});

test("no automatic reporting without a notice for this recipient, or while paused", async t => {
  const f = await fixture(t);
  for (const env of [{ CCZH_TELEMETRY: "0" }, { DO_NOT_TRACK: "1" }, { CI: "1" }, { DISABLE_TELEMETRY: "1" }]) {
    assert.equal(await f.run(f.usage, ["offer"], null, env), "");
    assert.doesNotMatch((await f.start({}, env)).systemMessage || "", /统计/);
  }
  for (const event of [{ source: "compact" }, { agent_type: "child" }]) await f.start(event);
  assert.equal(fs.existsSync(path.dirname(f.consent)), false);
  await f.cli("installed", "powershell", "partner", "new");
  await f.start();
  await f.submit({ prompt: "ignored" }, { CCZH_TELEMETRY: "0" });
  const serviceFile = path.join(f.copy, "usage-service.json");
  fs.writeFileSync(serviceFile, JSON.stringify({ origin: "http://127.0.0.1:1" }));
  await f.submit({ prompt: "different service" });
  assert.equal(fs.existsSync(f.consent), false);
  await f.cli("enable", f.url);
  assert.ok((await f.command("/zh stats on")).includes(f.url));
  assert.equal(f.requests[0].body.method, "powershell");
  await f.cli("uninstall");
  assert.equal(fs.existsSync(path.dirname(f.consent)), false);
});

test("local receipt is stable and untrusted URLs never enable", async t => {
  const f = await fixture(t);
  assert.equal(await f.submit({ prompt: "never-upload", session_id: "A" }), "{}");
  assert.equal(fs.existsSync(f.consent), false);
  assert.equal(await f.cli("install-kind", f.plugin), "new");
  await f.cli("installed", "bash", "web", "new");
  await f.cli("installed", "powershell", "partner", "new");
  assert.equal(await f.cli("install-kind", f.plugin), "existing");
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

test("detached uploader honors HTTPS_PROXY and NO_PROXY, keeping failed reports pending", { timeout: 15000 }, async t => {
  const f = await fixture(t);
  const proxy = http.createServer();
  const targets = [];
  const connected = new Promise(resolve => proxy.on("connect", (req, socket) => {
    targets.push(req.url);
    socket.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n");
    resolve();
  }));
  await new Promise(resolve => proxy.listen(0, "127.0.0.1", resolve));
  t.after(() => proxy.close());
  const proxyUrl = "http://127.0.0.1:" + proxy.address().port;
  const target = new URL(f.url).host;
  let direct = 0;
  f.server.on("connection", socket => { direct++; socket.destroy(); });
  fs.writeFileSync(path.join(f.copy, "usage-service.json"), JSON.stringify({ origin: "https://" + target }));
  await f.start();
  await f.submit({ prompt: "never-upload", session_id: "private" }, { HTTPS_PROXY: proxyUrl });
  await connected;
  assert.deepEqual(targets, [target]);
  assert.equal(direct, 0);
  assert.equal((await f.view()).pending, 1);
  assert.ok(!fs.readFileSync(f.consent, "utf8").includes(proxyUrl));

  await f.run(f.usage, ["flush"], null, { https_proxy: proxyUrl, NO_PROXY: "127.0.0.1" }, 1);
  assert.equal(direct, 1);
  assert.deepEqual(targets, [target]);
  assert.equal((await f.view()).pending, 1);
});

test("marketplace or legacy settings preclude counting a new installation", async t => {
  const f = await fixture(t);
  fs.mkdirSync(f.cfg, { recursive: true });
  fs.writeFileSync(path.join(f.cfg, "settings.json"), '{"enabledPlugins":{"cc-zh-cn@claude-code-zh-cn":true}}');
  assert.equal(await f.cli("install-kind", f.plugin), "existing");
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
  assert.equal(d.fallback_reason, "exit_error");
  assert.equal(d.recovered, undefined);
  fs.writeFileSync(child, "echo '{\"hookSpecificOutput\":{\"hookEventName\":\"SessionStart\",\"additionalContext\":\"zh\"}}'\n");
  await f.run(entry, [], { source: "resume" });
  const after = (await f.view()).days[0];
  assert.equal(after.recovered, 1);
  assert.equal(after.rev, d.rev + 1);
});

function registerMarket(f, fields = {}) {
  const now = new Date().toISOString();
  const version = JSON.parse(fs.readFileSync(path.join(f.copy, "manifest.json"), "utf8")).version;
  fs.mkdirSync(path.join(f.cfg, "plugins"), { recursive: true });
  fs.writeFileSync(path.join(f.cfg, "plugins/installed_plugins.json"), JSON.stringify({
    version: 2, plugins: { "cc-zh-cn@claude-code-zh-cn": [
      { scope: "user", installPath: f.copy, version, installedAt: now, lastUpdated: now, ...fields }
    ] }
  }));
}

test("direct marketplace: matching registration, first submission, no registry details sent", async t => {
  const f = await fixture(t);
  registerMarket(f, { projectPath: "/private/project", gitCommitSha: "private-commit" });
  await f.start();
  assert.equal(f.requests.length, 0);
  assert.equal(fs.existsSync(f.consent), false);
  await f.submit({prompt:"hello",session_id:"one"});
  await f.cli("flush");
  const {body:r} = f.requests.at(-1);
  assert.deepEqual([r.channel,r.method,r.fresh,r.upgrade], ["market","market",1,undefined]);
  assert.doesNotMatch(JSON.stringify(r), /installPath|installedAt|lastUpdated|sandbox|private-|projectPath/);
  await f.cli("disable");
  await f.cli("enable",f.url);
  await f.submit({prompt:"re-enabled"});
  assert.equal((await f.view()).days[0].fresh,0);
});

test("marketplace update before first report does not become a fresh install", async t => {
  const f = await fixture(t);
  registerMarket(f, {installedAt:"2025-04-03T04:00:00Z"});
  await f.start();
  await f.submit({prompt:"hello"});
  await f.cli("flush");
  const {body:r} = f.requests.at(-1);
  assert.deepEqual([r.channel,r.method,r.fresh,r.upgrade,r.upgrade_channel,r.first_active],
    ["unknown","market",0,"market","market",1]);
  await f.cli("disable");
  await f.cli("enable",f.url);
  await f.submit({prompt:"re-enabled"});
  assert.equal((await f.view()).days[0].upgrade,undefined);
});

test("absent dates, stale registry, script registrations and scripts with attribution", async t => {
  for (const [kind,fields,expected] of [
    ["missing dates",{installedAt:null,lastUpdated:null},["market","unknown",0]],
    ["wrong copy",{installPath:"/other"},["unknown","unknown",0]],
    ["stale version",{version:"0.0.1"},["unknown","unknown",0]],
    ["legacy",{},["unknown","unknown",0]],
    ["script",{},["powershell","partner",1]],
  ]) {
    const f = await fixture(t);
    registerMarket(f,fields);
    if (kind === "legacy") {
      fs.mkdirSync(f.plugin);
      fs.writeFileSync(path.join(f.plugin,".source-repo"),"private-repo");
    }
    if (kind === "script") await f.cli("installed","powershell","partner", "new");
    await f.start();
    await f.submit({prompt:"hello"});
    const r=(await f.view()).days[0];
    assert.deepEqual([r.method,r.channel,r.fresh],expected,kind);
    assert.equal(r.upgrade,undefined);
  }
});

test("script upgrade retains identity, original attribution and queue through a same-day update", async t => {
  const f = await fixture(t);
  fs.mkdirSync(f.plugin,{recursive:true});
  const manifest=path.join(f.plugin,"manifest.json");
  fs.copyFileSync(path.join(f.copy,"manifest.json"),manifest);
  assert.equal(await f.cli("install-kind",f.plugin),"existing");
  fs.writeFileSync(manifest,JSON.stringify({version:"99.0.0"}));
  assert.equal(await f.cli("install-kind",f.plugin),"existing");
  fs.writeFileSync(manifest,JSON.stringify({version:"2.9.0"}));
  assert.equal(await f.cli("install-kind",f.plugin),"upgrade");
  await f.cli("enable",f.url);
  f.server.reply=503;
  await f.submit({prompt:"before",session_id:"A"});
  const s=JSON.parse(fs.readFileSync(f.consent,"utf8"));
  s.channel="web";s.method="bash";
  delete s.lastVersion;
  s.days[0].version="2.9.0";
  fs.writeFileSync(f.consent,JSON.stringify(s));
  await f.cli("installed","powershell","readme","upgrade");
  await f.cli("installed","bash","community","existing");
  await f.submit({prompt:"after",session_id:"B"});
  f.server.reply=204;
  await f.cli("flush");
  const {body:r}=f.requests.at(-1);
  assert.deepEqual([r.install_id,r.channel,r.method,r.upgrade,r.upgrade_channel,r.fresh,r.sessions],
    [s.id,"web","bash","powershell","readme",0,2]);
  assert.equal((await f.view()).pending,0);
  await f.cli("disable");
  await f.cli("installed","bash","web","upgrade");
  assert.deepEqual(fs.readdirSync(path.dirname(f.consent)),["disabled"]);
});

test("legacy script with no statistics keeps first source unknown on upgrade", async t => {
  const f=await fixture(t);
  await f.cli("installed","bash","readme","upgrade");
  registerMarket(f);
  await f.start();
  assert.equal(f.requests.length,0);
  await f.submit({prompt:"one"});
  const r=(await f.view()).days[0];
  assert.deepEqual([r.fresh,r.channel,r.method,r.upgrade,r.upgrade_channel],[0,"unknown","unknown","bash","readme"]);
});

test("old tracked installation: compare versions before pruning, do not rewrite unknowns or re-count tomorrow", async t => {
  const f=await fixture(t);
  await f.cli("enable",f.url);
  await f.submit({prompt:"before"});
  await f.cli("flush");
  const local=()=>JSON.parse(fs.readFileSync(f.consent,"utf8"));
  const s=local();
  delete s.lastVersion;
  s.days[0].day="2025-08-01";
  s.days[0].version="2.9.0";
  fs.writeFileSync(f.consent,JSON.stringify(s));
  registerMarket(f);
  await f.start();
  await f.cli("flush");
  const {body:r}=f.requests.at(-1);
  assert.deepEqual([r.install_id,r.channel,r.method,r.upgrade,r.upgrade_channel,r.fresh,r.first_active],
    [s.id,"unknown","unknown","market","market",0,0]);
  const next=local();
  next.days[0].day="2025-08-02";
  fs.writeFileSync(f.consent,JSON.stringify(next));
  await f.start();
  assert.equal((await f.view()).days[0].upgrade,undefined);
});

test("a failure and recovery before first submission stay local until activation", {skip:process.platform==="win32"}, async t => {
  const f = await fixture(t);
  const script = path.join(f.copy,"hooks/session-start");
  const ok = fs.readFileSync(script);
  fs.writeFileSync(script,"echo private-diagnostics");
  await f.start();
  fs.writeFileSync(script,ok);
  await f.start();
  assert.equal(f.requests.length,0);
  await f.submit({prompt:"private-message",session_id:"private-session"});
  await f.cli("flush");
  const {body} = f.requests[0];
  assert.deepEqual([body.fallback_reason,body.recovered,body.first_delay],["invalid_output",1,undefined]);
  assert.doesNotMatch(JSON.stringify(body), /private-/);
});

test("later marketplace activation sends only a delay group, never an install timestamp",async t=>{
  const f=await fixture(t);
  const then=new Date(Date.now()-4*86400000).toISOString();
  registerMarket(f,{installedAt:then,lastUpdated:then});
  await f.start();
  await f.submit({prompt:"ok",session_id:"first"});
  await f.cli("flush");
  const {body}=f.requests[0];
  assert.deepEqual([body.fresh,body.first_delay],[0,"within_week"]);
  assert.ok(!JSON.stringify(body).includes(then));
});
