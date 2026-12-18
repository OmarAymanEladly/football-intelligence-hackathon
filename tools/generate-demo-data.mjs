// Builds the Tacticly demonstration league: REAL 2025-26 clubs and players, SYNTHETIC performance data.
// Usage (from the repository root; the engine is read from the web prototype):
//   node tools/generate-demo-data.mjs prototype/index.html data/demo/demo-dataset.json 57 tools/recovery.json
//   node tools/generate-demo-data.mjs --recovery prototype/index.html tools/recovery.json [leagues=26]
// Identities come from demo-roster.json (sources are listed there). Every minute, goal, xG value and result below is
// drawn from a seeded random process. A player's simulated ability is random: it is not an opinion about that player.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
if(process.argv[2]==='--recovery'){ // how well does each ranking find the impact that was planted, over many leagues?
  const n=+(process.argv[5]||26),sum={},tmp=process.argv[4]+'.tmp';let wins=0;
  for(let i=1;i<=n;i++){execFileSync(process.execPath,[fileURLToPath(import.meta.url),process.argv[3],tmp,String(i),'-','quick']);const r=JSON.parse(fs.readFileSync(tmp)).validation.recoveryThisLeague;for(const k in r)sum[k]=(sum[k]||0)+r[k];if(r.cpis>r.trad)wins++}
  fs.unlinkSync(tmp);const recovery=Object.fromEntries(Object.entries(sum).map(([k,v])=>[k,Math.round(100*v/n)/100]));
  fs.writeFileSync(process.argv[4],JSON.stringify({recovery,recoveryLeagues:n,recoveryWins:wins}));console.log(recovery,wins+'/'+n);process.exit()}
const QUICK=process.argv[6]==='quick';
const src=fs.readFileSync(process.argv[2],'utf8');
const eng=src.slice(src.indexOf('/* ==== ENGINE:START ==== */'),src.indexOf('/* ==== ENGINE:END ==== */'));
const {scoreLeague,DEFAULT_CFG,POS_KEYS,spearman}=new Function(eng+';return {scoreLeague,DEFAULT_CFG,POS_KEYS,spearman}')();
let seed=+(process.argv[4]||1);
const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const N=(m=0,s=1)=>m+s*Math.sqrt(-2*Math.log(1-rnd()))*Math.cos(2*Math.PI*rnd());
const Poi=l=>{if(l>30)return Math.max(0,Math.round(N(l,Math.sqrt(l))));const L=Math.exp(-l);let k=0,p=1;do{k++;p*=rnd()}while(p>L);return k-1};
const Bin=(n,p)=>{let c=0;for(let i=0;i<n;i++)if(rnd()<p)c++;return c};
const pick=(a,w)=>{let s=w.reduce((x,y)=>x+y,0)*rnd();for(let i=0;i<a.length;i++){s-=w[i];if(s<=0)return a[i]}return a[a.length-1]};
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=rnd()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const r1=x=>Math.round(x*10)/10,r2=x=>Math.round(x*100)/100,cl=(x,a,b)=>Math.max(a,Math.min(b,x));

const ROSTER=JSON.parse(fs.readFileSync(new URL('./demo-roster.json',import.meta.url),'utf8'));
// Simulated club strength follows the real finishing order, so the demo table is plausible.
const STR=[.6,.5,.45,.25,.15,.05,-.05,-.1,-.15,-.2];
const clubs=ROSTER.clubs.map((c,i)=>[c.id,c.name,c.colors[0],c.colors[1],STR[i]]);
const SQUAD={GK:2,FB:4,CB:4,DM:4,AM:3,FW:5},SLOTS={GK:1,FB:2,CB:2,DM:2,AM:1,FW:3};
const ON=['dribbles','boxTouches','f3Passes','progPasses','progCarries','crosses','passes','turnovers'],OFF=['tackles','interceptions','recoveries','blocks','clearances','duels','aerials','crossesClaimed','sweeper'];
const BASE={passes:[28,45,55,58,45,28],crosses:[0,3.6,.1,.3,2,1.8],dribbles:[0,.9,.2,.6,1.6,1.9],boxTouches:[0,.9,.5,.5,2.6,4.6],f3Passes:[.3,6,2,6,9,5],progPasses:[.5,4.5,3.6,5.5,5,2],progCarries:[0,2.6,.9,1.4,3,2.6],turnovers:[.3,1.6,.7,1.4,2.4,2.6],tackles:[0,2.2,1.5,2.6,1.1,.7],interceptions:[.1,1.5,1.7,1.7,.6,.4],recoveries:[1,4.6,4.5,6.5,3.6,2.2],blocks:[0,.8,1.3,.8,.3,.1],clearances:[.8,2.4,4.6,1.5,.4,.3],aerials:[.1,2,4,2.2,1,2.8],duels:[.2,6,5,7,6.5,7],errors:[.1,.06,.08,.06,.05,.03],crossesClaimed:[1.3,0,0,0,0,0],sweeper:[.9,0,0,0,0,0]};
const RATE={passPct:[.7,.78,.86,.87,.8,.74],crossPct:[0,.26,.2,.24,.28,.24],aerialPct:[.9,.48,.6,.52,.4,.42],duelPct:[.6,.52,.58,.53,.47,.44]};
const SHW=[0,.5,.5,.6,1.8,2.6],ASW=[.04,1.3,.25,.8,2.4,1.5];
const GKONLY=['saves','sotFaced','psxg','goalsConceded','crossesClaimed','sweeper'];
const P=[];
const teams=clubs.map(([id,name,c1,c2,str],i)=>({id,name,c1,c2,str,i,poss:cl(50+str*16+N(0,1.5),38,62)}));
teams.forEach(t=>{const real=ROSTER.clubs[t.i].players;
  POS_KEYS.forEach((pos,pi)=>{for(let j=0;j<SQUAD[pos];j++){
    const who=real.filter(q=>q.position===pos)[j];
    const starter=j<SLOTS[pos],tal=N(starter?.35:-.45,.85)+t.str*.5;
    const sk={};[...Object.keys(BASE),...Object.keys(RATE),'shoot','create','finish','stop'].forEach(k=>sk[k]=.65*tal+N(0,.75));
    P.push({id:t.id+String(P.filter(q=>q.t===t).length+1).padStart(2,'0'),name:who.name,basis:who.roleBasis,t,pos,pi,tal,sk,tau:.10*tal+N(0,.17),sel:(starter?3.2:1)*Math.exp(.25*tal),out:new Set()});
  }})});
// absences give the with/without comparison something to work with
P.forEach(p=>{let n=rnd()<.65?1:2;while(n--){const s=1+(rnd()*24|0),l=1+(rnd()*5|0);for(let k=s;k<s+l;k++)p.out.add(k)}});

// schedule: double round robin, then a championship / relegation split like the real two-phase format
const rr=(list,dbl,phase)=>{let a=[...list];if(a.length%2)a.push(null);const n=a.length,rounds=[];
  for(let r=0;r<n-1;r++){const x=[];for(let i=0;i<n/2;i++){const h=a[i],w=a[n-1-i];x.push((r+i)%2?[h,w]:[w,h])}rounds.push(x);a=[a[0],a[n-1],...a.slice(1,n-1)]}
  const all=dbl?[...rounds,...rounds.map(r=>r.map(([h,w])=>[w,h]))]:rounds;return all.map(r=>r.filter(([h,w])=>h&&w).map(([h,w])=>({h,w,phase})))};
const matches=[],segs=[],pm=[];let nShots=0;
const tab=Object.fromEntries(teams.map(t=>[t.id,{w:0,d:0,l:0,gf:0,ga:0,pts:0}]));
function lineup(t,round){const xi=[],bench=[];POS_KEYS.forEach(pos=>{
  let c=P.filter(p=>p.t===t&&p.pos===pos&&!p.out.has(round));if(c.length<SLOTS[pos])c=P.filter(p=>p.t===t&&p.pos===pos);
  for(let s=0;s<SLOTS[pos];s++){const k=pick(c,c.map(p=>Math.pow(p.sel,pos==='GK'?3.2:1.9)));xi.push(k);c=c.filter(x=>x!==k)}bench.push(...c)});return{xi,bench}}
function play(h,w,phase,round){
  const M={i:matches.length,md:round,phase,h:h.id,w:w.id,hg:0,ag:0,hx:0,ax:0};matches.push(M);
  const side=[h,w].map(t=>{const{xi,bench}=lineup(t,round),iv=new Map(xi.map(p=>[p,[0,90]]));let subs=3+(rnd()*2|0),b=[...bench];
    while(subs--){const m=52+(rnd()*36|0),c=xi.filter(p=>p.pos!=='GK'&&iv.get(p)[1]===90&&b.some(x=>x.pos===p.pos));if(!c.length)break;
      const o=c[rnd()*c.length|0],n=b.find(x=>x.pos===o.pos);iv.get(o)[1]=m;iv.set(n,[m,90]);b=b.filter(x=>x!==n)}return{t,iv}});
  const cuts=[...new Set([0,90,...side.flatMap(s=>[...s.iv.values()].flat())])].sort((a,b)=>a-b);
  const row=new Map();side.forEach((s,si)=>s.iv.forEach((v,p)=>row.set(p,{p,mi:M.i,si,min:v[1]-v[0],st:v[0]===0?1:0,s:{goals:0,assists:0,xg:0,xa:0,shots:0,sot:0,keyPasses:0,saves:0,sotFaced:0,psxg:0,goalsConceded:0}})));
  const possH=cl(50+(h.poss-w.poss)*.8+N(0,4),28,72);
  for(let c=0;c<cuts.length-1;c++){const a=cuts[c],b=cuts[c+1],d=b-a,on=side.map(s=>[...s.iv].filter(([,v])=>v[0]<=a&&v[1]>=b).map(x=>x[0]));
    const S=(h.str-w.str)*.75+.22+on[0].reduce((x,p)=>x+p.tau,0)-on[1].reduce((x,p)=>x+p.tau,0);const xg=[0,0];
    [0,1].forEach(si=>{const lam=cl(.95+(si?-S:S)/2,.25,2.8);let n=Poi(lam/.105*d/90);while(n--){
      const q=cl(-Math.log(1-rnd())*.1+.015,.015,.82),sh=pick(on[si],on[si].map(p=>SHW[p.pi]*Math.exp(.3*p.sk.shoot)+1e-6));
      const mates=on[si].filter(p=>p!==sh),as=rnd()<.76?pick(mates,mates.map(p=>ASW[p.pi]*Math.exp(.32*p.sk.create))):null;
      const gk=on[1-si].find(p=>p.pos==='GK'),pot=cl(.3+q*.9,.3,.95),ot=rnd()<pot;let ps=0,g=false;
      if(ot){ps=cl(q/pot*Math.exp(N(0,.35)+.06*sh.sk.finish),.02,.97);g=rnd()<cl(ps*(1-.13*(gk?.sk.stop||0)),.01,.98)}
      const R=row.get(sh).s;R.shots++;R.xg+=q;xg[si]+=q;if(ot)R.sot++;if(g)R.goals++;
      if(as){const A=row.get(as).s;A.keyPasses++;A.xa+=q;if(g)A.assists++}
      if(ot&&gk){const G=row.get(gk).s;G.sotFaced++;G.psxg+=ps;if(g)G.goalsConceded++;else G.saves++}
      if(g){if(si)M.ag++;else M.hg++}
      nShots++;
    }});M.hx+=xg[0];M.ax+=xg[1];segs.push({mi:M.i,d,on,h,w,y:(xg[0]-xg[1])*90/d});
  }
  row.forEach(r=>{const own=(r.si?100-possH:possH)/100,s=r.s,p=r.p,e=r.min/90;
    for(const k in BASE){const ctx=ON.includes(k)?own/.5:OFF.includes(k)?(1-own)/.5:1;s[k]=Poi(BASE[k][p.pi]*e*ctx*Math.exp(.17*p.sk[k]*(k==='turnovers'||k==='errors'?-1:1)))}
    const b=(n,k,sc)=>Bin(n,cl(RATE[k][p.pi]+sc*p.sk[k],.02,.97));
    s.passesCompleted=b(s.passes,'passPct',.022);s.crossesCompleted=b(s.crosses,'crossPct',.035);s.aerialsWon=b(s.aerials,'aerialPct',.05);s.duelsWon=b(s.duels,'duelPct',.04);
    s.cleanSheets=r.min>=60&&(r.si?M.hg:M.ag)===0?1:0;pm.push(r)});
  const f=(t,a,b)=>{const x=tab[t.id];x.gf+=a;x.ga+=b;if(a>b){x.w++;x.pts+=3}else if(a<b)x.l++;else{x.d++;x.pts++}};f(h,M.hg,M.ag);f(w,M.ag,M.hg);
}
let md=0;
rr(teams,true,'regular').forEach(r=>{md++;r.forEach(g=>play(g.h,g.w,g.phase,md))});
// phase two uses the real split: the seven championship clubs, then the three from the relegation group
const top=teams.filter((t,i)=>ROSTER.clubs[i].official.group==='championship'),bot=teams.filter(t=>!top.includes(t));
rr(top,false,'championship').forEach((r,i)=>r.forEach(g=>play(g.h,g.w,g.phase,md+i+1)));
rr(bot,false,'relegation').forEach((r,i)=>r.forEach(g=>play(g.h,g.w,g.phase,md+i+1)));

// ---- the part the Python pipeline replaces: aggregate, adjusted participation, bootstrap ----
const idx=new Map(P.map((p,i)=>[p,i])),tidx=new Map(teams.map((t,i)=>[t,i])),K=P.length+teams.length+1;
// Weighted ridge. Clubs are almost unpenalised, so each player is measured relative to their own club.
function ridge(obs,lam){
  const A=Array.from({length:K},()=>new Float64Array(K)),b=new Float64Array(K);
  for(const o of obs){if(!o.w)continue;for(const[i,v]of o.x){b[i]+=o.w*v*o.y;for(const[j,u]of o.x)A[i][j]+=o.w*v*u}}
  for(let i=0;i<K;i++)A[i][i]+=i<P.length?lam:i<K-1?30:5;
  for(let i=0;i<K;i++)for(let j=0;j<=i;j++){let s=A[i][j];for(let k=0;k<j;k++)s-=A[i][k]*A[j][k];A[i][j]=i===j?Math.sqrt(s):s/A[j][j]}
  const z=new Float64Array(K);for(let i=0;i<K;i++){let s=b[i];for(let k=0;k<i;k++)s-=A[i][k]*z[k];z[i]=s/A[i][i]}
  for(let i=K-1;i>=0;i--){let s=z[i];for(let k=i+1;k<K;k++)s-=A[k][i]*z[k];z[i]=s/A[i][i]}return z}
const tc=t=>P.length+tidx.get(t),tById=Object.fromEntries(teams.map(t=>[t.id,t]));
const obsA=segs.map(s=>({mi:s.mi,w0:s.d,y:s.y,x:[...s.on[0].map(p=>[idx.get(p),1]),...s.on[1].map(p=>[idx.get(p),-1]),[tc(s.h),1],[tc(s.w),-1],[K-1,1]]}));
const obsB=matches.map(m=>({mi:m.i,w0:90,y:m.hx-m.ax,x:[...pm.filter(r=>r.mi===m.i).map(r=>[idx.get(r.p),(r.si?-1:1)*r.min/90]),[tc(tById[m.h]),1],[tc(tById[m.w]),-1],[K-1,1]]}));
const fit=(obs,w)=>ridge(obs.map(o=>({...o,w:o.w0*(w?w[o.mi]:1)})),900);
function aggregate(w,keep=()=>true){
  const pl=P.map(p=>({id:p.id,teamId:p.t.id,position:p.pos,minutes:0,apps:0,starts:0,stats:{}}));
  const tm=teams.map(t=>({id:t.id,matches:0,minutesAvailable:0,possession:t.poss,totals:{}}));
  matches.forEach(m=>{const c=w?w[m.i]:1;if(!c||!keep(m))return;[m.h,m.w].forEach(id=>{const t=tm.find(x=>x.id===id);t.matches+=c;t.minutesAvailable+=90*c})});
  pm.forEach(r=>{const c=w?w[r.mi]:1;if(!c||!keep(matches[r.mi]))return;const q=pl[idx.get(r.p)],t=tm[tidx.get(r.p.t)];q.minutes+=c*r.min;q.apps+=c;q.starts+=c*r.st;
    for(const k in r.s){if(r.p.pos!=='GK'&&GKONLY.includes(k))continue;q.stats[k]=(q.stats[k]||0)+c*r.s[k];t.totals[k]=(t.totals[k]||0)+c*r.s[k]}});
  // deliberate gaps, so the interface is seen handling missing data
  pl.forEach(q=>{if(q.teamId==='SMO')q.stats.progCarries=null;if(q.teamId==='NBE'&&q.position==='GK')q.stats.psxg=null});tm.find(t=>t.id==='SMO').totals.progCarries=null;
  return{players:pl,teams:tm}}
const cA=fit(obsA),cB=fit(obsB),full=aggregate();
const withPart=(d,c)=>({...d,players:d.players.map((p,i)=>({...p,participation:{adj:c[i]}}))});
const R=scoreLeague(withPart(full,cA),DEFAULT_CFG),E=Object.values(R.byId).filter(r=>r.eligible).map(r=>r.id),elig=new Set(E);
const NB=QUICK?2:60,boot={},sA=P.map(()=>[]),sB=P.map(()=>[]);
for(let b=0;b<NB;b++){const w=new Array(matches.length).fill(0);matches.forEach(()=>w[rnd()*matches.length|0]++);const ag=aggregate(w);
  for(const[key,obs,acc]of[['segment',obsA,sA],['match',obsB,sB]]){const c=fit(obs,w);P.forEach((p,i)=>acc[i].push(c[i]));const Q=scoreLeague(withPart(ag,c),DEFAULT_CFG,{eligible:elig});
    elig.forEach(id=>{const r=Q.byId[id],o=((boot[id]??={})[key]??={ips:[],tcs:[],ris:[]});for(const k of['ips','tcs','ris'])o[k].push(Math.round(r[k]??50))})}}
const sd=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)};
const raw=P.map(()=>({on:0,off:0,onM:0,offM:0,wp:0,wn:0,op:0,onn:0}));
segs.forEach(s=>[0,1].forEach(si=>{const t=si?s.w:s.h,y=(si?-1:1)*s.y*s.d/90,on=new Set(s.on[si]);P.forEach((p,i)=>{if(p.t!==t)return;if(on.has(p)){raw[i].on+=y;raw[i].onM+=s.d}else{raw[i].off+=y;raw[i].offM+=s.d}})}));
const played=new Map(pm.map(r=>[r.p.id+'|'+r.mi,r]));
matches.forEach(m=>P.forEach((p,i)=>{const h=p.t.id===m.h;if(!h&&p.t.id!==m.w)return;const a=h?m.hg:m.ag,b=h?m.ag:m.hg,pts=a>b?3:a===b?1:0,r=played.get(p.id+'|'+m.i);if(r&&r.min>=45){raw[i].wp+=pts;raw[i].wn++}else{raw[i].op+=pts;raw[i].onn++}}));
// match index: position-specific action value, as a percentile among same-role appearances of 20+ minutes
const IW={GK:{saves:1,goalsConceded:-1.5,psxg:1.4,crossesClaimed:.4,sweeper:.3,errors:-2},FB:{progCarries:.35,progPasses:.25,keyPasses:.7,xa:4,tackles:.6,interceptions:.6,assists:1.5,errors:-2},CB:{interceptions:.7,blocks:.6,aerialsWon:.4,duelsWon:.4,progPasses:.25,clearances:.12,errors:-2.5},DM:{recoveries:.35,interceptions:.7,tackles:.6,progPasses:.3,turnovers:-.4,keyPasses:.5},AM:{xa:5,keyPasses:.6,goals:2,assists:1.5,progCarries:.3,dribbles:.3,turnovers:-.3},FW:{xg:3.5,goals:2,assists:1.5,xa:3,dribbles:.3,sot:.4,turnovers:-.2}};
pm.forEach(r=>{r.v=Object.entries(IW[r.p.pos]).reduce((s,[k,w])=>s+w*(r.s[k]||0),0)});
POS_KEYS.forEach(pos=>{const a=pm.filter(r=>r.p.pos===pos),ref=a.filter(r=>r.min>=20).map(r=>r.v);a.forEach(r=>r.ix=Math.round(cl(100*(ref.filter(x=>x<r.v).length+.5)/ref.length,1,99)))});
// validation summaries: average within-position Spearman correlation
const sp=(f,g)=>r2(POS_KEYS.map(pos=>{const a=E.filter(id=>R.byId[id].pos===pos);return spearman(a.map(f),a.map(g))}).reduce((x,y)=>x+y,0)/6);
const H=[1,2].map(h=>scoreLeague(aggregate(null,m=>h===1?m.md<=12:m.md>12),DEFAULT_CFG,{eligible:elig}));
const tau=Object.fromEntries(P.map(p=>[p.id,p.tau]));
const validation={bootstrapDraws:NB,
  splitHalf:{ips:sp(i=>H[0].byId[i].ips??50,i=>H[1].byId[i].ips??50),tcs:sp(i=>H[0].byId[i].tcs??50,i=>H[1].byId[i].tcs??50)},
  recoveryThisLeague:Object.fromEntries(['trad','ips','tcs','ris','cpis'].map(k=>[k,sp(i=>R.byId[i][k],i=>tau[i])])),
  componentCorrelation:{ips_tcs:sp(i=>R.byId[i].ips,i=>R.byId[i].tcs),ips_ris:sp(i=>R.byId[i].ips,i=>R.byId[i].ris),tcs_ris:sp(i=>R.byId[i].tcs,i=>R.byId[i].ris)}};
if(process.argv[5]&&process.argv[5]!=='-')Object.assign(validation,JSON.parse(fs.readFileSync(process.argv[5],'utf8')));
const rnd2=o=>{const x={};for(const k in o)x[k]=o[k]==null?null:r2(o[k]);return x};
const ds={meta:{schemaVersion:'1.0',source:'synthetic',label:'Demonstration league: real identities, synthetic statistics',realIdentities:true,competition:'Egyptian Premier League (top ten finishers)',season:'2025–26',tier:'A',
  notice:'DEMO MODE — Real player identities with synthetic performance data. Rankings do not represent actual player performance.',
  format:'Synthetic schedule: 18 rounds, then the seven championship clubs play each other once and so do the other three',capabilities:{shotLocations:false,touchLocations:false,passEvents:false},seed:+(process.argv[4]||1)},
 teams:full.teams.map((t,i)=>{const x=tab[t.id],c=teams[i],ms=matches.filter(m=>m.h===t.id||m.w===t.id);
  return{id:t.id,name:c.name,colors:[c.c1,c.c2],matches:t.matches,minutesAvailable:t.minutesAvailable,possession:r1(t.possession),points:x.pts,w:x.w,d:x.d,l:x.l,gf:x.gf,ga:x.ga,xgFor:r1(ms.reduce((s,m)=>s+(m.h===t.id?m.hx:m.ax),0)),xgAgainst:r1(ms.reduce((s,m)=>s+(m.h===t.id?m.ax:m.hx),0)),official:ROSTER.clubs[i].official,totals:rnd2(t.totals)}}),
 players:full.players.map((q,i)=>{const p=P[i],w=raw[i];
  return{id:p.id,name:p.name,teamId:p.t.id,position:p.pos,roleBasis:p.basis,apps:q.apps,starts:q.starts,minutes:q.minutes,stats:rnd2(q.stats),
   participation:q.minutes?{segment:{adj:r2(cA[i]),se:r2(sd(sA[i])),onXgd90:w.onM?r2(w.on*90/w.onM):null,offXgd90:w.offM>=90?r2(w.off*90/w.offM):null,onMin:w.onM,offMin:w.offM},
    match:{adj:r2(cB[i]),se:r2(sd(sB[i])),withPpg:w.wn?r2(w.wp/w.wn):null,withoutPpg:w.onn?r2(w.op/w.onn):null,nWith:w.wn,nWithout:w.onn}}:null,
   ...(boot[p.id]?{bootstrap:boot[p.id]}:{})}}),
 matches:matches.map(m=>({id:'m'+m.i,md:m.md,phase:m.phase,home:m.h,away:m.w,hg:m.hg,ag:m.ag,hxg:r2(m.hx),axg:r2(m.ax)})),
 playerMatches:Object.fromEntries(P.map(p=>[p.id,pm.filter(r=>r.p===p).map(r=>[r.mi,r.min,r.ix,r.s.goals,r.s.assists])])),
 shots:[],validation};

// ---- validation gate: the file is not written if any of these fail ----
const bad=[],chk=(ok,m)=>{if(!ok)bad.push(m)},RAW=/./;
ds.players.forEach(p=>{const t=ds.teams.find(x=>x.id===p.teamId),s=p.stats;
  for(const k in s)if(RAW.test(k)&&s[k]!=null)chk(s[k]>=0&&Number.isFinite(s[k]),p.name+' '+k+' = '+s[k]);
  [['goals','shots'],['sot','shots'],['goals','sot'],['passesCompleted','passes'],['crossesCompleted','crosses'],['aerialsWon','aerials'],['duelsWon','duels'],['saves','sotFaced'],['assists','keyPasses']].forEach(([x,y])=>{if(s[x]!=null&&s[y]!=null)chk(s[x]<=s[y],p.name+' '+x+' > '+y)});
  if(s.xg!=null)chk(s.xg<=s.shots,p.name+' xG above one per shot');
  chk(p.minutes<=t.minutesAvailable&&p.minutes>=0,p.name+' minutes');chk(p.starts<=p.apps&&p.apps<=t.matches,p.name+' appearances');
  for(const k in s)if(s[k]!=null&&t.totals[k]!=null)chk(s[k]<=t.totals[k]+.011,p.name+' exceeds club total '+k)});
ds.teams.forEach(t=>{const q=ds.players.filter(p=>p.teamId===t.id),sum=k=>q.reduce((x,p)=>x+(p.stats[k]||0),0);
  chk(sum('goals')===t.gf,t.name+' goals do not add up');chk(Math.abs(sum('xg')-t.xgFor)<.2,t.name+' xG does not add up');chk(sum('goalsConceded')===t.ga,t.name+' conceded does not add up');
  chk(t.xgFor>=0&&t.xgAgainst>=0&&t.possession>0&&t.possession<100,t.name+' ranges');chk(q.reduce((x,p)=>x+p.minutes,0)===t.minutesAvailable*11,t.name+' minutes do not equal 11 per match')});
ds.matches.forEach(m=>chk(m.hxg>=0&&m.axg>=0&&m.hg>=0&&m.ag>=0,m.id+' negative value'));
Object.values(ds.playerMatches).flat().forEach(m=>chk(m[1]>=0&&m[1]<=90&&m[2]>=0&&m[2]<=100,'match row out of range'));
if(bad.length){console.error('REJECTED',bad.length,bad.slice(0,20));process.exit(1)}
fs.writeFileSync(process.argv[3],JSON.stringify(ds));
if(QUICK)console.log('seed',process.argv[4],POS_KEYS.map(k=>{const l=R.leaders[k];return k+':'+l.p.teamId+' '+l.cpis.toFixed(0)+' t'+l.rankTrad+' i'+l.rankIps+'/'+l.n}).join(' | '),JSON.stringify(validation.recoveryThisLeague));
else{console.log('KB',fs.statSync(process.argv[3]).size/1024|0,'matches',matches.length,'shots',nShots,'goals',matches.reduce((s,m)=>s+m.hg+m.ag,0),'eligible',elig.size,JSON.stringify(validation));
console.table(ds.teams.map(t=>({t:t.id,m:t.matches,pts:t.points,gf:t.gf,ga:t.ga,xgf:t.xgFor,xga:t.xgAgainst,poss:t.possession,real:t.official.position})));
POS_KEYS.forEach(k=>console.log(k,R.ranks[k].length,R.ranks[k].slice(0,4).map(r=>`${P.find(p=>p.id===r.id).name}/${r.p.teamId} ${r.cpis.toFixed(1)} [${r.ips|0},${r.tcs|0},${r.ris|0}] t#${r.rankTrad} gap ${r.gap?.toFixed(0)} adj ${r.participation.toFixed(2)} min ${r.p.minutes}`).join(' || ')))}
