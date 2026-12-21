// Server-side only. Never send plugin telemetry, operator credentials, or user input to GitHub.
import {validDate, shift} from "./events.mjs";
const claudeRepo = "taekchef/claude-code-zh-cn";
const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null;

const maxAge = 15 * 60 * 1000;

export async function savePublic(db, {asOf, stars, forks, releases, downloads}, repo = claudeRepo) {
  // Only these public fields can be persisted, even when Traffic is connected.
  const data = JSON.stringify({asOf, stars, forks, releases, downloads});
  await db.prepare("INSERT INTO github_public(repo,as_of,payload) VALUES (?,?,?) "+
    "ON CONFLICT(repo) DO UPDATE SET as_of=excluded.as_of,payload=excluded.payload "+
    "WHERE excluded.as_of>github_public.as_of").bind(repo,asOf,data).run();
}

async function publicData(db, read, force, repo) {
  let cached;
  if (db) {
    try {
      const row = await db.prepare("SELECT payload FROM github_public WHERE repo=?").bind(repo).first();
      if (row) cached = JSON.parse(row.payload);
    } catch { /* A missing cache should not block a live read. */ }
  }
  if (!force && cached && Date.now()-Date.parse(cached.asOf)<maxAge) {
    return {...cached, source:"cache"};
  }
  let result;
  try {
    result = await loadPublic(read, repo);
  } catch (err) {
    const unavailable = {asOf:null, stars:null, forks:null, downloads:null, releases:[]};
    return {...(cached || unavailable), source:cached?"stale":"unavailable",
      failure:err.rateLimited?"rate_limit":err.status?"http_"+err.status:"upstream"};
  }
  if (db) {
    try { await savePublic(db, result, repo); }
    catch { /* A successful live read is still useful without caching. */ }
  }
  return {...result, source:"live"};
}

export async function github(env, request = fetch, force = false, project = "cczh") {
  const repo = project==="genui" ? "omdsh-dev/dsh-genui" : claudeRepo;
  const base = "https://api.github.com/repos/" + repo;
  if (env.DEMO || env.GITHUB_ENABLED !== "1") return {enabled:false};
  async function read(path, token) {
    const headers = {"User-Agent":"cczh-usage","Accept":"application/vnd.github+json"};
    if (token) headers.Authorization = "Bearer " + token;
    // Workerd at the configured compatibility date supports manual redirects.
    // Treat every 3xx as an error below, without forwarding the Traffic token.
    const res = await request(base + path, {headers,redirect:"manual",signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw Object.assign(new Error("GitHub unavailable"), {
      status:res.status, rateLimited:res.status===429 || res.headers.get("x-ratelimit-remaining")==="0"
    });
    return res.json();
  }
  async function traffic(metric) {
    if (!env.GH_TRAFFIC_TOKEN) return null;
    try {
      const result = await read("/traffic/"+metric+"?per=day",env.GH_TRAFFIC_TOKEN);
      return {count:number(result.count),uniques:number(result.uniques),days:result[metric].map(r=>({
        day:new Date(r.timestamp).toISOString().slice(0,10),count:number(r.count),uniques:number(r.uniques)
      }))};
    } catch { return null; }
  }
  const [data,views,clones,npm]=await Promise.all([publicData(env.DB,read,force,repo),traffic("views"),traffic("clones"),
    project==="genui" ? npmDownloads(env.DB,request,force) : null]);
  return {enabled:true,repo,...data,views,clones,...(project==="genui"?{npm}:{})};
}

async function loadPublic(read,repo) {
  const info=await read("");
  if (number(info.stargazers_count)==null || number(info.forks_count)==null) throw new Error("Invalid repository");
  if (repo!==claudeRepo) return {asOf:new Date().toISOString(),stars:number(info.stargazers_count),
    forks:number(info.forks_count),releases:[],downloads:null};
  const releases=[];
  for (let page=1;page<=10;page++) {
    const rows=await read("/releases?per_page=100&page="+page);
    for(const r of rows) {
      if (r.draft) continue;
      const asset=r.assets.find(a=>a.name==="install-remote.sh");
      if (!asset || number(asset.download_count)==null) continue;
      releases.push({version:/^v?\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9.-]+)?$/.test(r.tag_name)?r.tag_name:"其他版本",
        published:new Date(r.published_at).toISOString().slice(0,10),downloads:asset.download_count});
    }
    if (rows.length<100) break;
    if (page===10) throw new Error("GitHub result too large");
  }
  return {asOf:new Date().toISOString(),stars:number(info.stargazers_count),
    forks:number(info.forks_count),releases,downloads:releases.reduce((n,r)=>n+r.downloads,0)};
}

// Independent of GitHub availability and credentials, even on redirects.
async function npmDownloads(db,request,force) {
  const name="@changfenhuang/dsh-genui", key="npm:"+name;
  let cached;
  try {
    const row=await db?.prepare("SELECT payload FROM github_public WHERE repo=?").bind(key).first();
    if (row) cached=JSON.parse(row.payload);
  } catch { /* Try a fresh read. */ }
  if (!force && cached && Date.now()-Date.parse(cached.asOf)<maxAge) return {...cached,source:"cache"};
  try {
    const response=await request("https://api.npmjs.org/downloads/range/last-month/@changfenhuang%2Fdsh-genui",
      {redirect:"manual",signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw Error("npm unavailable");
    const {start,end,downloads,package:pkg}=await response.json();
    if (pkg!==name || !validDate(start) || !validDate(end) || !Array.isArray(downloads) || !downloads.length ||
        downloads.length>31 || shift(start,downloads.length-1)!==end) throw Error("bad npm interval");
    const days=downloads.map(({day,downloads:count},i)=>{
      if (day!==shift(start,i) || number(count)===null) throw Error("bad npm count");
      return {day,count};
    });
    const result={asOf:new Date().toISOString(),start,end,days,total:days.reduce((s,d)=>s+d.count,0)};
    try {
      await db?.prepare("INSERT INTO github_public(repo,as_of,payload) VALUES (?,?,?) ON CONFLICT(repo) DO UPDATE SET "+
        "as_of=excluded.as_of,payload=excluded.payload WHERE excluded.as_of>github_public.as_of")
        .bind(key,result.asOf,JSON.stringify(result)).run();
    } catch { /* Live data is still valid. */ }
    return {...result,source:"live"};
  } catch { return cached ? {...cached,source:"stale"} : null; }
}
