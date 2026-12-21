export const sources={market:'插件市场',readme:'GitHub README',web:'项目官网',community:'社区内容',partner:'合作入口',unknown:'来源未知'};
export const systems={mac:'macOS',win:'Windows',linux:'Linux',wsl:'WSL',unknown:'系统未知'};
export const methods={bash:'Shell 脚本',powershell:'PowerShell',market:'插件市场',manual:'手动安装',unknown:'方式未知'};
export const flags=['fresh','first_active','ready','fallback','active','sid_gap'];
export const columns=['day','rev','channel','method','os','version',...flags,'sessions','upgrade','upgrade_channel','fallback_reason','recovered','first_delay'];
export const today=(now=Date.now())=>new Date(now+28800000).toISOString().slice(0,10);
export const shift=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
export const validDate=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s))&&shift(s,0)===s;
export const validId=i=>typeof i==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(i);
export function validate(r,now=today()){
  if(!r||typeof r!=='object'||Array.isArray(r)||r.v!==1||!validId(r.install_id))return 'bad_envelope';
  if(Object.keys(r).some(k=>!['v','install_id',...columns].includes(k)))return 'extra_field';
  if(!validDate(r.day)||r.day>now||r.day<shift(now,-3))return 'bad_day';
  if(!Number.isSafeInteger(r.rev)||r.rev<1||r.rev>1000000)return 'bad_revision';
  for(const [key,set] of [['channel',sources],['os',systems],['method',methods]])
    if(typeof r[key]!=='string'||!Object.hasOwn(set,r[key]))return 'bad_dimension';
  if(r.channel==='market'&&r.method!=='market')return 'bad_dimension';
  if('upgrade' in r || 'upgrade_channel' in r){
    if(!['market','bash','powershell','unknown'].includes(r.upgrade)||
      typeof r.upgrade_channel!=='string'||!Object.hasOwn(sources,r.upgrade_channel)||
      (r.upgrade==='market')!==(r.upgrade_channel==='market')||
      (r.upgrade==='unknown'&&r.upgrade_channel!=='unknown')||r.fresh)return 'bad_upgrade';
  }
  if('fallback_reason' in r && (!r.fallback || !['missing_runtime','launch_error','exit_error','invalid_output','unknown'].includes(r.fallback_reason)))return 'bad_reason';
  if('recovered' in r && (r.recovered!==1 || !r.ready || !r.fallback || !r.fallback_reason))return 'bad_recovery';
  if('first_delay' in r && (!r.first_active || !['same_day','next_day','within_week','later'].includes(r.first_delay)))return 'bad_delay';
  if(typeof r.version!=='string'||!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(r.version))return 'bad_version';
  if(!flags.every(k=>r[k]===1||r[k]===0)||!Number.isSafeInteger(r.sessions)||r.sessions<0||r.sessions>5000)return 'bad_count';
  if(!r.active&&(r.sessions||r.first_active||r.sid_gap))return 'missing_activity';
  if(r.active&&!r.sessions&&!r.sid_gap)return 'missing_session_flag';
  if(!r.fresh&&!r.active&&!r.ready&&!r.fallback)return 'empty_day';
  return null;
}
export const upsert='INSERT INTO days(subject,'+columns.join(',')+') VALUES('+Array(columns.length+1).fill('?').join(',')+') ON CONFLICT(day,subject) DO UPDATE SET '+
   ['rev','version',...flags,'sessions'].map(k=>k+'=excluded.'+k).join(',')+
  ', upgrade=coalesce(excluded.upgrade,days.upgrade), upgrade_channel=coalesce(excluded.upgrade_channel,days.upgrade_channel)'+
  ', '+['fallback_reason','recovered','first_delay'].map(k=>k+'=coalesce(days.'+k+',excluded.'+k+')').join(',')+
  ' WHERE excluded.rev>days.rev AND '+[...flags,'sessions'].map(k=>'excluded.'+k+'>=days.'+k).join(' AND ')+
  ' AND days.channel=excluded.channel AND days.method=excluded.method AND days.os=excluded.os';
export async function pseudonym(secret,id) {
  const enc=new TextEncoder(), key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=await crypto.subtle.sign('HMAC',key,enc.encode('cczh-v1|'+id));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export function rowValues(id,r){return [id,...columns.map(k=>r[k]??null)]}
