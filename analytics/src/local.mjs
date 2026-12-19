import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import worker, {purge} from "./worker.mjs";
import {rowValues, shift, today, upsert} from "./events.mjs";
import {simulate} from "./sample.mjs";

export function database(file = ":memory:") {
  // Match D1 so a report that exceeds its UNION budget also fails locally.
  const sql = new DatabaseSync(file, {limits: {compoundSelect: 5}});
  sql.exec(readFileSync(new URL("../migrations/0001_events.sql", import.meta.url), "utf8"));
  sql.exec(readFileSync(new URL("../migrations/0002_github.sql", import.meta.url), "utf8"));
  if (!sql.prepare("PRAGMA table_info(days)").all().some(c=>c.name==="upgrade")) {
    sql.exec(readFileSync(new URL("../migrations/0003_upgrades.sql", import.meta.url), "utf8"));
  }
  return {
    sql,
    batch(items) {
      sql.exec("BEGIN");
      try { const result=items.map(item=>item.all()); sql.exec("COMMIT"); return result; }
      catch(e) { sql.exec("ROLLBACK"); throw e; }
    },
    prepare(query) {
      const stmt = sql.prepare(query);
      const bound = (params = []) => ({
        bind: (...args) => bound(args),
        run: () => stmt.run(...params),
        all: () => ({results: stmt.all(...params)}),
        first: () => stmt.get(...params),
      });
      return bound();
    },
  };
}

export const assets = {
  fetch(req) {
    const path = new URL(req.url).pathname;
    const name = path === "/" ? "/index.html" : path;
    const type = {"/index.html":"text/html", "/style.css":"text/css", "/app.js":"text/javascript"}[name];
    if (!type) return new Response(null, {status:404});
    return new Response(readFileSync(new URL("../public" + name, import.meta.url)),
      { headers: {"content-type":type + "; charset=utf-8"} });
  },
};

// Local demo is a separate, read-only adapter. Production routes always require authentication.
export async function serve(request, env) {
  if (env.DEMO !== true) return worker.fetch(request, env);
  const url = new URL(request.url);
  if (request.method === "GET" && ["/", "/index.html"].includes(url.pathname)) {
    const shell = await worker.fetch(request, env);
    return new Response((await shell.text()).replace("<body>", '<body data-sample="true">'), {headers:shell.headers});
  }
  if (request.method === "GET" && ["/api/report", "/api/github"].includes(url.pathname)) {
    return worker.fetch(new Request(request.url, {headers:{authorization:"Bearer " + env.ADMIN_TOKEN}}), env);
  }
  return worker.fetch(request, env);
}

export async function listen(env, port = 0) {
  const server = createServer(async (req, res) => {
    const host = "127.0.0.1:" + server.address().port;
    if (req.headers.host !== host || !req.url.startsWith("/") || req.url.startsWith("//")) {
      res.writeHead(403).end();
      return;
    }
    try {
      const options = {method: req.method, headers: req.headers};
      if (req.method === "POST") Object.assign(options, {body:req, duplex:"half"});
      const response = await serve(new Request("http://" + host + req.url, options), env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(400).end(); }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const demo = process.argv.includes("--demo");
  if (!demo && (!process.env.ID_SECRET || process.env.ID_SECRET.length < 32)) {
    throw new Error("请先设置至少 32 字符的 ID_SECRET。试用请加 --demo");
  }
  const directory = fileURLToPath(new URL("../.local/", import.meta.url));
  if (!demo) mkdirSync(directory, {recursive:true,mode:0o700});
  const DB = database(demo ? ":memory:" : directory + "/events.sqlite");
  const env = {DB, ASSETS:assets, GITHUB_ENABLED:process.env.GITHUB_ENABLED, GH_TRAFFIC_TOKEN:process.env.GH_TRAFFIC_TOKEN, DEMO:demo, ADMIN_TOKEN: process.env.ADMIN_TOKEN || randomBytes(24).toString("hex"),
    ID_SECRET: demo ? randomBytes(24).toString("hex") : process.env.ID_SECRET};
  if (env.ADMIN_TOKEN.length < 32 || env.ID_SECRET === env.ADMIN_TOKEN) throw new Error("请检查管理口令与密钥");
  if (demo) {
    const insert = DB.sql.prepare(upsert);
    for (const r of simulate(shift(today(), -1))) insert.run(...rowValues(r.subject, r));
  }
  await purge(env);
  setInterval(() => purge(env), 86400000).unref();
  const server = await listen(env, Number(process.env.PORT || 8787));
  console.log((demo ? "演示 · 只读" : "本机") + " http://127.0.0.1:" + server.address().port);
  if (!demo && !process.env.ADMIN_TOKEN) console.log("本次管理口令（请勿分享） " + env.ADMIN_TOKEN);
}
