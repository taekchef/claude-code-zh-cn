import {shift, sources, methods, systems} from "./events.mjs";

const ages = [1,3,7,14,30];
const ratio = (n,d) => d ? n/d : null;
const dayOffset = (date,n) => new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const names = {channel:sources, os:systems, method:methods};

// Dates below are computed from a validated ISO date and an allowed period.
// All request-provided filter values are bound. Only aggregate rows leave D1.
export async function aggregate(db, end, n, filter) {
  const start = shift(end,1-n), before = shift(start,-n), prev = shift(start,-1);
  const quote = day => "'" + day + "'";
  const lo = quote(start), hi = quote(end);
  const conditions = ["day BETWEEN ? AND ?"];
  const params = [shift(end,1-Math.max(30,2*n)),end];
  for (const key of Object.keys(names)) {
    if (filter[key]) {
      conditions.push(key+" = ?");
      params.push(filter[key]);
    }
  }
  const where = conditions.join(" AND ");
  const bind = sql => db.prepare(sql).bind(...params);
  const now = "day >= "+lo;
  const old = "day BETWEEN "+quote(before)+" AND "+quote(prev);
  const stats = (condition, prefix) => [
    "MAX("+condition+") AS "+prefix+"received",
    "MAX(ready AND "+condition+") AS "+prefix+"ready",
    "MAX(fresh AND "+condition+") AS "+prefix+"fresh",
    "MAX(upgrade IS NOT NULL AND "+condition+") AS "+prefix+"upgraded",
    "MAX(first_active AND "+condition+") AS "+prefix+"first_seen",
    "SUM(active AND "+condition+") AS "+prefix+"used",
    "SUM(CASE WHEN "+condition+" THEN sessions ELSE 0 END) AS "+prefix+"sessions",
    "SUM((ready OR fallback) AND "+condition+") AS "+prefix+"starts",
    "SUM(fallback AND "+condition+") AS "+prefix+"fail",
    "SUM(sid_gap AND "+condition+") AS "+prefix+"gap"
  ].join(",\n");
  const totals = prefix => [
    ...["received","ready","fresh","upgraded","sessions","starts","fail","gap"].map(k=>"SUM("+prefix+k+") AS "+k),
    "SUM("+prefix+"first_seen) AS first",
    "SUM("+prefix+"used > 0) AS active",
    "SUM("+prefix+"used >= 2) AS repeat",
    "SUM("+prefix+"used >= 7) AS heavy",
    "SUM("+prefix+"used) AS days"
  ].join(",\n");
  const mature = a => "act BETWEEN "+lo+" AND "+quote(shift(end,-a));
  const within = "inst BETWEEN "+lo+" AND "+quote(shift(end,-6));
  const activated = "("+within+" AND act BETWEEN inst AND date(inst, '+6 days'))";
  const retention = [
    "SUM("+within+") AS eligible", "SUM("+activated+") AS activated",
    "SUM("+activated+" AND "+mature(7)+") AS stableBase",
    "SUM("+activated+" AND "+mature(7)+" AND back7) AS stable",
    ...ages.flatMap(a=>["SUM("+mature(a)+") AS base"+a,"SUM("+mature(a)+" AND back"+a+") AS kept"+a])
  ].join(",\n");
  const buckets = [1,2,4,7,14,21,30].filter(v=>v<=n);
  const bucket = "CASE "+buckets.slice().reverse().map(v=>"WHEN used >= "+v+" THEN "+v).join(" ")+" END";
  const group = (kind, key, condition, prior=false) =>
    "SELECT '"+kind+"' AS kind, "+key+" AS label, "+totals(prior?"was_":"")+", "+retention+
    ", SUM(weekly) AS week, SUM(monthly) AS month FROM people "+condition;
  // D1 allows five terms per compound SELECT. Keep the dimension
  // breakdowns in a separate compound while sharing the same materialized installation rows.
  const dimensions = Object.keys(names).map(k=>group(k,k,"WHERE received GROUP BY "+k));
  dimensions.push(group("upgrade","route","WHERE upgraded GROUP BY route"));
  const summary = bind(`
    WITH events AS (
      SELECT *, MAX(CASE WHEN first_active THEN day END) OVER by_install AS act,
        MAX(CASE WHEN fresh THEN day END) OVER by_install AS inst
      FROM days WHERE ${where} WINDOW by_install AS (PARTITION BY subject)
    ), people AS MATERIALIZED (
      SELECT channel, method, os, act, inst,
        substr(MAX(CASE WHEN day >= '${start}' THEN day || upgrade_channel || '/' || upgrade END), 11) AS route,
        MAX(active AND day >= '${shift(end,-6)}') AS weekly,
        MAX(active AND day >= '${shift(end,-29)}') AS monthly,
        ${stats(now,"")}, ${stats(old,"was_")},
        ${ages.map(a=>"MAX(active AND day = date(act,'+"+a+" days')) AS back"+a).join(",")}
      FROM events GROUP BY subject
    ), dimensions AS MATERIALIZED (
      ${dimensions.join("\nUNION ALL\n")}
    )
    ${[
      group("current","NULL",""), group("previous","NULL","",true),
      "SELECT * FROM dimensions",
      group("cohort","date(act, '-6 days', 'weekday 1')","WHERE first_seen GROUP BY label"),
      group("frequency",bucket,"WHERE used > 0 GROUP BY label")
    ].join("\nUNION ALL\n")}`);
  const dailyQuery = bind(`SELECT day,SUM(active) AS active,SUM(fresh) AS fresh,SUM(first_active) AS first,
    SUM(sessions) AS sessions,SUM(ready) AS ready,SUM(fallback) AS fail,
    SUM(ready OR fallback) AS starts,COUNT(*) AS reports FROM days WHERE ${where} GROUP BY day`);
  const versionQuery = bind(`SELECT version,SUM(active) AS days, SUM(ready OR fallback) AS starts,
    SUM(fallback) AS fail,COUNT(*) AS samples FROM days WHERE ${where} AND day >= ${lo}
    GROUP BY version ORDER BY samples DESC,version`);
  const bounds = db.prepare("SELECT (SELECT MIN(day) FROM days) AS earliest, (SELECT MAX(day) FROM days) AS latest");
  const quality = bind(`SELECT
    count(DISTINCT CASE WHEN ready AND active THEN subject END) usable,
    count(DISTINCT CASE WHEN fallback THEN subject END) affected,
    count(fallback_reason) diagnosed, count(recovered) recovered, count(first_delay) timed,
    ${["missing_runtime","launch_error","exit_error","invalid_output","unknown"].map(k=>"count(CASE WHEN fallback_reason='"+k+"' THEN 1 END) AS "+k).join(",")},
    ${["same_day","next_day","within_week","later"].map(k=>"count(CASE WHEN first_delay='"+k+"' THEN 1 END) AS "+k).join(",")}
    FROM days WHERE ${where} AND day >= ${lo}`);
  const [all,dailyRows,versionRows,span,health] = (await db.batch([summary,dailyQuery,versionQuery,bounds,quality])).map(r=>r.results);
  const get = kind => all.filter(row=>row.kind===kind);
  function metrics({kind,label,week,month,...row}) {
    for (const key of Object.keys(row)) row[key] ??= 0;
    const s = { ...row, repeatRate:ratio(row.repeat,row.active),frequency:ratio(row.days,row.active),
      intensity:ratio(row.sessions,row.days),failRate:ratio(row.fail,row.starts),gapRate:ratio(row.gap,row.days) };
    if (kind === "previous") {
      for (const key of ["eligible","activated","stableBase","stable",...ages.flatMap(a=>["kept"+a,"base"+a])]) delete s[key];
      return s;
    }
    s.size=s.first;
    s.waiting=s.fresh-s.eligible;
    s.activation=ratio(s.activated,s.eligible);
    s.stableRate=ratio(s.stable,s.stableBase);
    for (const a of ages) s["d"+a]=ratio(s["kept"+a],s["base"+a]);
    return s;
  }
  const breakdown = k => get(k).map(r=>({id:r.label,name:names[k][r.label],...metrics(r)}))
    .sort((a,b)=>b.fresh-a.fresh||b.active-a.active);
  const dates = new Map(dailyRows.map(row=>[row.day,row]));
  const daily=Array.from({length:n},(_,i)=>{
    const day=dayOffset(start,i), priorDay=dayOffset(day,-n);
    const {starts,...r}=dates.get(day) || {day,active:0,fresh:0,first:0,sessions:0,ready:0,fail:0,reports:0,starts:0};
    return {...r,priorDay,prior:dates.get(priorDay)?.active||0,failRate:ratio(r.fail,starts)};
  });
  const cohorts=get("cohort").map(r=>{
    const until=shift(r.label,6), m=metrics(r);
    const group={day:r.label<start?start:r.label,until:until>end?end:until,size:m.size};
    for (const a of ages) for(const key of ["base","kept","d"]) group[key+a]=m[key+a];
    return group;
  }).sort((a,b)=>b.day.localeCompare(a.day));
  const hist=buckets.map((low,i)=>{
    const high=(buckets[i+1]||n+1)-1;
    return {name:(low===high?low:low+"–"+high)+" 天",value:get("frequency").find(r=>r.label===low)?.active||0};
  });
  const versions=versionRows.map(r=>({...r,failRate:ratio(r.fail,r.starts)}));
  const upgrades=get("upgrade").map(r=>{
    const [channel,method]=r.label.split("/");
    return {channel,method,installs:r.received};
  }).sort((a,b)=>b.installs-a.installs);
  const current=get("current")[0];
  return {start,end,before,prev,n,quality:health[0],summary:metrics(current),previous:metrics(get("previous")[0]),daily,
    cohorts,hist,versions,upgrades,channels:breakdown("channel"),platforms:breakdown("os"),methods:breakdown("method"),
    week:current.week||0,month:current.month||0,range:span[0]};
}
