import {shift, validDate, validId, pseudonym} from "./events.mjs";
import {genuiKeys} from "./genui-keys.mjs";

export const utcDay = () => new Date().toISOString().slice(0,10);
const platforms = new Set(["mac","win","linux","other"]);
const fields = new Set(["v","install_id","day","os","version","counts"]);

export async function ingestGenui(env, r) {
  if (!r || r.v !== 1 || !validId(r.install_id) || Object.keys(r).some(k=>!fields.has(k))) return "bad_envelope";
  const now = utcDay();
  if (!validDate(r.day) || r.day>now || r.day<shift(now,-3)) return "bad_day";
  if (!platforms.has(r.os) || typeof r.version!=="string" || !/^\d{1,3}\.\d{1,3}\.\d{1,3}(-[\w.-]{1,32})?$/.test(r.version)) return "bad_dimension";
  if (!r.counts || typeof r.counts!=="object" || Array.isArray(r.counts)) return "bad_count";
  let total = 0;
  for (const [key,n] of Object.entries(r.counts)) {
    if (!genuiKeys.has(key) || !Number.isSafeInteger(n) || n<=0 || n>2147483647) return "bad_count";
    total += n;
  }
  if (!total) return "empty_day";
  const subject = await pseudonym(env.ID_SECRET, "genui|"+r.install_id);
  // All counters are cumulative within the same day, installation and version.
  // The sum strictly increases on every real update. A retry can arrive out of order.
  await env.DB.prepare(`INSERT INTO genui_days(day,subject,version,os,total,counts) VALUES(?,?,?,?,?,?)
    ON CONFLICT(day,subject,version) DO UPDATE SET total=excluded.total,counts=excluded.counts
    WHERE excluded.total>genui_days.total AND excluded.os=genui_days.os`)
    .bind(r.day,subject,r.version,r.os,total,JSON.stringify(r.counts)).run();
}

export async function genuiReport(db,end,n,os) {
  if (os && !platforms.has(os)) return null;
  const start=shift(end,1-n);
  const where="day BETWEEN ? AND ?" + (os?" AND os=?":"");
  const params=[start,end,...(os?[os]:[])];
  const sum = keys=>keys.map(k=>`coalesce(json_extract(counts,'$."${k}"'),0)`).join("+");
  const visible = sum(["card.viewed"])+">0";
  // Old releases included blank clicks in interactions and had no visibility metric.
  const engagement = "count(DISTINCT CASE WHEN "+visible+" THEN subject END) viewers, "+
    "count(DISTINCT CASE WHEN "+visible+" AND "+sum(["card.interacted"])+">0 THEN subject END) engaged";
  const metrics = `sum(${sum(["card.inline","card.tool","card.sidechat"])}) cards,
    sum(${sum(["card.interacted"])}) interacted, sum(${sum(["action.sent"])}) sent,
    sum(${sum(["action.failed","action.unavailable"])}) failed,
    sum(${sum(["fence.invalid_json","fence.invalid_spec","fence.trailing"])}) fallback`;
  const query=(select,group="")=>db.prepare(`SELECT ${select} FROM genui_days WHERE ${where} ${group}`).bind(...params);
  // Only count exact return dates that have ended. Look back before the filter
  // start so a repeat visit is not promoted to a first observation.
  const lastComplete=end<utcDay()?end:shift(utcDay(),-1);
  const retention=db.prepare(`WITH active AS (
      SELECT DISTINCT subject,day FROM genui_days
      WHERE day<=? AND ${visible}${os?" AND os=?":""}
    ), cohort AS (
      SELECT subject,min(day) first_day FROM active GROUP BY subject HAVING min(day)>=?
    ), visits AS (
      SELECT cohort.subject,first_day,
        max(day=date(first_day,'+1 day')) d1,max(day=date(first_day,'+7 days')) d7
      FROM cohort JOIN active USING(subject) GROUP BY cohort.subject,first_day
    )
    SELECT count(CASE WHEN date(first_day,'+1 day')<=? THEN 1 END) base1,
      count(CASE WHEN d1 THEN 1 END) kept1,
      count(CASE WHEN date(first_day,'+7 days')<=? THEN 1 END) base7,
      count(CASE WHEN d7 THEN 1 END) kept7 FROM visits`)
    .bind(lastComplete,...(os?[os]:[]),start,lastComplete,lastComplete);
  // An installation can update or switch distribution within the period.
  // Do not double-count it or resolve conflicting methods by guessing.
  const methods=["registry","github","git","archive","local","unknown"];
  const flags=[...methods.map(k=>["distribution."+k,k]),["entry.script","script"],["version.upgrade","upgraded"],
    ["effect.visible","seen"],["effect.actionable","offered"],["effect.used","used"],["effect.result","result"]];
  const kinds=methods.join("+");
  const sources=db.prepare(`WITH installs AS (
    SELECT subject,${flags.map(([k,a])=>"max("+sum([k])+">0) AS "+a).join(",")}
    FROM genui_days WHERE ${where} GROUP BY subject
  ) SELECT count(CASE WHEN ${kinds}>0 THEN 1 END) recorded,
    count(CASE WHEN ${kinds}>1 THEN 1 END) multiple,
    ${flags.map(([_,a])=>"count(CASE WHEN "+a+(methods.includes(a)?" AND "+kinds+"=1":"")+" THEN 1 END) AS "+a).join(",")}
    FROM installs`).bind(...params);
  const [range,summary,days,versions,systems,counts,returns,cohorts,distribution]=await db.batch([
    db.prepare("SELECT min(day) earliest,max(day) latest FROM genui_days"+(os?" WHERE os=?":"")).bind(...(os?[os]:[])),
    query("count(DISTINCT subject) installs,"+engagement),
    query("day,count(DISTINCT subject) installs,"+engagement+","+metrics,"GROUP BY day ORDER BY day"),
    query("version,count(DISTINCT subject) installs,"+metrics,"GROUP BY version ORDER BY installs DESC"),
    query("os,count(DISTINCT subject) installs","GROUP BY os ORDER BY installs DESC"),
    db.prepare(`SELECT j.key metric,sum(j.value) count FROM genui_days,json_each(counts) j
      WHERE ${where} GROUP BY j.key ORDER BY count DESC,j.key`).bind(...params),
    db.prepare(`SELECT days,count(*) installs FROM (
      SELECT count(DISTINCT day) days FROM genui_days WHERE ${where} GROUP BY subject
    ) GROUP BY days ORDER BY days`).bind(...params),
    retention,sources,
  ]);
  const byDay=new Map(days.results.map(r=>[r.day,r]));
  const daily=Array.from({length:n},(_,i)=>{
    const day=shift(start,i);
    return byDay.get(day) || {day,installs:0,viewers:0,engaged:0,cards:0,interacted:0,sent:0,failed:0,fallback:0};
  });
  return {project:"genui",start,end,n,daily,distribution:distribution.results[0],summary:summary.results[0],range:range.results[0],
    versions:versions.results,systems:systems.results,counts:counts.results,frequency:returns.results,retention:cohorts.results[0]};
}
