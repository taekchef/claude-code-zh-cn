// Server-side only. Never send plugin telemetry, operator credentials, or user input to GitHub.
const repo = "taekchef/claude-code-zh-cn";
const base = "https://api.github.com/repos/" + repo;
const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null;

export async function github(env, request = fetch) {
  if (env.DEMO || env.GITHUB_ENABLED !== "1") return {enabled:false};
  async function read(path, token) {
    const headers = {"User-Agent":"cczh-usage","Accept":"application/vnd.github+json"};
    if (token) headers.Authorization = "Bearer " + token;
    const res = await request(base + path, {headers,redirect:"error",signal:AbortSignal.timeout(8000)});
    if (!res.ok) throw new Error("GitHub unavailable");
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
  const [info,views,clones]=await Promise.all([read(""),traffic("views"),traffic("clones")]);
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
  return {enabled:true,repo,asOf:new Date().toISOString(),stars:number(info.stargazers_count),
    forks:number(info.forks_count),views,clones,releases,downloads:releases.reduce((n,r)=>n+r.downloads,0)};
}
