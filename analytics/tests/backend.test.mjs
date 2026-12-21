import test from "node:test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {existsSync, mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {database, listen, assets} from "../src/local.mjs";
import worker, {purge} from "../src/worker.mjs";
import {today, shift, validate, upsert, rowValues} from "../src/events.mjs";
import {simulate} from "../src/sample.mjs";
import {aggregate} from "../src/aggregate.mjs";
import {report} from "../src/metrics.mjs";

import {verifier} from "../src/admin.mjs";

const password = "local-only-password";
const origin = "https://example.test";
function credentials(value, site=origin) {
  const body = JSON.stringify({password:value});
  return {method:"POST",headers:{origin:site,"content-type":"application/json","content-length":String(Buffer.byteLength(body))},body};
}
const cookie = res => res.headers.get("set-cookie").split(";")[0];
function event(extra={}) {
  return {v:1, install_id:crypto.randomUUID(), day:today(), rev:1, channel:"web", method:"bash",
    os:"mac",version:"2.25.1",fresh:1,ready:0,fallback:0,active:0,first_active:0,sessions:0,sid_gap:0,...extra};
}
async function setup(t) {
  const DB=database();
  t.after(()=>DB.sql.close());
  const env={DB, ADMIN_TOKEN:"b".repeat(40),ID_SECRET:"a".repeat(40),ASSETS:assets};
  const call=(path,options)=>worker.fetch(new Request("https://example.test"+path,options),env);
  const post=r=>{
    const body=JSON.stringify(r);
    return call("/v1/days",{method:"POST",headers:{"content-length":String(Buffer.byteLength(body)),
      "content-type":"application/json"},body});
  };
  DB.sql.prepare("INSERT INTO admin_login(id,verifier) VALUES(1,?)").run(await verifier(env.ADMIN_TOKEN,password));
  const signIn=(value=password,site=origin)=>call("/api/login",credentials(value,site));
  let existing;
  const get=async(q="")=>{
    existing ||= cookie(await signIn());
    return call("/api/report?end="+today()+q,{headers:{cookie:existing}});
  };
  return {env,DB,post,get,call,signIn};
}

test("Beijing midnight, allowed envelope, body bound, auth, clean empty state",async t=>{
  assert.equal(today(Date.parse("2025-12-31T16:00Z")),"2026-01-01");
  const {post,call,get,env}=await setup(t);
  for (const extra of [{day:shift(today(),1)},{day:shift(today(),-4)},{channel:"__proto__"},
    {version:"<script>"},{first_active:1},{sessions:1},{active:1},{rev:0},{key:"anything"},{install_id:"x"}]) {
    assert.ok(validate(event(extra)));
    assert.equal((await post(event(extra))).status,422);
  }
  assert.equal((await post(event({path:"a".repeat(1800)}))).status,413);
  assert.equal((await call("/api/report")).status,401);
  assert.equal((await call("/api/report",{headers:{authorization:"Bearer wrong"}})).status,401);
  assert.equal((await get("&os=__proto__")).status,400);
  assert.equal((await get("&days=17")).status,400);
  const empty=await (await get()).json();
  assert.equal(empty.meta.latest,null);
  assert.equal(empty.summary.received,0);
  assert.equal(empty.summary.d7,null);
  const page=await call("/");
  assert.equal(page.status,200);
  assert.match(page.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  assert.doesNotMatch(await page.text(),/bbbbbbbb/);
  assert.equal((await call("/src/worker.mjs")).status,404);
  env.LIMITER={limit:async()=>({success:false})};
  assert.equal((await post(event())).status,429);
  env.ADMIN_TOKEN="";
  assert.equal((await get()).status,503);
});

test("password login persists, renews, rejects legacy authorization and revokes the current browser",async t=>{
  const {env,DB,signIn,call}=await setup(t);
  const get=token=>call("/api/report",{headers:{cookie:token}});
  assert.equal((await call("/api/report",{headers:{authorization:"Bearer "+env.ADMIN_TOKEN}})).status,401);
  assert.equal((await signIn(password,"https://elsewhere.test")).status,403);
  assert.equal((await signIn("x".repeat(1100))).status,413);
  assert.equal((await signIn("wrong")).status,401);
  const res=await signIn(), other=cookie(await signIn());
  assert.equal(res.status,204);
  const header=res.headers.get("set-cookie"), current=cookie(res);
  for(const attr of ["__Host-cczh=","Secure","Path=/","SameSite=Strict","HttpOnly","Max-Age=7776000"])assert.ok(header.includes(attr));
  assert.ok(!header.includes(password)&&!header.includes("Domain="));
  assert.notEqual(other,current);
  assert.equal(DB.sql.prepare("SELECT attempts FROM admin_login").get().attempts,0);
  assert.ok(!JSON.stringify(DB.sql.prepare("SELECT * FROM admin_sessions").all()).includes(current.split("=")[1]));
  assert.equal((await get(current)).status,200);
  assert.equal((await get(current+"x")).status,401);
  assert.equal((await call("/api/github",{headers:{cookie:current}})).status,200);
  DB.sql.exec("UPDATE admin_sessions SET expires=unixepoch()+3600");
  assert.match((await get(current)).headers.get("set-cookie"),/Max-Age=7776000/);
  const end=site=>call("/api/logout",{method:"POST",headers:{cookie:current,origin:site}});
  assert.equal((await end("https://elsewhere.test")).status,403);
  const out=await end(origin);
  assert.equal(out.status,204);
  assert.match(out.headers.get("set-cookie"),/Max-Age=0/);
  assert.equal((await get(current)).status,401);
  assert.equal((await get(other)).status,200);
  DB.sql.exec("UPDATE admin_sessions SET expires=unixepoch()-1");
  assert.equal((await get(other)).status,401);
  await purge(env);
  assert.equal(DB.sql.prepare("SELECT COUNT(*) AS n FROM admin_sessions").get().n,0);
  const old=cookie(await signIn());
  env.ADMIN_TOKEN="z".repeat(48);
  assert.equal((await get(old)).status,401);
});

test("concurrent login attempts share a cooldown without blocking ingestion or signed-in browsers",async t=>{
  const {DB,post,signIn,call}=await setup(t);
  const current=cookie(await signIn());
  const tries=await Promise.all(Array.from({length:7},()=>signIn("incorrect")));
  assert.equal(tries.filter(r=>r.status===401).length,5);
  assert.equal(tries.filter(r=>r.status===429).length,2);
  const blocked=await signIn();
  assert.equal(blocked.status,429);
  assert.ok(Number(blocked.headers.get("retry-after"))>0);
  assert.equal((await call("/api/report",{headers:{cookie:current}})).status,200);
  assert.equal((await post(event())).status,204);
  DB.sql.exec("UPDATE admin_login SET retry_at=0");
  assert.equal((await signIn()).status,204);
});

test("duplicates, late revisions, immutable source, one milestone, no raw identifiers in reports",async t=>{
  const {DB,post,get}=await setup(t);
  const a=event({day:shift(today(),-1)});
  const b={...a,rev:2,active:1,first_active:1,sessions:2};
  for (const row of [a,b,b,a,{...b,rev:3,sessions:1}]) assert.equal((await post(row)).status,204);
  const saved=DB.sql.prepare("SELECT * FROM days").get();
  assert.equal(saved.sessions,2);
  assert.equal(saved.rev,2);
  assert.notEqual(saved.subject,a.install_id);
  assert.match(saved.subject,/^[a-f0-9]{64}$/);
  assert.equal((await post({...a,day:today()})).status,409);
  assert.equal((await post({...a,day:today(),fresh:0,ready:1,channel:"partner"})).status,409);
  assert.equal((await post({...b,day:today(),fresh:0,first_active:0})).status,204);
  const response=await get();
  assert.equal(response.headers.get("cache-control"),"no-store");
  const r=await response.json();
  assert.equal(r.summary.active,1);
  assert.equal(r.summary.days,2);
  assert.equal(r.summary.sessions,4);
  assert.equal(r.summary.d1,1);
  assert.equal(r.summary.d7,null);
  assert.doesNotMatch(JSON.stringify(r),new RegExp(saved.subject+"|"+a.install_id+"|subject|install_id"));
});

test("direct market acquisition and upgrades stay distinct, including retries, old clients and filters",async t=>{
  const {post,get}=await setup(t);
  const old=event({channel:"unknown",method:"unknown",fresh:0,ready:1,day:shift(today(),-2)});
  const viaMarket={upgrade:"market",upgrade_channel:"market"};
  const market=event({channel:"market",method:"market",active:1,sessions:1,first_active:1});
  for (const bad of [{...market,...viaMarket},{...market,method:"bash"},{...old,upgrade:"market"},
    {...old,...viaMarket,upgrade_channel:"readme"},{...old,...viaMarket,upgrade:"private/path"},
    {...old,upgrade:"bash",upgrade_channel:"__proto__"}]) {
    assert.equal((await post(bad)).status,422);
  }
  const next={...old,...viaMarket,day:shift(today(),-1),version:"2.29.0"};
  const latest={...old,day:today(),upgrade:"powershell",upgrade_channel:"web",version:"2.30.0"};
  const other=event({...viaMarket,channel:"readme",fresh:0,ready:1});
  for(const row of [market,old,latest,next,latest,other,{...old,day:today(),rev:2,version:"2.30.0"}]) {
    assert.equal((await post(row)).status,204);
  }
  assert.equal((await post({...latest,rev:3,channel:"web"})).status,409);
  const result=await (await get()).json();
  assert.deepEqual([result.summary.received,result.summary.fresh,result.summary.upgraded],[3,1,2]);
  assert.equal(result.channels.find(r=>r.id==="unknown").upgraded,1);
  assert.deepEqual(result.upgrades,[
    {channel:"market",method:"market",installs:1},{channel:"web",method:"powershell",installs:1}
  ]);
  const direct=await (await get("&channel=market&method=market")).json();
  assert.deepEqual([direct.summary.fresh,direct.summary.upgraded,direct.upgrades],[1,0,[]]);
  const readme=await (await get("&channel=readme")).json();
  assert.deepEqual(readme.upgrades,[{channel:"market",method:"market",installs:1}]);
});

test("D7 is exact, activation allows day 6, excludes day 7 and immature installs",async t=>{
  const {DB}=await setup(t);
  const insert=DB.sql.prepare(upsert);
  for (const [id,install,first,again] of [["a",-13,-7,0],["b",-14,-7,-1],["c",-3,-2,-1],["d",-6,null,null]]) {
    for (const k of new Set([install,first,again])) {
      if (k==null) continue;
      const active=+(k===first||k===again);
      insert.run(...rowValues(id,event({fresh:+(k===install),first_active:+(k===first),active,sessions:active,day:shift(today(),k)})));
    }
  }
  const {summary:s}=await aggregate(DB,today(),30,{});
  assert.deepEqual([s.fresh,s.eligible,s.waiting,s.activated,s.stable,s.stableBase],[4,3,1,1,1,1]);
  assert.deepEqual([s.kept7,s.base7,s.d7],[1,2,.5]);
});

test("SQL stays within D1 compound limits and matches the per-install calculation",async t=>{
  const {DB}=await setup(t);
  const rows=simulate(), insert=DB.sql.prepare(upsert);
  for (const r of rows) insert.run(...rowValues(r.subject,r));
  for (const [n,filter] of [[7,{}],[14,{os:"win"}],[30,{channel:"readme"}],[42,{}],[30,{method:"market",os:"linux"}],[30,{channel:"market"}]]) {
    const expected=report(rows,"2026-12-17",n,filter);
    const sql=await aggregate(DB,"2026-12-17",n,filter);
    const route=r=>r.channel+"/"+r.method;
    const byRoute=(a,b)=>route(a).localeCompare(route(b));
    assert.deepEqual(sql.upgrades.sort(byRoute),expected.upgrades.sort(byRoute));
    assert.equal(sql.upgrades.reduce((sum,r)=>sum+r.installs,0),sql.summary.upgraded);
    for (const key of ["summary","previous","daily","cohorts","hist","week","month"]) {
      assert.deepEqual(sql[key],expected[key],key+" "+n);
    }
    for (const key of ["channels","methods","platforms","versions"]) {
      const sorted = list => [...list].sort((a,b)=>(a.id||a.version).localeCompare(b.id||b.version));
      assert.deepEqual(sorted(sql[key]),sorted(expected[key]),key+" "+n);
    }
  }
});

test("90 day purge and read-only simulation",async t=>{
  const {DB,env,post}=await setup(t);
  for (const k of [-89,-90]) DB.sql.prepare(upsert).run(...rowValues("old"+k,event({day:shift(today(),k)})));
  await purge(env);
  assert.equal(DB.sql.prepare("SELECT COUNT(*) AS n FROM days").get().n,1);
  env.DEMO=true;
  assert.equal((await post(event())).status,403);
});

const plugin=fileURLToPath(new URL("../../plugin",import.meta.url));
const script=join(plugin,"scripts/usage.js");
test("plugin → HTTP → worker → SQLite → private aggregate", {skip:!existsSync(script)},async t=>{
  const {env}=await setup(t);
  const server=await listen(env);
  const home=mkdtempSync(join(tmpdir(),"cczh-e2e-"));
  t.after(()=>{server.close();rmSync(home,{recursive:true,force:true});});
  const url="http://127.0.0.1:"+server.address().port;
  const options={env:{HOME:home,USERPROFILE:home,CLAUDE_CONFIG_DIR:home,SystemRoot:process.env.SystemRoot||""}};
  const run=(...args)=>promisify(execFile)(process.execPath,[script,...args],options);
  await run("installed","bash","web","new");
  await run("enable",url);
  const proc=execFile(process.execPath,[join(plugin,"hooks/user-prompt-submit.js")],options);
  proc.stdin.end(JSON.stringify({prompt:"not for storage",session_id:"local-session"}));
  await new Promise((resolve,reject)=>proc.once("exit",n=>n?reject(new Error("hook failed")):resolve()));
  await run("flush");
  const signin=await fetch(url+"/api/login",credentials(password,url));
  assert.equal(signin.status,204);
  const r=await (await fetch(url+"/api/report?end="+today(),{headers:{cookie:cookie(signin)}})).json();
  assert.deepEqual([r.summary.fresh,r.summary.active,r.summary.sessions,r.channels[0].id],[1,1,1,"web"]);
  await run("disable");
});

test("GitHub cache is independent of usage, preserves complete results and excludes private Traffic",async t=>{
  const {github}=await import("../src/github.mjs");
  const {env,DB}=await setup(t);
  env.GITHUB_ENABLED="1";
  env.GH_TRAFFIC_TOKEN="private-test";
  const denied=async()=>new Response(null,{status:403,headers:{"x-ratelimit-remaining":"0"}});
  const absent=await github(env,denied);
  assert.deepEqual([absent.source,absent.downloads,absent.asOf],["unavailable",null,null]);
  const ok=async url=>{
    if (url.includes("traffic")) return Response.json({count:398700,uniques:221,views:[],clones:[]});
    if (url.includes("releases")) return Response.json([{tag_name:"v2.0.0",published_at:"2026-12-01T00:00:00Z",
      assets:[{name:"install-remote.sh",download_count:52}]}]);
    return Response.json({stargazers_count:10,forks_count:2});
  };
  const first=await github(env,ok);
  assert.deepEqual([first.source,first.downloads,first.views.count],["live",52,398700]);
  const saved=DB.sql.prepare("SELECT payload FROM github_public").get().payload;
  assert.doesNotMatch(saved,/private-test|398700|views|clones/);
  delete env.GH_TRAFFIC_TOKEN;
  const cached=await github(env,()=>assert.fail("unexpected network request"));
  assert.deepEqual([cached.source,cached.downloads,cached.views],["cache",52,null]);
  const fallback=await github(env,url=>url.includes("releases")?denied():ok(url),true);
  assert.deepEqual([fallback.source,fallback.downloads,fallback.asOf,fallback.failure],["stale",52,first.asOf,"rate_limit"]);
  assert.equal(DB.sql.prepare("SELECT payload FROM github_public").get().payload,saved);
  assert.equal(DB.sql.prepare("SELECT count(*) n FROM days").get().n,0);
  env.GITHUB_ENABLED="0";
  assert.deepEqual(await github(env,()=>assert.fail()),{enabled:false});
});

test("GitHub integration is opt-in, isolated, supports paging and unavailable Traffic",async t=>{
  const {github}=await import("../src/github.mjs");
  const {serve}=await import("../src/local.mjs");
  const {env,call}=await setup(t);
  assert.equal((await call("/api/github")).status,401);
  assert.deepEqual(await github({},()=>assert.fail()),{enabled:false});
  const page={draft:false,tag_name:"v2.1.0",published_at:"2026-10-15T00:00:00Z",
    assets:[{name:"install-remote.sh",download_count:7},{name:"uninstall-remote.sh",download_count:14}]};
  const result=await github({GITHUB_ENABLED:"1",GH_TRAFFIC_TOKEN:"test-only"},async (url,options)=>{
    assert.equal(options.redirect,"manual");
    if (url.includes("traffic")) {
      assert.equal(options.headers.Authorization,"Bearer test-only");
      if (url.includes("clones")) return new Response(null,{status:302,headers:{location:"https://example.invalid/private"}});
      return Response.json({count:5,uniques:3,views:[{count:5,uniques:3,timestamp:"2026-12-01T00:00:00Z"}]});
    }
    assert.equal(options.headers.Authorization,undefined);
    if (url.includes("releases")) return Response.json(url.endsWith("page=1")?Array(100).fill(page):[page,{...page,draft:true}]);
    return Response.json({stargazers_count:6,forks_count:1});
  });
  assert.deepEqual([result.downloads,result.views.uniques,result.clones],[707,3,null]);
  assert.doesNotMatch(JSON.stringify(result),/test-only/);
  const report=new Request("http://127.0.0.1/api/report");
  assert.equal((await serve(report,env)).status,401);
  env.DEMO=true;
  assert.equal((await serve(report,env)).status,200);
  assert.equal((await worker.fetch(report,env)).status,401);
  assert.match(await (await serve(new Request("http://127.0.0.1/"),env)).text(),/data-sample/);
});

test("GenUI snapshots are scoped by product, UTC day, version and installation", async t=>{
  const {call,post,get,DB,signIn,env}=await setup(t);
  const {utcDay}=await import("../src/genui.mjs");
  const {genuiKeys}=await import("../src/genui-keys.mjs");
  const id=crypto.randomUUID(),day=utcDay();
  const base={v:1,install_id:id,day,version:"0.19.0",os:"mac",counts:{"card.inline":3,"component.button":2}};
  const send=patch=>{
    const body=JSON.stringify({...base,...patch});
    return call("/v1/genui/days",{method:"POST",body,headers:{"content-type":"application/json","content-length":String(Buffer.byteLength(body))}});
  };
  const url="/api/report?project=genui&days=7&end="+day;
  assert.equal((await call(url)).status,401);
  const headers={cookie:cookie(await signIn())};
  const read=(q="")=>call(url+q,{headers});
  assert.equal((await call("/api/report?project=other",{headers})).status,400);
  assert.equal((await call("/api/github?project=other",{headers})).status,400);
  assert.equal((await read("&channel=web")).status,400);
  assert.equal((await read("&os=wsl")).status,400);
  assert.equal((await (await read()).json()).summary.installs,0);
  for (const bad of [{counts:{message:1}},{counts:{"component.private":1}},{counts:{}},{counts:{"card.tool":-1}},
    {counts:{"card.tool":1.2}},{version:"<script>"},{day:shift(day,-4)},{day:shift(day,1)},{url:"private"},{os:"invalid"}]) {
    assert.equal((await send(bad)).status,422);
  }
  assert.equal((await post(base)).status,422);
  assert.equal((await post(event({install_id:id}))).status,204);
  for(const snapshot of [{},{},{counts:{"card.inline":6,"component.button":4,"card.interacted":2}},{},
    {version:"0.19.1",counts:{"card.tool":1,"action.sent":1}},{day:shift(day,-1)},
    {install_id:crypto.randomUUID(),os:"linux",counts:{"action.failed":1,"fence.trailing":2}}]) {
    assert.equal((await send(snapshot)).status,204);
  }
  const report=await (await read()).json();
  assert.equal(report.project,"genui");
  assert.equal(report.meta.timezone,"UTC");
  assert.equal(report.summary.installs,2);
  assert.deepEqual(report.daily.at(-1),{day,installs:2,viewers:0,engaged:0,cards:7,interacted:2,sent:1,failed:1,fallback:2});
  assert.deepEqual(report.frequency,[{days:1,installs:1},{days:2,installs:1}]);
  assert.equal(report.counts.find(r=>r.metric==="component.button").count,6);
  assert.equal((await (await read("&os=mac")).json()).summary.installs,1);
  assert.equal(JSON.stringify(report).includes(id),false);
  assert.equal(DB.sql.prepare("SELECT subject FROM genui_days WHERE os='mac'").get().subject===DB.sql.prepare("SELECT subject FROM days").get().subject,false);
  const cczh=await (await get("&project=cczh")).json();
  assert.equal(cczh.project,"cczh");
  assert.equal(cczh.summary.received,1);
  assert.equal((await send({counts:Object.fromEntries([...genuiKeys].map(k=>[k,1]))})).status,204);
  DB.sql.prepare("UPDATE genui_days SET day=? WHERE day=?").run(shift(day,-90),shift(day,-1));
  await purge(env);
  assert.equal(DB.sql.prepare("SELECT count(*) n FROM genui_days WHERE day<?").get(day).n,0);
});

test("GenUI visibility, control use and exact returns respect filters and complete UTC dates",async t=>{
  const {DB}=await setup(t);
  const {utcDay,genuiReport}=await import("../src/genui.mjs");
  const day=utcDay();
  const row=DB.sql.prepare("INSERT INTO genui_days VALUES(?,?,?,?,?,?)");
  const add=(id,offset,counts={"card.viewed":1},os="mac",version="0.20.0")=>
    row.run(shift(day,offset),id,version,os,Object.values(counts).reduce((a,b)=>a+b),JSON.stringify(counts));
  add("old",-15);add("old",-10);add("old",-9);
  add("replay",-11,{"card.inline":2,"card.interacted":1},"mac","0.19.0");
  add("start",-9,{"client.start":1});
  add("return",-9,{"card.viewed":2,"card.interacted":1});
  add("return",-9,{"card.viewed":1,"card.interacted":1},"mac","0.20.1");
  add("return",-8);add("return",-2);
  add("gap",-8);add("gap",-5);
  add("recent",-1);add("recent",0);
  add("linux",-4,{"card.viewed":1},"linux");
  const read=async (end=day,os="mac")=>JSON.parse(JSON.stringify(await genuiReport(DB,end,14,os)));
  const mac=await read();
  assert.deepEqual(mac.summary,{installs:6,viewers:4,engaged:1});
  assert.deepEqual(mac.retention,{base1:2,kept1:1,base7:2,kept7:1});
  assert.equal(mac.daily.at(-10).viewers,2);
  assert.equal(mac.daily.at(-10).engaged,1);
  assert.deepEqual((await read(day,null)).retention,{base1:3,kept1:1,base7:2,kept7:1});
  assert.deepEqual((await read(shift(day,-2))).retention,{base1:3,kept1:1,base7:2,kept7:1});
  assert.deepEqual((await read(day,"win")).retention,{base1:0,kept1:0,base7:0,kept7:0});
});

test("GenUI and Claude Code GitHub snapshots have independent caches",async t=>{
  const {github}=await import("../src/github.mjs");
  const {DB}=await setup(t);
  const env={DB,GITHUB_ENABLED:"1"};
  const gen=await github(env,async (url,options)=>{
    if (url.startsWith("https://api.npmjs.org/")) {
      assert.equal(options.headers,undefined);
      assert.equal(options.redirect,"manual");
      return Response.json({package:"@changfenhuang/dsh-genui",start:"2026-12-01",end:"2026-12-02",
        downloads:[{day:"2026-12-01",downloads:0},{day:"2026-12-02",downloads:17}]});
    }
    assert.equal(url,"https://api.github.com/repos/omdsh-dev/dsh-genui");
    return Response.json({stargazers_count:8,forks_count:3});
  },false,"genui");
  assert.equal(gen.stars,8);
  assert.equal(gen.downloads,null);
  assert.equal(gen.npm.total,17);
  assert.equal(gen.npm.days[0].count,0);
  const claude=await github(env,async url=>{
    assert.ok(url.startsWith("https://api.github.com/repos/taekchef/claude-code-zh-cn"));
    return Response.json(url.includes("releases")?[]:{stargazers_count:3,forks_count:1});
  });
  assert.equal(claude.stars,3);
  assert.equal((await github(env,()=>assert.fail(),false,"genui")).stars,8);
  assert.equal(DB.sql.prepare("SELECT count(*) n FROM github_public").get().n,3);
  const unavailable=await github(env,async ()=>new Response(null,{status:503}),true,"genui");
  assert.equal(unavailable.npm.source,"stale");
  assert.equal(unavailable.npm.total,17);
});

test("diagnosis and known first delay require corresponding daily signals",async t=>{
  const {DB,post}=await setup(t);
  for (const bad of [{fallback_reason:"exit_error"},{fallback:1,fallback_reason:"private text"},
    {ready:1,fallback:1,recovered:1},{first_delay:"same_day"},{active:1,sessions:1,first_active:1,first_delay:"14:30"}]) {
    assert.equal((await post(event(bad))).status,422);
  }
  const r=event({ready:1,active:1,sessions:1,first_active:1,first_delay:"same_day",fallback:1,fallback_reason:"exit_error"});
  for (const body of [r,{...r,rev:2,recovered:1},r,event({fallback:1})]) assert.equal((await post(body)).status,204);
  const {quality:q}=await aggregate(DB,today(),7,{});
  assert.deepEqual([q.usable,q.affected,q.diagnosed,q.recovered,q.exit_error,q.same_day,q.timed],[1,2,1,1,1,1,1]);
  assert.equal((await aggregate(DB,today(),7,{os:"linux"})).quality.usable,0);
});

test("GenUI methods use distinct installations and keep entry, upgrade and outcomes separate",async t=>{
  const {ingestGenui,genuiReport,utcDay}=await import("../src/genui.mjs");
  const {DB,env}=await setup(t);
  const id=crypto.randomUUID(),day=utcDay();
  const add=(install_id,counts,offset=0)=>ingestGenui(env,{install_id,counts,day:shift(day,offset),os:"mac",version:"0.21.0",v:1});
  assert.equal(await add(id,{"distribution.registry":1,"entry.script":1,"effect.visible":3,"effect.actionable":2,
    "effect.used":1,"effect.result":1,"outcome.quiz":1}),undefined);
  await add(id,{"distribution.registry":1,"version.upgrade":1},-1);
  await add(crypto.randomUUID(),{"distribution.local":1,"distribution.github":1});
  await add(crypto.randomUUID(),{"card.viewed":1});
  assert.equal(await add(id,{"distribution.arbitrary":1}),"bad_count");
  const {distribution:d,summary}=await genuiReport(DB,day,7);
  assert.deepEqual([summary.installs,d.recorded,d.registry,d.github,d.multiple,d.script,d.upgraded,d.result],[3,2,1,0,1,1,1,1]);
});
