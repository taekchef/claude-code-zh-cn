import {shift} from './events.mjs';
export function simulate(end='2026-12-17'){
 let seed=875123;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const pick=weights=>{const t=rand();let p=0;for(const [x,wt] of weights){p+=wt;if(t<p)return x}return weights.at(-1)[0]};
 const data=[];let id=0;
 for(let i=-89;i<=0;i++){
   const d=shift(end,i),dow=new Date(d).getUTCDay();
   const num=Math.round((12+i*.073+(i===-17?13:0)+(i===-6?9:0)+rand()*6)*([0,6].includes(dow)?.72:1));
   for(let j=0;j<num;j++){
     id++;const channel=pick([['readme',.41],['web',.25],['community',.18],['partner',.06],['unknown',.1]]);
     const os=pick([['mac',.43],['win',.31],['linux',.17],['wsl',.09]]);
     const method=pick([[os==='win'?'powershell':'bash',.74],['market',.18],['manual',.08]]);
     const newi=rand()<.86;
     const base={subject:'sample-'+id,channel:newi?(method==='market'?'market':channel):'unknown',os,method};
     const first=rand()<({readme:.8,web:.85,community:.62,partner:.65,unknown:.54}[channel])?pick([[0,.72],[1,.18],[2,.06],[5,.04]]):999;
     const heavy=rand()<.29, chance=(heavy?.7:.31)*(channel==='web'?1.1:channel==='community'?.7:1),life=rand()<.27?3+rand()*10:95;
     for(let k=0;k<=-i;k++){
      const day=shift(d,k),wk=[0,6].includes(new Date(day).getUTCDay());
      const active=k===first||k>first&&k<life&&rand()<chance*Math.exp(-k/75)*(wk?.66:1);
      if(!active&&k!==0&&rand()>.022)continue;
      const ready=rand()>.09,fail=rand()<(os==='win'?.06:.019);
      const sessions=active?1+Math.floor(rand()*(heavy?5:2)):0;
      if(!active&&!ready&&!fail&&!(newi&&k===0))continue;
      const gap=active&&rand()<.007;
      const version=i+k<-44?'2.27.2':(i+k<-12||id%7===0?'2.29.0':'2.30.0');
      const prior=data.at(-1), upgraded=prior?.subject===base.subject&&prior.version!==version;
      const route=upgraded&&method!=='manual'?{upgrade:method,upgrade_channel:method==='market'?'market':channel}:{};
      data.push({...base,...route,day,rev:1,version,fresh:+(newi&&k===0),first_active:+(k===first),active:+active,ready:+ready,fallback:+fail,sessions:gap?0:sessions,sid_gap:+gap});
     }
   }
 }return data.sort((a,b)=>a.day.localeCompare(b.day));
}
