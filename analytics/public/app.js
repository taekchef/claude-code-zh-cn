"use strict";

const $ = id => document.getElementById(id);
const claudePages = [
  ["使用概览","M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z"],
  ["活跃与留存","M2 12H6L9 4L14 20L17 12H22"],
  ["来源与激活","M3 4H21L14 13V19L10 21V13Z"],
  ["版本与质量","M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6ZM8 12L11 15L16 9"],
  ["运营简报","M5 2H15L20 7V22H5ZM14 2V8H20M9 12H16M9 16H14"],
  ["GitHub 流量","M4 4V20H21M8 15L12 11L15 14L21 7"],
  ["采集管理","M4 6H9M13 6H20M4 12H15M19 12H20M4 18H6M10 18H20M9 4H13V8H9ZM15 10H19V14H15ZM6 16H10V20H6Z"],
];
const genuiPages = ["使用概览","活跃与回访","组件与交互","版本与质量","运营简报","GitHub 流量","采集管理"]
  .map((name,i)=>[name,claudePages[i][1]]);
let project, pages;
const isGenui = () => project==="genui";
const projectDay = () => isGenui()?new Date().toISOString().slice(0,10):shanghai();
const labels = {
  channel: {market:"插件市场",readme:"GitHub README",web:"项目官网",community:"社区内容",partner:"合作入口",unknown:"未知来源"},
  method: {bash:"Shell 脚本",powershell:"PowerShell",market:"插件市场",manual:"手动安装",unknown:"未知方式"},
  os: {mac:"macOS",win:"Windows",linux:"Linux",wsl:"WSL",unknown:"未知平台"}
};
const num = n => n == null ? "—" : n.toLocaleString("zh-CN",{maximumFractionDigits:1});
const pct = x => x == null ? "—" : (100*x).toFixed(1) + "%";
const frac = (x,y) => num(x) + " / " + num(y);
const short = d => d.slice(5).replace("-","/");
const shanghai = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
const shift = (d,n) => new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
const dateText = d => new Date(d).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
const filter = name => $("filters").elements.namedItem(name);
let data, page = 0, series = "active", generation = 0;
let csv = [], summaryText = "";
const loginHint = "此浏览器会保持登录，连续 90 天未使用后需重新登录。";
const tabs = typeof BroadcastChannel === "function" ? new BroadcastChannel("cczh-admin") : null;

function selectProject(id) {
  project = id==="genui"?"genui":"cczh";
  const gen = isGenui();
  pages = gen ? genuiPages : claudePages;
  page=0;
  series=gen?"viewers":"active";
  data=null;
  summaryText="";
  csv=[];
  generation++;
  $("signal").textContent="";
  $("filters").hidden=false;
  $("title").textContent=pages[0][0];
  $("mark").textContent=gen?"G":"中";
  $("product").textContent=gen?"GenUI":"Claude Code";
  $("subtitle").textContent=gen?"DSH · 运营后台":"中文化 · 运营后台";
  document.title=(gen?"GenUI":"Claude Code 中文化")+" · 运营后台";
  for(const b of $("projects").children) b.setAttribute("aria-pressed",b.dataset.project===project);
  for (const k of ["channel","method"]) {
    filter(k).disabled=gen;
    filter(k).closest("label").hidden=gen;
  }
  labels.os=gen?{mac:"macOS",win:"Windows",linux:"Linux",other:"其他系统"}:{mac:"macOS",win:"Windows",linux:"Linux",wsl:"WSL",unknown:"未知平台"};
  $("nav").innerHTML = pages.map(([title,icon],i) =>
    `<button data-page="${i}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>${title}</button>`).join("");
  for (const [key,entries] of Object.entries(labels)) {
    filter(key).innerHTML = '<option value="all">全部</option>' +
      Object.entries(entries).map(([id,name])=>`<option value="${id}">${name}</option>`).join("");
  }
  reset();
  $("nav").firstElementChild.setAttribute("aria-current","page");
}
function setup() {
  let saved;
  try { saved = localStorage.getItem("usage-project"); } catch {}
  selectProject(new URLSearchParams(location.search).get("project") || saved);
  $("projects").onclick=e=>{
    const id=e.target.closest("[data-project]")?.dataset.project;
    if (!id || id===project) return;
    selectProject(id);
    try { localStorage.setItem("usage-project",id); } catch {}
    history.replaceState(null,"","?project="+project);
    refresh();
  };
  $("signin").onsubmit = signIn;
  $("filters").onsubmit = e => e.preventDefault();
  $("filters").onchange = () => { limits(); refresh(); };
  $("reset-filters").onclick = () => { reset(); refresh(); };
  $("refresh").onclick = () => page===5 && data ? githubPage(true) : refresh();
  $("download").onclick = download;
  $("logout").onclick = signOut;
  if (tabs) tabs.onmessage = e => { if (e.data === "logout") showLogin("已退出登录"); };
  $("nav").onclick = e => {
    const button = e.target.closest("[data-page]");
    if (!button) return;
    page = Number(button.dataset.page);
    render();
  };
  $("content").onchange = e => {
    if (e.target.id === "series") { series = e.target.value; render(); }
  };
  $("content").onclick = async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.filter) { filter(b.dataset.filter).value=b.dataset.value; refresh(); }
    if (b.id === "copy") {
      try { await navigator.clipboard.writeText(summaryText); b.textContent = "已复制"; }
      catch { b.textContent = "请选中文字复制"; }
    }
  };
  $("logout").hidden = document.body.dataset.sample === "true";
  refresh();
  window.addEventListener("pageshow", e => { if (e.persisted) refresh(); });
  window.addEventListener("resize",()=>{ if (data && $("plot")) draw(); });
}

function limits() {
  $("end").max = projectDay();
  $("end").min = shift(projectDay(), Number(filter("days").value)*2-90);
  if ($("end").value < $("end").min) $("end").value=$("end").min;
}
function reset() {
  $("filters").reset();
  $("end").value = projectDay();
  limits();
}
function showLogin(message = loginHint, error = false) {
  generation++;
  data = null;
  $("key").value = summaryText = "";
  csv = [];
  $("content").replaceChildren();
  $("status").textContent = $("signal").textContent = "";
  $("admin").hidden = true;
  $("access").hidden = false;
  $("login-fields").hidden = false;
  $("auth-message").classList.toggle("error", error);
  $("auth-message").textContent = message;
  page = 0;
  reset();
  $("key").focus();
}

async function signIn(e) {
  e.preventDefault();
  if ($("login").disabled) return;
  const id = ++generation;
  const body = JSON.stringify({password:$("key").value});
  $("key").value = "";
  $("login").disabled = true;
  $("auth-message").classList.remove("error");
  $("auth-message").textContent = "正在登录…";
  try {
    const res = await fetch("/api/login", {method:"POST", headers:{"Content-Type":"application/json"}, body});
    if (id !== generation) return;
    if (res.status === 401) return showLogin("密码不正确，请重试。",true);
    if (res.status === 429) {
      const minutes = Math.ceil(Number(res.headers.get("retry-after"))/60);
      return showLogin(minutes ? "尝试次数过多，请在 "+minutes+" 分钟后重试。" : "尝试次数过多，请稍后重试。",true);
    }
    if (res.status !== 204) throw new Error();
    await refresh(true);
  } catch {
    if (id === generation) showLogin("登录失败，请检查连接后重试。",true);
  } finally { $("login").disabled = false; }
}

async function signOut() {
  $("logout").disabled = true;
  try {
    const res = await fetch("/api/logout",{method:"POST"});
    if (res.status !== 204) throw new Error();
    showLogin("已退出登录");
    tabs?.postMessage("logout");
  } catch {
    $("status").textContent = "退出失败，登录仍可能有效。请检查连接后重新退出。";
  } finally { $("logout").disabled = false; }
}

async function refresh(justSignedIn = false) {
  if (!$("filters").reportValidity()) return;
  const id = ++generation;
  data = null;
  $("download").disabled = true;
  $("content").replaceChildren();
  $("status").textContent = $("auth-message").textContent = "正在读取汇总…";
  try {
    const params = new URLSearchParams(new FormData($("filters")));
    params.set("project",project);
    const response = await fetch("/api/report?" + params,{cache:"no-store"});
    const result = await response.json();
    if (id !== generation) return;
    if (response.status === 401) return justSignedIn
      ? showLogin("浏览器未能保存登录，请允许本站使用 Cookie。",true)
      : showLogin($("admin").hidden ? loginHint : "登录已过期，请重新登录。");
    if (!response.ok) {
      const text = {invalid_range:"请选择保留期内的日期", narrow_filters:"数据量超过单次上限，请缩短时间或增加筛选条件。",
        not_configured:"服务尚未完成密钥或数据库配置。",rate_limit:"请求过多，请稍后重试。"}[result.error];
      throw new Error(text || "服务暂时不可用，请重试。");
    }
    if (result.project!==project) throw new Error("项目数据不匹配，请刷新重试。");
    data = result;
    $("access").hidden = true;
    $("admin").hidden = false;
    render();
  } catch (e) {
    if (id !== generation) return;
    if ($("admin").hidden) return showLogin("暂时无法读取报表，请刷新页面重试。",true);
    $("status").textContent = e.message || "读取失败";
  }
}

const card = (name,value,foot="") => `<article><span class="muted">${name}</span><strong>${value}</strong><small>${foot}</small></article>`;
const cards = (...parts) => `<div class="cards">${parts.join("")}</div>`;
const box = (name,note,body,tool="") => `<section class="box"><div class="head"><div><h2>${name}</h2><p>${note}</p></div>${tool}</div>${body}</section>`;
function table(cols, rows) {
  return `<div class="scroller"><table><thead><tr>${cols.map(c=>"<th>"+c+"</th>").join("")}</tr></thead><tbody>` +
    rows.map(row=>"<tr>"+row.map(cell=>"<td>"+cell+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>";
}
function bars(rows) {
  const max = Math.max(1,...rows.map(r=>r[1]));
  return '<div class="bars">' + rows.map(([name,value])=>
    `<div class="bar"><span>${name}</span><div class="track"><i style="width:${100*value/max}%"></i></div><b>${num(value)}</b></div>`).join("")+"</div>";
}
function change(now,then) {
  if (then == null || !then || data.meta.earliest > data.before) return "上期样本不足";
  const diff = (now-then)/then;
  return `较前 ${data.n} 天 <b class="${diff>=0?"good":"warn"}">${diff>0?"+":""}${pct(diff)}</b>`;
}
function scope() {
  if (isGenui()) return "GenUI · "+data.start+" 至 "+data.end+" · UTC · "+(labels.os[data.meta.filter.os]||"全部平台");
  const keys={channel:"首次来源",method:"安装方式",os:"平台"};
  const selected = Object.entries(data.meta.filter).map(([k,v])=>keys[k]+" "+labels[k][v]).join(" · ");
  return (data.meta.demo ? "演示数据，不可用于外部披露" : "实际上报的安装") + " · " +
    data.start + " 至 " + data.end + " · 北京时间 · " + (selected || "全部安装");
}
function chart() {
  const names = isGenui()?{viewers:"卡片可见安装",engaged:"控件交互安装",cards:"卡片挂载",installs:"上报安装",interacted:"交互卡片",sent:"发送成功",failed:"未发送",fallback:"渲染回退"}:{active:"日活安装",fresh:"新安装",first:"首次活跃",sessions:"会话日",ready:"中文启动",fail:"启动兜底"};
  const options = Object.entries(names).map(([k,v])=>`<option value="${k}" ${k===series?"selected":""}>${v}</option>`).join("");
  const picker = `<select id="series" aria-label="指标">${options}</select>`;
  const legend = `<div class="legend"><span><i style="background:#0b856c"></i>${names[series]}</span>`+
    (series==="active" && data.meta.earliest<=data.before?'<span><i style="background:#b4bfca"></i>前一期日活安装</span>':"")+"</div>";
  return box("每日趋势", "按安装和自然日汇总。可触摸或用方向键查看每天的数据。", legend +
    '<div class="plot" id="plot" tabindex="0" aria-label="每日趋势"></div>', picker);
}

function draw() {
  const el=$("plot"), rows=data.daily;
  const w=el.clientWidth, h=w<500?220:240, left=39, right=w-17, top=20, bottom=h-33;
  if (!w) return;
  const compare=series==="active" && data.meta.earliest <= data.before;
  const peak=Math.max(4,...rows.flatMap(r=>[r[series],compare?r.prior:0]));
  const unit=Math.pow(10,Math.floor(Math.log10(peak/4)));
  const max=Math.ceil(peak/(4*unit))*4*unit;
  const step=(right-left)/(rows.length-1), x=i=>left+i*step, y=v=>bottom-v*(bottom-top)/max;
  const shown=rows.map((r,i)=>i).filter(i=>rows[i].day>=data.meta.earliest);
  let paths=[];
  for (let i=0; i<=4; i++) {
    const value=i*max/4;
    paths.push(`<path d="M${left} ${y(value)}H${right}" stroke="#ebefed"/><text x="${left-9}" y="${y(value)+4}" text-anchor="end">${num(value)}</text>`);
  }
  const ticks=Math.max(2,Math.min(rows.length,Math.floor((w-left)/66)));
  for(let i=0;i<ticks;i++) {
    const j=Math.round(i*(rows.length-1)/(ticks-1));
    paths.push(`<text x="${x(j)}" y="${h-8}" text-anchor="middle">${short(rows[j].day)}</text>`);
  }
  const line = key => shown.map((i,j)=>(j?"L":"M")+x(i)+" "+y(rows[i][key])).join(" ");
  if (compare) paths.push(`<path d="${line("prior")}" fill="none" stroke="#a9b8c4" stroke-dasharray="5 5" stroke-width="2"/>`);
  if (shown.length) paths.push(`<path d="${line(series)} V${bottom} H${x(shown[0])}Z" fill="url(#wash)"/>
    <path d="${line(series)}" stroke="#098166" stroke-width="2.5" stroke-linejoin="round" fill="none"/>
    <circle cx="${right}" cy="${y(rows.at(-1)[series])}" r="4" fill="#098166"/>`);
  el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" fill="#73817f" font-size="11" style="height:${h}px">
    <defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="#70cdac" stop-opacity=".34"/><stop offset="1" stop-color="#70cdac" stop-opacity=".03"/></linearGradient></defs>
    ${paths.join("")}</svg><div class="pointer" hidden></div><div role="status" class="tip" hidden></div>`;
  const tip=el.querySelector(".tip"), mark=el.querySelector(".pointer");
  let i=rows.length-1;
  function display(index) {
    i=Math.min(rows.length-1,Math.max(0,index));
    const d=rows[i];
    mark.hidden=tip.hidden=false;
    mark.style.left=x(i)+"px";
    tip.innerHTML=d.day+"<br>"+(d.day<data.meta.earliest?"尚无记录":$("series").selectedOptions[0].text+"　"+num(d[series])+
      (compare?"<br>上期同期　"+num(d.prior):""));
    tip.style.left=Math.max(0,Math.min(x(i)+12,w-tip.offsetWidth-2))+"px";
  }
  el.onpointermove=el.onpointerdown=e=>display(Math.round((e.clientX-el.getBoundingClientRect().left-left)/step));
  el.onpointerleave=el.onblur=()=>{ mark.hidden=tip.hidden=true; };
  el.onfocus=()=>display(i);
  el.onkeydown=e=>{ if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault(); display(i+(e.key==="ArrowLeft"?-1:1));} };
}
function dailyTable() {
  const cols=["日期","日活安装","中文启动","首次活跃","新安装","会话日","兜底安装","上报安装"];
  const rows=data.daily.slice().reverse().map(r=>[r.day,...["active","ready","first","fresh","sessions","fail","reports"].map(k=>r.day<data.meta.earliest?"—":r[k])]);
  csv.push(cols,...rows);
  return box("每日明细","同一天多次提交只计一次活跃。日期早于最早记录时留空。",table(cols,rows));
}

function overview() {
  const {summary:s,previous:p,daily,week,month,channels,hist}=data;
  const last=daily.at(-1);
  const cols=["区间","活跃安装","多日安装","新装","首次活跃","会话日"];
  csv.push(cols,[data.start+" 至 "+data.end,s.active,s.repeat,s.fresh,s.first,s.sessions]);
  return cards(card("区间活跃安装",num(s.active),change(s.active,p.active)),
    card("日活安装 · DAU",num(last.active),last.day),
    card("周活安装 · WAU",num(week),"截至所选日的 7 天"),
    card("月活安装 · MAU",num(month),"截至所选日的 30 天")) +
    chart() +
    cards(card("确认新安装",num(s.fresh),change(s.fresh,p.fresh)),card("首次活跃",num(s.first),change(s.first,p.first)),
      card("多日使用占比",pct(s.repeatRate),frac(s.repeat,s.active)+" 个安装"),
      card("会话日",num(s.sessions),change(s.sessions,p.sessions))) +
    `<div class="two">${box("活跃天数分布","每个活跃安装仅归入一档",bars(hist.map(r=>[r.name,r.value])))}
    ${box("首次来源","按所选期间活跃安装排序",bars(channels.map(r=>[r.name,r.active]).sort((a,b)=>b[1]-a[1])))}</div>` + dailyTable();
}
const ages=[1,3,7,14,30];
function retained() {
  const {summary:s,cohorts,hist}=data;
  const cols=["首活日期","安装数",...ages.map(a=>"D"+a)];
  const head=cols.map(c=>"<th>"+c+"</th>").join("");
  csv.push(["首活起","首活止","安装数",...ages.flatMap(a=>["D"+a+"留存","D"+a+"满期","D"+a+"留存率"])]);
  const body=cohorts.map(r=>{
    csv.push([r.day,r.until,r.size,...ages.flatMap(a=>[r["kept"+a],r["base"+a],pct(r["d"+a])])]);
    const cells=ages.map(a=>{
      const rate=r["d"+a];
      if (rate==null) return '<td class="heat muted">—</td>';
      return `<td class="heat" style="background:rgba(15,135,106,${.06+.72*rate});color:${rate>.65?"white":"#124538"}">${pct(rate)}<small>${frac(r["kept"+a],r["base"+a])}</small></td>`;
    });
    return `<tr><td>${short(r.day)} – ${short(r.until)}</td><td>${r.size}</td>${cells.join("")}</tr>`;
  }).join("");
  const heat=body?`<div class="scroller"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`:"所选期间尚无首活安装";
  const freq=hist.map(r=>[r.name,r.value]);
  csv.push([],["活跃天数","安装数"],...freq);
  return cards(...[1,7,14,30].map(a=>card("第 "+a+" 日留存",pct(s["d"+a]),
    s["base"+a]?frac(s["kept"+a],s["base"+a])+" 个已满期":"尚无满期样本"))) +
    box("首活分组留存","按周一分组，边界按所选日期截断。每格显示恰好第 N 日回访数 / 满期首活数。未满期留空。",heat) +
    cards(card("多日使用占比",pct(s.repeatRate),frac(s.repeat,s.active)+" 个活跃安装"),
      card("至少使用 7 天",num(s.heavy),"所选期间累计"),
      card("平均活跃天数",num(s.frequency),"每个活跃安装"),
      card("每日会话数",num(s.intensity),"每个活跃安装日，缺失不估算")) +
    box("使用频率","按有提交的不同日期分档",bars(freq)) + chart();
}

function acquire() {
  const {summary:s}=data;
  const marketNew=data.channels.find(r=>r.id==="market")?.fresh || 0;
  const marketUpdates=data.upgrades.find(r=>r.method==="market")?.installs || 0;
  const methods=Object.keys(labels.method).filter(m=>data.upgrades.some(r=>r.method===m));
  const routes=["升级入口","合计",...methods.map(m=>labels.method[m])];
  const updates=[...new Set(data.upgrades.map(r=>r.channel))].map(channel=>{
    const rows=data.upgrades.filter(r=>r.channel===channel);
    return [labels.channel[channel],rows.reduce((sum,r)=>sum+r.installs,0),
      ...methods.map(m=>rows.find(r=>r.method===m)?.installs || 0)];
  }).sort((a,b)=>b[1]-a[1]);
  csv.push(["确认新装","其中市场新装","升级安装","其中市场升级"],
    [s.fresh,marketNew,s.upgraded,marketUpdates],[],["升级入口","升级方式","升级安装数"],
    ...data.upgrades.map(r=>[labels.channel[r.channel],labels.method[r.method],r.installs]),[]);
  function detail(name,key,source) {
    const cols=[name,"确认新装","升级安装","待满 7 天","已满 7 天","七日内激活","激活率","D7 回访 / 满期","D7 留存","区间活跃"];
    const rows=source.map(r=>[r.name,r.fresh,r.upgraded,r.waiting,r.eligible,r.activated,pct(r.activation),
      frac(r.stable,r.stableBase),pct(r.stableRate),r.active]);
    csv.push(cols,...rows,[]);
    const linked=rows.map(([label,...values],i)=>[
      `<button data-filter="${key}" data-value="${source[i].id}">${label} ↗</button>`,...values]);
    return box(name+"明细","点名称筛选。升级安装仍按原始记录分组，同一安装可在不同日期新装和升级。",table(cols,linked));
  }
  return cards(card("确认新装",num(s.fresh),"其中插件市场 "+num(marketNew)+" 个"),
    card("老用户升级",num(s.upgraded),"其中插件市场 "+num(marketUpdates)+" 个"),
    card("七日激活率",pct(s.activation),frac(s.activated,s.eligible)+" 个新装"),
    card("激活后 D7 留存",pct(s.stableRate),frac(s.stable,s.stableBase)+" 个满期激活")) +
    '<div class="two">'+
    box("升级入口","每个安装只计区间内最后一次升级。顶部筛选按原始安装记录生效。",
      updates.length?table(routes,updates):'<p>所选范围尚未收到升级记录。仅 v2.29.0 起可以识别升级。</p>')+
    box("新安装转化",num(s.waiting)+" 个新装尚未满 7 天。激活指安装当天至第 6 天首次提交。",bars([
      ["确认新装",s.fresh],["已满 7 天",s.eligible],["七日内激活",s.activated],
      ["激活满 7 天",s.stableBase],["第 7 天回访",s.stable]])) + '</div>'+
    detail("首次来源","channel",data.channels) + detail("安装方式","method",data.methods) +
    '<p class="endnote">直接从插件市场安装或使用带来源标签的安装命令可识别首次来源。升级入口不会覆盖首次来源。历史来源缺失时保留未知。</p>';
}

function quality() {
  const {summary:s,platforms,versions}=data;
  const cols=["插件版本","上报安装日","活跃安装日","有启动结果","发生兜底","兜底占比"];
  const rows=versions.map(r=>[r.version,r.samples,r.days,r.starts,r.fail,pct(r.failRate)]);
  const cols2=["平台","活跃安装","确认新装","会话日","启动结果日","兜底占比","会话缺失率"];
  const rows2=platforms.map(r=>[r.name,r.active,r.fresh,r.sessions,r.starts,pct(r.failRate),pct(r.gapRate)]);
  csv.push(cols,...rows,[],cols2,...rows2);
  const unknown=data.channels.find(r=>r.id==="unknown")?.active || 0;
  return cards(card("有启动记录",num(s.starts),"安装日，含启动兜底"),
    card("启动兜底占比",pct(s.failRate),frac(s.fail,s.starts)+" 个安装日"),
    card("会话标记缺失",pct(s.gapRate),frac(s.gap,s.days)+" 个活跃日"),
    card("来源未知占比",pct(s.active?unknown/s.active:null),frac(unknown,s.active)+" 个活跃安装")) +
    box("版本表现","同一安装每天归入最后上报的版本。兜底比例无法直接衡量 CLI 补丁失败。",table(cols,rows)) +
    box("平台对比","WSL 单列。活跃安装按窗口去重。",table(cols2,rows2)) +
    box("每日接收情况","零上报也可能是传输中断。",bars(data.daily.slice(-14).map(r=>[short(r.day),r.reports])));
}

function brief() {
  const {summary:s,week,month,meta,previous:p}=data;
  const growth=p.active && meta.earliest<=data.before?"，较前 "+data.n+" 天"+(s.active>=p.active?"增长 ":"下降 ")+pct(Math.abs(s.active-p.active)/p.active):"";
  summaryText=scope()+"。Claude Code 中文化插件在此期间观察到 "+num(s.active)+" 个活跃安装"+growth+"，共 "+num(s.sessions)+" 个会话日。"+
    "截至 "+data.end+"，最近 7 天有 "+num(week)+" 个活跃安装，最近 30 天有 "+num(month)+" 个。"+
    (s.base7?"本期首次活跃且满 7 天的 "+num(s.base7)+" 个安装中，有 "+num(s.kept7)+" 个在第 7 天回访，留存率为 "+pct(s.d7)+"。":"本期尚无满 7 天的首活样本。")+
    "活跃指中文模式下观察到普通提交的去重安装，可能含自动化，不代表自然人数或全量用户。v2.27.0 起统计默认开启，跨版本增长可能包含上报覆盖率提升。"+
    (meta.earliest>shift(data.end,1-Math.max(30,data.n))?"观测时间不足完整周期。":"")+
    (data.end>=meta.provisionalFrom?"最近几天仍可能补报。":"");
  csv.push(["运营简报"],[summaryText]);
  const copy=meta.demo?"":'<button id="copy">复制简报</button>';
  return box("区间摘要",meta.demo?"演示模式已禁用复制，不能作为产品使用证明。":"含统计周期、样本范围与归因限制。",
    '<div class="summary">'+summaryText+'</div>',copy)+
    box("口径核对","对外说明时请保留采集范围和观测日期。",table(["项目","数值"],[
      ["区间活跃安装",num(s.active)],["首次活跃安装",num(s.first)],["多日使用安装",num(s.repeat)],
      ["观察到提交的安装日",num(s.days)],["首活 D7 回访 / 满期",frac(s.kept7,s.base7)]]));
}

function manage() {
  const {meta:m,summary:s}=data;
  const defs=[
    ["接收接口","POST /v1/days，每个安装每天一条可修订的汇总记录。"],
    ["统计范围","仅统计成功上报的安装。v2.27.0 起默认开启。更换配置、重开或重装可能重复，离线、旧版本和退出会漏计。"],
    ["fresh / channel","确认新装且当天开始统计。脚本入口和插件市场单独识别，缺少证据时保留未知。"],
    ["upgrade / upgrade_channel","v2.29.0 起记录升级方式和入口。按首次观察到升级的日期统计，不修改首次来源。"],
    ["active / first_active","中文模式普通提交与开启统计后首次此类提交。首次活跃可能来自老用户。"],
    ["ready / fallback","有中文上下文的启动结果和入口兜底，二者可在同一安装日并存。"],
    ["sessions / sid_gap","按日去重会话计数与缺失标记。会话 ID 仅在本地处理。"],
    ["rev / day","只采用更高且计数不回退的同日修订。允许补传前三天，按北京时间统计。"],
    ["保留与退出","每日清理 90 天前的日记录。用户输入 /zh stats off 可停止后续上报并清除本机数据。"],
    ["数据边界","服务不接收对话、密钥、代码、路径、原始会话 ID 或 IP 字段。来源标签可被复制，无法证明付费转化。"],
  ];
  csv.push(["字段","含义"],...defs);
  return cards(card("数据集",m.demo?"只读演示":"正式服务","模拟数据不写入正式库"),
    card("最早记录",m.earliest?short(m.earliest):"—",m.earliest || "尚未接入"),
    card("最近记录",m.latest?short(m.latest):"—",m.latest || "等待首条记录"),
    card("区间上报安装",num(s.received),"当前筛选范围")) +
    box("采集协议 v1","数据按上报安装去重。管理 API 只提供聚合结果。",
      '<dl class="defs">'+defs.map(([key,val])=>`<dt>${key}</dt><dd>${val}</dd>`).join("")+"</dl>")+
    box("接入验证","命令请在插件的 scripts 目录运行。",'<p>运行 node usage.js status 查看状态，node usage.js preview 查看脱敏汇总，node usage.js flush 重试待发送记录。启用前请先核对运营方和 HTTPS 接收地址。</p>');
}

function genuiPage() {
  const {summary,counts,versions,systems,frequency,meta,daily,retention:r}=data;
  const totals = Object.fromEntries(counts.map(r=>[r.metric,r.count]));
  const sum = (...names) => names.reduce((n,k)=>n+(totals[k]||0),0);
  const count = key => daily.reduce((n,r)=>n+r[key],0);
  const mounts=count("cards"), interacted=count("interacted"), sent=count("sent"), failed=count("failed");
  const repeat=frequency.filter(r=>r.days>1).reduce((n,r)=>n+r.installs,0);
  const rate=(a,b)=>b?pct(a/b):"—";
  const details=(name,note,cols,rows)=>{
    csv.push([name],cols,...rows,[]);
    return box(name,note,rows.length?table(cols,rows):'<p>所选期间暂无记录。</p>');
  };
  if (page===6) return details("GenUI 统计接入","首次共享后即可在这里查看最近上报日期。",["项目","状态与说明"],[
    ["最近上报",meta.latest||"尚未收到上报"],["接收接口","POST /v1/genui/days"],
    ["开启方式","0.20.0 起默认开启。首次打开或升级时显示一次提示，可直接关闭，也可在设置 → GenUI 中立即关闭。"],
    ["统计范围","旧版已明确关闭或仅本机统计的选择保持不变。关闭后丢弃待发数据，不补传本机历史。"],
    ["可见与交互","0.20.0 起区分前台视口内的卡片和实际控件操作。旧版缺少可见记录，交互可能包含空白点击。"],
    ["升级识别","通过旧版设置、历史计数或已有的本机存储键判断，未发现痕迹不能证明是新安装。"],
    ["去重方式","随机安装标识由服务端转换后保存。同一安装、日期和版本只保留最新累计快照。"],
    ["数据保留","按 UTC 自然日汇总，保留 90 天。最近 3 天及当天可能有补报。"],
    ["数据内容","仅收集预定义计数、随机安装标识、版本及系统类型。不接收对话、表单值、账号或网址。"],
  ]);
  const components=prefix=>counts.filter(r=>r.metric.startsWith(prefix+".")).map(r=>[r.metric.slice(prefix.length+1),r.count]);
  const ranking=(label,note,rows)=>{
    csv.push([label,"次数"],...rows,[]);
    return box(label,note,rows.length?bars(rows):"<p>暂无记录</p>");
  };
  if (page===1) {
    const cohort=(label,kept,base)=>[label,num(kept),num(base),rate(kept,base)];
    return cards(card("卡片可见安装",num(summary.viewers),"至少一张卡片进入前台视口"),
      card("控件交互率",rate(summary.engaged,summary.viewers),frac(summary.engaged,summary.viewers)+" 个安装"),
      card("次日回访",rate(r.kept1,r.base1),frac(r.kept1,r.base1)+" 个到期安装"),
      card("第 7 天回访",rate(r.kept7,r.base7),frac(r.kept7,r.base7)+" 个到期安装"))+
      details("卡片回访","以近 90 天内首次观察到卡片可见、且首次日期在所选区间内的安装为准。目标日须已结束，且当天再次看到卡片才计回访。未到期时显示横线。",["回访时间","回访安装","到期安装","回访率"],[
        cohort("次日",r.kept1,r.base1),cohort("第 7 天",r.kept7,r.base7)])+
      details("首次提示","只统计收到的提示记录。有旧版痕迹才归类为升级，首次观察无法证明是新安装。",["分类","次数"],[
        ["识别到升级",sum("onboarding.upgrade")],["首次观察，来源未确认",sum("onboarding.first_seen")]])+
      ranking("上报天数分布","所选期间有 "+num(repeat)+" 个安装在多天上报。仅启动也可能上报。",frequency.map(row=>[row.days+" 天",row.installs]))+
      details("每日上报","同一安装跨版本去重。可见和交互安装从 0.20.0 开始记录。",["日期","上报安装","卡片可见安装","控件交互安装"],daily.slice().reverse().map(row=>[row.day,row.installs,row.viewers,row.engaged]));
  }
  if (page===2) {
    return '<div class="two">'+ranking("常用组件","每张卡片内同类组件只计一次。",components("component"))+
      ranking("控件交互","按控件类型统计操作次数。",components("control"))+'</div>'+
      details("卡片与动作","挂载包含历史回放。0.20.0 起记录进入视口，实际交互排除空白和导出菜单。每张卡片在当前页面只计首次操作。",["分类","次数"],[
        ["对话内卡片",sum("card.inline")],["工具卡片",sum("card.tool")],["侧栏卡片",sum("card.sidechat")],
        ["进入视口的卡片",sum("card.viewed")],["有交互的卡片",interacted],["动作发送成功",sent],["发送失败",sum("action.failed")],["发送不可用",sum("action.unavailable")],
        ["模板打开",sum("template.open")],["模板插入",sum("template.insert")],
        ["HTML 导出",sum("export.html")],["JSON 导出",sum("export.json")],["导出失败",sum("export.html_failed","export.json_failed")],
      ]);
  }
  if (page===3) {
    return cards(card("渲染回退",num(count("fallback")),"JSON、格式或末尾异常"),card("渲染错误",num(sum("render.error")),"组件渲染失败"),
      card("动作发送成功率",rate(sent,sent+failed),frac(sent,sent+failed)+" 次"),card("自动修复",num(sum("fence.syntax_recovered")),"修复语法后渲染"))+
      details("动作发送耗时","仅含成功发送，计时到宿主接受动作，不包含等待模型回答的时间。",["耗时","次数"],[
        ["低于 250 毫秒",sum("action.lt250ms")],["250 毫秒至不足 1 秒",sum("action.lt1s")],
        ["1 秒至不足 5 秒",sum("action.lt5s")],["5 秒及以上",sum("action.gte5s")]])+
      details("版本分布","同一安装升级前后可分别计入两个版本。",["版本","上报安装","卡片挂载","交互卡片","渲染回退","发送失败或不可用"],
        versions.map(r=>[r.version,r.installs,r.cards,r.interacted,r.fallback,r.failed]))+
      ranking("系统分布","按系统类型去重统计安装。",systems.map(r=>[labels.os[r.os],r.installs]))+
      details("全部分类计数","包含浏览器和宿主的所有已上报指标。",["指标","次数"],counts.map(r=>[r.metric,r.count]));
  }
  if (page===4) {
    summaryText="GenUI 在 "+data.start+" 至 "+data.end+"（UTC）"+(meta.filter.os?" · "+labels.os[meta.filter.os]:"")+" 共收到 "+num(summary.installs)+
      " 个安装的上报，其中 "+num(summary.viewers)+" 个看到卡片，"+num(summary.engaged)+" 个操作过卡内控件。记录到 "+num(mounts)+" 次卡片挂载和 "+num(sent)+
      " 次成功发送。次日回访 "+frac(r.kept1,r.base1)+"，第 7 天回访 "+frac(r.kept7,r.base7)+"（回访安装 / 到期安装）。可见与控件操作从 0.20.0 开始记录。仅涵盖上报安装，不能推算总用户数。";
    csv.push(["GenUI 运营简报"],[summaryText]);
    return box("区间摘要","按安装去重，包含最近几天可能补报的数据。",'<div class="summary">'+summaryText+'</div>',
      meta.demo?"":'<button id="copy">复制简报</button>');
  }
  csv.push(["上报安装","卡片可见安装","控件交互安装","动作成功发送"],[summary.installs,summary.viewers,summary.engaged,sent],[]);
  return cards(card("上报安装",num(summary.installs),"所选期间去重，含仅启动"),
    card("卡片可见安装",num(summary.viewers),num(sum("card.viewed"))+" 张卡片进入视口"),
    card("控件交互安装",num(summary.engaged),"占可见安装 "+rate(summary.engaged,summary.viewers)),
    card("动作成功发送",num(sent),"成功率 "+rate(sent,sent+failed)))+
    chart()+'<div class="two">'+ranking("常用组件","按包含该组件的卡片数量排序。",components("component"))+
      ranking("卡片来源","按挂载位置统计。",[["对话内",sum("card.inline")],["工具",sum("card.tool")],["侧栏",sum("card.sidechat")]])+'</div>'+
    details("每日明细","按 UTC 自然日汇总，日期早于首条记录时留空。",["日期","上报安装","可见安装","交互安装","卡片挂载","交互卡片","发送成功","未发送","渲染回退"],
      daily.slice().reverse().map(r=>[r.day,...["installs","viewers","engaged","cards","interacted","sent","failed","fallback"].map(k=>r.day<meta.earliest?"—":r[k])]));
}

async function githubPage(force=false) {
  const id=++generation;
  csv=[];
  $("download").disabled=true;
  $("status").textContent="正在读取 GitHub…";
  $("content").replaceChildren();
  try {
    const response=await fetch("/api/github?project="+project+(force?"&refresh=1":""),{cache:"no-store"});
    const g=await response.json();
    if (id!==generation) return;
    if (response.status===401) return showLogin("登录已过期，请重新登录。");
    if (!response.ok) throw new Error();
    $("status").textContent="GitHub 仓库独立统计 · 不受插件筛选条件影响";
    if (!g.enabled) {
      $("content").innerHTML='<section class="box empty"><h2>尚未连接 GitHub</h2><p>正式服务设置 GITHUB_ENABLED=1 后可按需读取公开数据。读取 Traffic 还需单独配置只读令牌。演示模式不会连接外部服务。</p></section>';
      return;
    }
    const source={live:"公开数据更新于 ",cache:"公开数据缓存于 ",stale:"公开数据刷新失败，最近快照为 "};
    const note=g.repo+" · "+(g.asOf?source[g.source]+dateText(g.asOf):"公开数据暂不可用");
    $("status").textContent=note+" · 与插件活跃分开计算";
    const cols=["日期 · UTC","浏览量","当天访客","克隆次数","当天克隆者"];
    const days=[...new Set([...(g.views?.days||[]),...(g.clones?.days||[])].map(d=>d.day))].sort().reverse();
    const rows=days.map(day=>{
      const view=g.views?.days.find(r=>r.day===day),clone=g.clones?.days.find(r=>r.day===day);
      return [day,num(view?.count),num(view?.uniques),num(clone?.count),num(clone?.uniques)];
    });
    if (isGenui()) {
      csv=[[note],["Star","Fork","近 14 天浏览量","近 14 天访客","近 14 天克隆"],[g.stars,g.forks,g.views?.count,g.views?.uniques,g.clones?.count],[],cols,...rows];
      $("download").disabled=false;
      $("content").innerHTML=cards(card("Star",num(g.stars),"GitHub 收藏"),card("Fork",num(g.forks),"仓库分支"),
        card("仓库访客",num(g.views?.uniques),"近 14 天"),card("克隆次数",num(g.clones?.count),"近 14 天"))+
        box("仓库流量","omdsh-dev/dsh-genui · 仓库访问与插件使用独立统计。",
          rows.length?table(cols,rows):'<p>暂无 GitHub 私有流量数据。</p>');
      return;
    }
    const releaseCols=["发布版本","发布日期 · UTC","安装脚本累计下载"];
    const versions=g.releases.map(r=>[r.version,r.published,num(r.downloads)]);
    csv=[[note],["GitHub 统计，不能用于推算插件活跃安装"],
      ["Star","Fork","累计下载","近 14 天浏览量","近 14 天访客","近 14 天克隆"],
      [g.stars,g.forks,g.downloads,g.views?.count,g.views?.uniques,g.clones?.count],[],cols,...rows,[],releaseCols,...versions];
    $("download").disabled=false;
    $("content").innerHTML=cards(card("安装脚本下载",num(g.downloads),g.asOf?g.releases.length+" 个发布版本累计":"暂无可用快照"),
      card("仓库浏览量",num(g.views?.count),"GitHub 近 14 天"),card("仓库访客",num(g.views?.uniques),"窗口内去重"),
      card("克隆次数",num(g.clones?.count),"GitHub 近 14 天"))+
      box("仓库流量","Star "+num(g.stars)+" · Fork "+num(g.forks)+" · 按 GitHub 返回的 UTC 日期。每日访客不可直接相加。",
        (g.views&&g.clones?"":'<p class="notice">部分 Traffic 数据不可用，请检查只读令牌与仓库管理读取权限。</p>')+table(cols,rows))+
      box("发布附件","只统计 install-remote.sh，下载含重复请求和更新。",table(releaseCols,versions));
  } catch {
    if (id===generation) $("status").textContent="GitHub 读取失败，请检查服务连接与请求额度，稍后重试。";
  }
}


function render() {
  $("title").textContent=pages[page][0];
  [...$("nav").children].forEach((b,i)=>b.setAttribute("aria-current",i===page?"page":"false"));
  if (!data) return;
  generation++;
  $("filters").hidden=page===5;
  if (page===5) return githubPage();
  const {meta:m}=data;
  csv=[[scope()],["生成于",dateText(m.generated)],["口径","按安装去重，可能含自动化；不代表自然人数。"],[]];
  $("signal").textContent=m.demo?"◉ 只读演示":m.latest?"● 最近上报 "+m.latest:"○ 暂无上报";
  $("status").textContent=scope()+" · 更新于 "+dateText(m.generated);
  const notes=[];
  if (m.demo) notes.push("以下数据由程序模拟，仅供体验。");
  if (m.earliest && m.earliest>shift(data.end,1-Math.max(30,data.n))) notes.push("观测从 "+m.earliest+" 开始，部分周期不完整。");
  if (data.end>=m.provisionalFrom && !m.demo) notes.push(m.provisionalFrom+" 起仍可能补报。");
  if (isGenui()) {
    const empty=!data.summary.installs && page!==6;
    const content=empty?box("暂无 GenUI 上报",m.latest?"最近上报日期为 "+m.latest+"，请检查筛选条件。":"GenUI 0.20.0 默认开启统计，在主人首次打开后批量上报。",
      '<p>可在「设置 → GenUI」查看开关。旧版选择仅本机统计或关闭的安装不会自动上报。详情见「采集管理」。</p>'):genuiPage();
    $("content").innerHTML=(notes.length?'<div class="notice">'+notes.join(" ")+'</div>':"")+content+
      '<div class="endnote">按 UTC 统计已上报的安装，安装数不等于人数。可见和控件交互安装只覆盖 0.20.0 及以上版本。卡片可能包含历史回放。</div>';
    $("download").disabled=empty;
    if ($("plot")) draw();
    return;
  }
  const empty=!data.summary.received && page!==6;
  let content=empty?'<div class="box empty"><h2>暂无上报记录</h2><p>请检查筛选条件或在采集管理中核对接入状态。</p></div>':
    [overview,retained,acquire,quality,brief,null,manage][page]();
  if (notes.length) content='<div class="notice">'+notes.join(" ")+"</div>"+content;
  $("content").innerHTML=content+'<div class="endnote">仅统计成功上报的安装。活跃安装按窗口去重，无法换算自然人数。所有日期均为北京时间。</div>';
  $("download").disabled=empty;
  if ($("plot")) draw();
}

function download() {
  if (!data || !csv.length) return;
  const quote = v => '"' + String(v??"").replaceAll('"','""') + '"';
  const body = "\ufeff" + csv.map(row=>row.map(quote).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob([body],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;
  a.download=(isGenui()?"GenUI-":"CCZH-")+(page===5?"GitHub-"+shanghai()+".csv":(data.meta.demo?"DEMO-":"")+pages[page][0]+"-"+data.start+"-"+data.end+".csv");
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
setup();
