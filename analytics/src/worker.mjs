import {login, logout, session} from "./admin.mjs";
import {github} from "./github.mjs";
import {validate, today, shift, validDate, sources, methods, systems,
  pseudonym, upsert, rowValues} from "./events.mjs";
import {aggregate} from "./aggregate.mjs";

const headers = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'",
};
const reply = (status, body) => Response.json(body, { status, headers });
const fail = (status, error) => reply(status, { error });
const MAX_BYTES = 1024;
const strong = s => typeof s === "string" && s.length >= 32;
const pages = new Set(["/", "/index.html", "/app.js", "/style.css"]);

async function readBody(request) {
  if (!request.headers.get("content-type")?.match(/^application\/json(?:;|$)/i)) return fail(415, "json_only");
  if (request.headers.has("content-encoding")) return fail(415, "encoding");
  const length = Number(request.headers.get("content-length"));
  if (!length || length > MAX_BYTES || length < 0 || !request.body) return fail(413, "size");
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_BYTES);
  let count = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (count + value.length > MAX_BYTES) {
      await reader.cancel();
      return fail(413, "size");
    }
    buffer.set(value, count);
    count += value.length;
  }
  try { return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0, count))); }
  catch { return fail(400, "bad_json"); }
}

async function ingest(event, env) {
  const problem = validate(event);
  if (problem) return fail(422, problem);
  const key = await pseudonym(env.ID_SECRET, event.install_id);
  try {
    await env.DB.prepare(upsert).bind(...rowValues(key, event)).run();
  } catch (e) {
    if (/UNIQUE constraint failed|inconsistent_dimensions/.test(String(e))) return fail(409, "inconsistent_installation");
    throw e;
  }
  return new Response(null, { status: 204, headers });
}

async function queryReport(params, env) {
  const now = today();
  const end = params.get("end") ?? shift(now, -1);
  const n = Number(params.get("days") ?? "30");
  if (!validDate(end) || end > now || ![7,14,30,42].includes(n) || shift(end, 1 - 2*n) < shift(now, -89)) {
    return fail(400, "invalid_range");
  }
  const filter = {};
  for (const [k, labels] of [["channel", sources], ["os", systems], ["method", methods]]) {
    const value = params.get(k);
    if (!value || value === "all") continue;
    if (!Object.hasOwn(labels, value)) return fail(400, "invalid_filter");
    filter[k] = value;
  }
  const {range, ...result} = await aggregate(env.DB, end, n, filter);
  return reply(200, { ...result, meta: {
    ...range, filter, today: now, demo: !!env.DEMO, generated: new Date().toISOString(),
    timezone: "Asia/Shanghai", retainedDays: 90, provisionalFrom: shift(now, -3),
  }});
}

export async function purge(env) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM days WHERE day < ?").bind(shift(today(), -89)),
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires <= ?").bind(Math.floor(Date.now()/1000)),
  ]);
}

export async function dashboard(url, env) {
  if (url.pathname === "/api/github") return reply(200, await github(env, fetch, url.searchParams.get("refresh") === "1"));
  return queryReport(url.searchParams, env);
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "GET" && pages.has(path)) {
    const asset = await env.ASSETS.fetch(request);
    const copy = new Response(asset.body, asset);
    for (const [k, value] of Object.entries(headers)) copy.headers.set(k, value);
    return copy;
  }
  const auth = path === "/api/login" || path === "/api/logout";
  if (!auth && path !== "/v1/days" && path !== "/api/report" && path !== "/api/github") return fail(404, "not_found");
  if (request.method !== (auth || path === "/v1/days" ? "POST" : "GET")) return fail(405, "method");
  if (env.DEMO && request.method === "POST") return fail(403, "read_only");
  if (auth && request.headers.get("origin") !== url.origin) return fail(403, "wrong_origin");
  if (!env.DB || !strong(env.ID_SECRET) || !strong(env.ADMIN_TOKEN) || env.ID_SECRET === env.ADMIN_TOKEN) {
    return fail(503, "not_configured");
  }
  if (env.LIMITER) {
    const ip = request.headers.get("cf-connecting-ip") || "local";
    const {success} = await env.LIMITER.limit({ key: path + "|" + ip });
    if (!success) return fail(429, "rate_limit");
  }
  if (path === "/api/logout") {
    const cookie = await logout(env,url,request);
    return new Response(null, {status:204, headers:{...headers,"set-cookie":cookie}});
  }
  if (request.method === "POST") {
    const body = await readBody(request);
    if (body instanceof Response) return body;
    if (path === "/v1/days") return ingest(body,env);
    if (typeof body?.password !== "string" || !body.password) return fail(400, "missing_password");
    const result = await login(env,url,body.password);
    if (result.status === 204) return new Response(null, {status:204, headers:{...headers,"set-cookie":result.cookie}});
    if (result.status === 503) return fail(503, "not_configured");
    if (result.status === 429) return Response.json({error:"rate_limit"}, {status:429, headers:{...headers,"retry-after":String(result.retry)}});
    return fail(401, "access_denied");
  }
  const current = await session(env,url,request);
  if (!current) return fail(401, "access_denied");
  const response = await dashboard(url,env);
  if (current.cookie) response.headers.set("set-cookie",current.cookie);
  return response;
}

export default {
  async fetch(request, env) {
    try { return await route(request, env); }
    catch { return fail(503, "service_unavailable"); }
  },
  async scheduled(_event, env) { await purge(env); },
};
