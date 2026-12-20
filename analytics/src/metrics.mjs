import {shift,sources,systems,methods} from './events.mjs';
const count=(rows,k)=>rows.reduce((s,r)=>s+(+r[k]||0),0);
const ratio=(a,b)=>b?a/b:null;
export const dates=(d,n)=>Array.from({length:n},(_,i)=>shift(d,i-n+1));
const within=(d,lo,hi)=>!!d&&d>=lo&&d<=hi;
const dist=(a,fn)=>{const z=new Map();for(const x of a){const k=fn(x);if(!z.has(k))z.set(k,[]);z.get(k).push(x)}return z};
const ages=[1,3,7,14,30];
export function report(rows,end,n=30,filter={}){
 const start=shift(end,1-n),before=shift(start,-n),prev=shift(start,-1);
 const pop=rows.filter(r=>r.day<=end&&r.day>=(n<15?shift(end,-29):before)&&['channel','method','os'].every(k=>!(filter[k]&&filter[k]!=='all')||r[k]===filter[k]));
 const people=[];
 for(const [id,rr] of dist(pop,x=>x.subject)){
   const a=rr.filter(r=>r.active),f=rr.find(x=>x.fresh),first=rr.find(x=>x.first_active),days=new Set(a.map(r=>r.day));
   const head=f||rr[0];const current=rr.filter(r=>r.day>=start);
   people.push({id,channel:head.channel,method:head.method,os:head.os,days,rr,cur:current.length>0,inst:f?.day,act:first?.day});
 }
 function metrics(m,lo,hi){
   let active=0,repeat=0,heavy=0,fresh=0,upgraded=0,first=0,days=0,sessions=0,starts=0,fail=0,gap=0,received=0,ready=0;
   for(const p of m){
    let total=0,has=false,ok=false;
    if(p.rr.some(r=>r.upgrade&&within(r.day,lo,hi)))upgraded++;
    if(within(p.inst,lo,hi))fresh++;if(within(p.act,lo,hi))first++;
    for(const r of p.rr){if(!within(r.day,lo,hi))continue;has=true;ok=ok||!!r.ready;if(r.active)total++;
      sessions+=r.sessions;if(r.ready||r.fallback)starts++;fail+=r.fallback;gap+=r.sid_gap}
    if(has)received++;if(ok)ready++;if(total)active++;if(total>=2)repeat++;if(total>=Math.min(7,n))heavy++;days+=total;
   }
   return {active,repeat,repeatRate:ratio(repeat,active),heavy,fresh,upgraded,first,days,sessions,frequency:ratio(days,active),intensity:ratio(sessions,days),starts,fail,failRate:ratio(fail,starts),gap,gapRate:ratio(gap,days),received,ready}
 }
 function retention(m){
   let result={size:m.length};for(const a of ages){
    const eligible=m.filter(p=>shift(p.act,a)<=end),kept=eligible.filter(p=>p.days.has(shift(p.act,a))).length;
    result['base'+a]=eligible.length;result['kept'+a]=kept;result['d'+a]=ratio(kept,eligible.length)
   }return result;
 }
 function acquisition(m){
    const installs=m.filter(p=>within(p.inst,start,end)),base=installs.filter(p=>shift(p.inst,6)<=end);
    const used=base.filter(p=>p.act>=p.inst&&p.act<=shift(p.inst,6));
    const ret=retention(used);
    return {eligible:base.length,activated:used.length,activation:ratio(used.length,base.length),waiting:installs.length-base.length,stable:ret.kept7,stableBase:ret.base7,stableRate:ret.d7};
 }
 function breakdown(k,labels){
   return [...dist(people.filter(p=>p.cur),p=>p[k])].map(([id,m])=>({id,name:labels[id],...metrics(m,start,end),...acquisition(m),...retention(m.filter(p=>within(p.act,start,end)))})).sort((a,b)=>b.fresh-a.fresh||b.active-a.active);
 }
 const buckets=dist(pop,r=>r.day),daily=dates(end,n).map(day=>{
  const r=buckets.get(day)||[],old=buckets.get(shift(day,-n))||[];
  const starts=r.filter(x=>x.ready||x.fallback).length;
  return {day,active:count(r,'active'),prior:count(old,'active'),priorDay:shift(day,-n),fresh:count(r,'fresh'),first:count(r,'first_active'),sessions:count(r,'sessions'),ready:count(r,'ready'),fail:count(r,'fallback'),failRate:ratio(count(r,'fallback'),starts),reports:r.length}
 });
 const activated=people.filter(p=>within(p.act,start,end));
 const cohorts=[...dist(activated,p=>shift(p.act,-((new Date(p.act).getUTCDay()+6)%7)))].sort(([a],[b])=>b.localeCompare(a)).map(([day,m])=>({day:day<start?start:day,until:shift(day,6)>end?end:shift(day,6),...retention(m)}));
 const freq=[1,2,4,7,14,21,30,45].filter(a=>a<=n);
 const hist=freq.map((k,i)=>{const high=(freq[i+1]||n+1)-1;return {name:(k===high?String(k):k+'–'+high)+' 天',value:people.filter(p=>{const len=[...p.days].filter(d=>d>=start).length;return len>=k&&len<=high}).length}});
 const versions=[...dist(pop.filter(r=>r.day>=start),r=>r.version)].map(([version,r])=>{const starts=r.filter(x=>x.ready||x.fallback).length;return {version,days:count(r,'active'),starts,fail:count(r,'fallback'),failRate:ratio(count(r,'fallback'),starts),samples:r.length}}).sort((a,b)=>b.samples-a.samples);
 const week=metrics(people,shift(end,-6),end),month=metrics(people,shift(end,-29),end);
 const last=people.map(p=>p.rr.filter(r=>r.day>=start&&r.upgrade).sort((a,b)=>b.day.localeCompare(a.day))[0]).filter(Boolean);
 const upgrades=[...dist(last,r=>r.upgrade_channel+'/'+r.upgrade).values()].map(rs=>({
   channel:rs[0].upgrade_channel,method:rs[0].upgrade,installs:rs.length
 })).sort((a,b)=>b.installs-a.installs);
 return {start,end,before,prev,n,summary:{...metrics(people,start,end),...acquisition(people),...retention(activated)},previous:metrics(people,before,prev),daily,cohorts,hist,versions,upgrades,channels:breakdown('channel',sources),platforms:breakdown('os',systems),methods:breakdown('method',methods),week:week.active,month:month.active};
}
