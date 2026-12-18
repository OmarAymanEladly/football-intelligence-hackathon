/* The scoring engine and data adapter of the original Tacticly prototype, copied unchanged.
   Used only by engine.test.ts, to prove that the TypeScript version gives the same results. */
/* ==== ENGINE:START ==== */
/* =====================================================================
   LAYER 4 · ANALYTICAL CALCULATION  (pure functions, no DOM)
   Everything on every page comes from scoreLeague(dataset, config).
   ===================================================================== */

/* Metric dictionary. kind: per90 (count → per 90), rate (num/den %), diff90 ((a−b) per 90) */
const METRICS = {
  goals:{label:'Goals',kind:'per90',f:'goals',d:'Goals scored, penalties included'},
  xg:{label:'Expected goals (xG)',kind:'per90',f:'xg',d:'Sum of the scoring probability of every shot taken'},
  sot:{label:'Shots on target',kind:'per90',f:'sot',d:'Shots that would go in without a save, plus goals'},
  assists:{label:'Assists',kind:'per90',f:'assists',d:'Final pass before a goal'},
  xa:{label:'Expected assists (xA)',kind:'per90',f:'xa',d:'xG of the shots a player’s passes created'},
  keyPasses:{label:'Key passes',kind:'per90',f:'keyPasses',d:'Passes that led directly to a shot'},
  crossPct:{label:'Cross completion',kind:'rate',num:'crossesCompleted',den:'crosses',d:'Share of crosses that reached a team-mate'},
  dribbles:{label:'Successful dribbles',kind:'per90',f:'dribbles',d:'Opponents beaten with the ball'},
  boxTouches:{label:'Touches in the box',kind:'per90',f:'boxTouches',d:'Touches inside the opposition penalty area'},
  f3Passes:{label:'Final-third passes',kind:'per90',f:'f3Passes',d:'Completed passes into the final third'},
  progPasses:{label:'Progressive passes',kind:'per90',f:'progPasses',d:'Passes that move the ball clearly closer to goal'},
  progCarries:{label:'Progressive carries',kind:'per90',f:'progCarries',d:'Carries that move the ball clearly closer to goal'},
  passPct:{label:'Pass completion',kind:'rate',num:'passesCompleted',den:'passes',d:'Share of passes completed'},
  turnovers:{label:'Possession lost',kind:'per90',f:'turnovers',neg:true,d:'Dispossessions and miscontrols. Lower is better'},
  tackles:{label:'Tackles won',kind:'per90',f:'tackles',d:'Tackles that won the ball'},
  interceptions:{label:'Interceptions',kind:'per90',f:'interceptions',d:'Opposition passes cut out'},
  recoveries:{label:'Ball recoveries',kind:'per90',f:'recoveries',d:'Loose balls won back'},
  blocks:{label:'Blocks',kind:'per90',f:'blocks',d:'Shots and crosses blocked'},
  clearances:{label:'Clearances',kind:'per90',f:'clearances',d:'Balls cleared from danger'},
  aerialPct:{label:'Aerial duels won',kind:'rate',num:'aerialsWon',den:'aerials',d:'Share of aerial duels won'},
  duelPct:{label:'Ground duels won',kind:'rate',num:'duelsWon',den:'duels',d:'Share of ground duels won'},
  errors:{label:'Errors leading to shots',kind:'per90',f:'errors',neg:true,d:'Mistakes that led to an opposition shot. Lower is better'},
  savePct:{label:'Save percentage',kind:'rate',num:'saves',den:'sotFaced',d:'Share of on-target shots saved'},
  goalsPrevented:{label:'Goals prevented (PSxG − GA)',kind:'diff90',a:'psxg',b:'goalsConceded',d:'Derived: post-shot xG faced minus goals conceded. Negative means more conceded than the shots were worth'},
  crossesClaimed:{label:'Crosses claimed',kind:'per90',f:'crossesClaimed',d:'High balls caught or punched clear'},
  sweeper:{label:'Sweeper actions',kind:'per90',f:'sweeper',d:'Defensive actions outside the penalty area'},
  cleanSheets:{label:'Clean sheets',kind:'per90',f:'cleanSheets',d:'Matches finished without conceding while playing 60+ minutes'}
};

/* Team processes: a player's share of these is the raw material of the Team Contribution Score.
   ctx tells the opportunity adjustment which side of possession creates the chance to act. */
const PROCESSES = {
  finishing:{label:'Finishing',f:['xg'],ctx:'on',d:'xG'},
  creation:{label:'Chance creation',f:['xa'],ctx:'on',d:'xA'},
  progression:{label:'Ball progression',f:['progPasses','progCarries'],ctx:'on',d:'progressive passes and carries'},
  winning:{label:'Ball winning',f:['tackles','interceptions','recoveries'],ctx:'off',d:'tackles, interceptions and recoveries'},
  protection:{label:'Box protection',f:['blocks','clearances','aerialsWon'],ctx:'off',d:'blocks, clearances and aerials won'},
  shotstopping:{label:'Shot stopping',f:['saves'],ctx:'none',d:'saves'},
  command:{label:'Area command',f:['crossesClaimed','sweeper'],ctx:'off',d:'crosses claimed and sweeper actions'}
};
const MAP_PROCESSES=['finishing','creation','progression','winning','protection','shotstopping'];

/* Position configuration: the only place positional football judgement is encoded.
   slots = how many of this role a side normally starts, used to separate starters from cover. */
const POS = {
  GK:{name:'Goalkeepers',one:'goalkeeper',slots:1,xy:[8,50],
    why:'Judged on goals prevented against shot difficulty, not clean sheets, which belong to the whole defence.',
    ips:{goalsPrevented:.30,savePct:.22,crossesClaimed:.16,sweeper:.12,passPct:.10,errors:.10},
    tcs:{shotstopping:.65,command:.35},trad:['cleanSheets','savePct']},
  FB:{name:'Fullbacks / wingbacks',one:'fullback',slots:2,xy:[36,80],
    why:'A two-way job: carry the ball up the flank, supply the box, and still win the duel at the other end.',
    ips:{progCarries:.16,progPasses:.14,keyPasses:.14,xa:.14,crossPct:.08,tackles:.12,interceptions:.12,duelPct:.10},
    tcs:{progression:.35,creation:.30,winning:.35},trad:['assists','tackles']},
  CB:{name:'Central defenders',one:'central defender',slots:2,xy:[26,28],
    why:'Duel success and reading of play come first, then clean build-up. Clearance volume alone mostly reflects pressure.',
    ips:{duelPct:.18,aerialPct:.18,interceptions:.16,progPasses:.16,blocks:.12,clearances:.08,passPct:.06,errors:.06},
    tcs:{protection:.40,winning:.30,progression:.30},trad:['clearances','cleanSheets']},
  DM:{name:'Defensive midfielders',one:'defensive midfielder',slots:2,xy:[50,46],
    why:'Wins the ball back and starts the next attack. Almost none of it shows up in goals or assists.',
    ips:{recoveries:.20,interceptions:.20,progPasses:.20,tackles:.15,passPct:.15,turnovers:.10},
    tcs:{winning:.45,progression:.40,creation:.15},trad:['tackles','passPct']},
  AM:{name:'Attacking midfielders',one:'attacking midfielder',slots:1,xy:[70,74],
    why:'Measured by the quality of chances made, not by whether a team-mate finished them.',
    ips:{xa:.22,keyPasses:.16,progCarries:.14,f3Passes:.14,xg:.12,dribbles:.10,recoveries:.06,turnovers:.06},
    tcs:{creation:.50,progression:.30,finishing:.20},trad:['goals','assists']},
  FW:{name:'Strikers / wingers',one:'forward',slots:3,xy:[86,34],
    why:'Chance quality outweighs goals, which swing with finishing luck over one season.',
    ips:{xg:.24,xa:.16,goals:.12,sot:.12,dribbles:.12,keyPasses:.10,boxTouches:.08,recoveries:.06},
    tcs:{finishing:.50,creation:.30,progression:.20},trad:['goals','assists']}
};
const POS_KEYS=Object.keys(POS);

const DEFAULT_CFG={
  w:{ips:30,tcs:30,ris:40},
  ris:{participation:55,gap:30,standout:15},
  shareWeight:60,               // share vs opportunity-adjusted rate inside TCS
  k:300,                        // reliability shrinkage, in minutes
  elig:{mode:'share',value:40}, // % of own club's available minutes, or absolute minutes
  drop:null,                    // metric key left out (ablation test)
  padj:false                    // possession-adjust defensive actions inside IPS (PAdj)
};
/* Defensive counts scaled by the opponent's share of the ball: a deep-block side's defenders get more chances to act */
const PADJ=new Set(['tackles','interceptions','recoveries','blocks','clearances']);

/* Raw season counts. These can never be negative; the adapter rejects any that are. */
const RAW_PAIRS=[['goals','shots'],['sot','shots'],['passesCompleted','passes'],['crossesCompleted','crosses'],['aerialsWon','aerials'],['duelsWon','duels'],['saves','sotFaced']];
const num=v=>typeof v==='number'&&isFinite(v);
const mean=a=>a.reduce((s,x)=>s+x,0)/(a.length||1);
const sdev=a=>{const m=mean(a);return Math.sqrt(mean(a.map(x=>(x-m)**2)))};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

function metricValue(p,key){
  const m=METRICS[key],s=p.stats||{};
  if(!p.minutes) return null;
  if(m.kind==='per90') return num(s[m.f])?s[m.f]*90/p.minutes:null;
  if(m.kind==='rate') return num(s[m.num])&&num(s[m.den])&&s[m.den]>=5?100*s[m.num]/s[m.den]:null;
  if(m.kind==='diff90') return num(s[m.a])&&num(s[m.b])?(s[m.a]-s[m.b])*90/p.minutes:null;
  return null;
}
/* Player's share of a team process. Only fields present for BOTH player and team are summed. */
function processShare(p,t,key){
  let a=0,b=0,ok=false;
  for(const f of PROCESSES[key].f) if(num(p.stats?.[f])&&num(t.totals?.[f])){a+=p.stats[f];b+=t.totals[f];ok=true}
  return ok&&b>0?a/b:null;
}
function processRate(p,t,key){
  const P=PROCESSES[key];let a=0,ok=false;
  for(const f of P.f) if(num(p.stats?.[f])){a+=p.stats[f];ok=true}
  if(!ok||!p.minutes) return null;
  const poss=num(t.possession)?clamp(t.possession/100,.25,.75):.5;
  const adj=P.ctx==='off'?.5/(1-poss):P.ctx==='on'?.5/poss:1;
  return a*90/p.minutes*adj;
}
/* Mid-rank percentile of v within reference values */
function pctRank(v,ref,neg){
  if(!num(v)||ref.length<3) return null;
  let lo=0,eq=0;for(const r of ref){if(r<v)lo++;else if(r===v)eq++}
  const p=100*(lo+eq/2)/ref.length;return neg?100-p:p;
}
/* Weighted mean that re-weights over whatever is available and reports coverage. Missing is never zero. */
function weighted(parts){
  let s=0,w=0,all=0;for(const x of parts){all+=x.w;if(num(x.v)){s+=x.w*x.v;w+=x.w}}
  return {v:w>0?s/w:null,coverage:all?w/all:0};
}
function combine(c,w){return weighted([{w:w.ips,v:c.ips},{w:w.tcs,v:c.tcs},{w:w.ris,v:c.ris}]).v}

const byMinutes=(a,b)=>b.p.minutes-a.p.minutes||(a.id<b.id?-1:1),tieBreak=(a,b)=>(b.ris??0)-(a.ris??0)||byMinutes(a,b);

function scoreLeague(DS,cfg,opts={}){
  const T=Object.fromEntries(DS.teams.map(t=>[t.id,t]));
  const R={byId:{},ranks:{},leaders:{},cfg};
  const rows=DS.players.filter(p=>POS[p.position]&&T[p.teamId]).map(p=>{
    const t=T[p.teamId],availableShare=t.minutesAvailable?100*p.minutes/t.minutesAvailable:null;
    const eligible=opts.eligible?opts.eligible.has(p.id):
      cfg.elig.mode==='minutes'||availableShare==null?p.minutes>=(cfg.elig.mode==='minutes'?cfg.elig.value:900):availableShare>=cfg.elig.value;
    return R.byId[p.id]={p,t,id:p.id,pos:p.position,eligible,availableShare,metrics:{},shares:{},rates:{},parts:{}};
  });
  /* put a raw composite on the common ruler: shrink by minutes, then mean 50 / SD 18 within position */
  const ruler=(list,cohort,raw,out,shrink)=>{
    const ref=cohort.map(r=>r[raw]).filter(num);if(ref.length<3){list.forEach(r=>r[out]=null);return}
    const m=mean(ref),sh=r=>shrink&&num(r[raw])?m+(r[raw]-m)*r.p.minutes/(r.p.minutes+cfg.k||1):r[raw];
    const vals=cohort.map(sh).filter(num),m2=mean(vals),s=sdev(vals)||1;
    (R.rulers??={})[cohort[0].pos+out]={m,m2,s};
    list.forEach(r=>r[out]=num(r[raw])?clamp(50+18*(sh(r)-m2)/s,1,99):null);
  };
  for(const pos of POS_KEYS){
    const C=POS[pos],list=rows.filter(r=>r.pos===pos),cohort=list.filter(r=>r.eligible);
    const keys=Object.keys(C.ips);
    for(const k of new Set([...keys,...C.trad])){
      list.forEach(r=>{let v=metricValue(r.p,k);if(cfg.padj&&PADJ.has(k)&&num(v)){const poss=num(r.t.possession)?clamp(r.t.possession/100,.25,.75):.5;v=v*.5/(1-poss)}r.metrics[k]={v}});
      const ref=cohort.map(r=>r.metrics[k].v).filter(num);
      list.forEach(r=>r.metrics[k].pct=pctRank(r.metrics[k].v,ref,METRICS[k].neg));
    }
    list.forEach(r=>{const x=weighted(keys.filter(k=>k!==cfg.drop).map(k=>({w:C.ips[k],v:r.metrics[k].pct})));r.ipsRaw=x.v;r.coverage=x.coverage});
    ruler(list,cohort,'ipsRaw','ips',true);
    const tk=Object.keys(C.tcs);
    for(const k of Object.keys(PROCESSES)) list.forEach(r=>{r.shares[k]={v:processShare(r.p,r.t,k)};r.rates[k]={v:processRate(r.p,r.t,k)}});
    for(const k of tk) for(const g of ['shares','rates']){
      const ref=cohort.map(r=>r[g][k].v).filter(num);list.forEach(r=>r[g][k].pct=pctRank(r[g][k].v,ref));
    }
    list.forEach(r=>{
      r.shareScore=weighted(tk.map(k=>({w:C.tcs[k],v:r.shares[k].pct}))).v;
      r.rateScore=weighted(tk.map(k=>({w:C.tcs[k],v:r.rates[k].pct}))).v;
      r.tcsRaw=weighted([{w:cfg.shareWeight,v:r.shareScore},{w:100-cfg.shareWeight,v:r.rateScore}]).v;
      r.trad=0;
    });
    ruler(list,cohort,'tcsRaw','tcs',true);
    /* conventional view: season totals of the headline stats people usually quote */
    for(const k of C.trad){
      const tot=r=>METRICS[k].kind==='per90'?r.p.stats?.[METRICS[k].f]:r.metrics[k].v;
      const ref=cohort.map(tot).filter(num);list.forEach(r=>r.trad+=(pctRank(tot(r),ref)??50)/C.trad.length);
    }
  }
  /* team-relative pieces need every role's IPS first */
  const byTeam={};rows.forEach(r=>(byTeam[r.p.teamId]??=[]).push(r));
  const wmean=a=>{const w=a.reduce((s,r)=>s+r.p.minutes,0);return w?a.reduce((s,r)=>s+r.p.minutes*r.ips,0)/w:null};
  rows.forEach(r=>{
    const mates=byTeam[r.p.teamId].filter(x=>x!==r&&num(x.ips)&&x.p.minutes>=90);
    const role=byTeam[r.p.teamId].filter(x=>x.pos===r.pos).sort((a,b)=>b.p.minutes-a.p.minutes);
    const starters=new Set(role.slice(0,POS[r.pos].slots));
    r.cover=mates.filter(x=>x.pos===r.pos&&(!starters.has(r)||!starters.has(x)));
    r.coverIps=r.cover.length?wmean(r.cover):null;
    r.gap=num(r.ips)&&num(r.coverIps)?r.ips-r.coverIps:null;
    const tm=mates.length?wmean(mates):null;r.standout=num(r.ips)&&num(tm)?r.ips-tm:null;
    r.participation=num(r.p.participation?.adj)?r.p.participation.adj:null;
  });
  for(const pos of POS_KEYS){
    const list=rows.filter(r=>r.pos===pos),cohort=list.filter(r=>r.eligible);
    for(const k of ['participation','gap','standout']){
      const ref=cohort.map(r=>r[k]).filter(num);list.forEach(r=>r.parts[k]={v:r[k],pct:pctRank(r[k],ref)});
    }
    list.forEach(r=>{const x=weighted(['participation','gap','standout'].map(k=>({w:cfg.ris[k],v:r.parts[k].pct})));r.risRaw=x.v;r.risCoverage=x.coverage});
    ruler(list,cohort,'risRaw','ris',false);
    list.forEach(r=>r.cpis=combine(r,cfg.w));
    /* only the impact ranking may use RIS to split ties; the other lists must stay independent of it */
    const order=k=>cohort.filter(r=>num(r[k])).sort((a,b)=>b[k]-a[k]||(k==='cpis'?tieBreak(a,b):byMinutes(a,b)));
    for(const [k,name] of [['cpis','rank'],['ips','rankIps'],['tcs','rankTcs'],['ris','rankRis'],['trad','rankTrad']]) order(k).forEach((r,i)=>r[name]=i+1);
    R.ranks[pos]=order('cpis');R.leaders[pos]=R.ranks[pos][0]||null;
    R.ranks[pos].forEach(r=>{r.n=R.ranks[pos].length;const q=k=>100*(r.n-r[k]+.5)/r.n;r.percentile=Math.round(q('rank'));r.ipsPct=r.rankIps?q('rankIps'):null;r.tcsPct=r.rankTcs?q('rankTcs'):null;r.risPct=r.rankRis?q('rankRis'):null;r.gain=r.rankTrad&&r.rank?r.rankTrad-r.rank:null});
  }
  return R;
}
function spearman(a,b){
  const rk=v=>{const s=v.map((x,i)=>[x,i]).sort((p,q)=>p[0]-q[0]),o=[];for(let i=0;i<s.length;){let j=i;while(j<s.length&&s[j][0]===s[i][0])j++;for(let k=i;k<j;k++)o[s[k][1]]=(i+j-1)/2;i=j}return o};
  if(a.length<3) return null;const x=rk(a),y=rk(b),mx=mean(x),my=mean(y);let n=0,dx=0,dy=0;
  x.forEach((v,i)=>{n+=(v-mx)*(y[i]-my);dx+=(v-mx)**2;dy+=(y[i]-my)**2});return dx&&dy?n/Math.sqrt(dx*dy):null;
}
/* The 36 weight scenarios: every mix in steps of 10 points where each dimension has at least 10% and the three total 100% */
const WEIGHT_GRID=(()=>{const g=[];for(let a=10;a<=80;a+=10)for(let b=10;a+b<=90;b+=10)g.push({ips:a,tcs:b,ris:100-a-b});return g})();
function stability(cohort){
  const out={};cohort.forEach(r=>out[r.id]={top1:0,top3:0,best:999,worst:0});
  for(const w of WEIGHT_GRID) cohort.map(r=>[r.id,combine(r,w),r]).sort((a,b)=>b[1]-a[1]||tieBreak(a[2],b[2])).forEach(([id],i)=>{
    const o=out[id];if(i===0)o.top1++;if(i<3)o.top3++;o.best=Math.min(o.best,i+1);o.worst=Math.max(o.worst,i+1)});
  for(const o of Object.values(out)){o.top1=100*o.top1/WEIGHT_GRID.length;o.top3=100*o.top3/WEIGHT_GRID.length}
  return out;
}
/* ==== ENGINE:END ==== */

const POSITION_ALIASES={G:'GK',GKP:'GK',GOALKEEPER:'GK',LB:'FB',RB:'FB',LWB:'FB',RWB:'FB',WB:'FB',FULLBACK:'FB',DC:'CB',LCB:'CB',RCB:'CB',CD:'CB',CDM:'DM',DMC:'DM',CM:'DM',CAM:'AM',AMC:'AM',ST:'FW',CF:'FW',LW:'FW',RW:'FW',SS:'FW'};
const TIERS={
  A:{name:'Rich',d:'Event times and substitutions: genuine on-pitch comparison, match-resampling uncertainty'},
  B:{name:'Moderate',d:'Player-match and team-match records: participation measured per match, resampling uncertainty'},
  C:{name:'Limited',d:'Season totals only: shares, opportunity adjustment and replacement gap. No participation claims'}
};
const Adapter={
  normalise(raw){
    const ds=JSON.parse(JSON.stringify(raw)),errors=[],warnings=[];
    ds.meta={source:'unknown',label:'Unnamed dataset',...ds.meta};
    if(!Array.isArray(ds.teams)||!ds.teams.length) errors.push('teams is missing or empty');
    if(!Array.isArray(ds.players)||!ds.players.length) errors.push('players is missing or empty');
    if(errors.length) return {errors,warnings};
    const tid=new Set(),pid=new Set();
    ds.teams.forEach(t=>{if(!t.id||!t.name)errors.push('A team has no id or name');if(tid.has(t.id))errors.push('Duplicate team id '+t.id);tid.add(t.id);t.totals??={};t.colors??=['#97A2C4','#142044'];
      if(!num(t.minutesAvailable)) t.minutesAvailable=num(t.matches)?t.matches*90:null;
      if(!num(t.possession)) warnings.push(t.name+': no possession, opportunity adjustment uses 50%')});
    let badPos=0;
    ds.players.forEach(p=>{
      if(!p.id||!p.name) errors.push('A player has no id or name');if(pid.has(p.id))errors.push('Duplicate player id '+p.id);pid.add(p.id);
      if(!tid.has(p.teamId)) errors.push((p.name||p.id)+': unknown teamId '+p.teamId);
      const raw=String(p.position||'').toUpperCase();p.position=POS[raw]?raw:POSITION_ALIASES[raw]||null;if(!p.position)badPos++;
      p.stats??={};if(!num(p.minutes)){p.minutes=0;warnings.push(p.name+': minutes missing, treated as not eligible')}
    });
    if(badPos) warnings.push(badPos+' player(s) have no recognised position and are left out');
    /* Impossible raw values are set to missing, never hidden with an absolute value. Signed, derived metrics are calculated here, not imported. */
    const impossible=[];const bad=(p,k,why)=>{impossible.push(p.name+': '+k+' '+why);p.stats[k]=null};
    ds.players.forEach(p=>{for(const k in p.stats){const v=p.stats[k];if(v!=null&&!num(v))bad(p,k,'is not a number');else if(v<0)bad(p,k,'is negative ('+v+')')}
      RAW_PAIRS.forEach(([a,b])=>{if(num(p.stats[a])&&num(p.stats[b])&&p.stats[a]>p.stats[b])bad(p,a,'is larger than '+b)});
      if(p.minutes<0){impossible.push(p.name+': negative minutes');p.minutes=0}
      const t=ds.teams.find(x=>x.id===p.teamId);if(t&&num(t.minutesAvailable)&&p.minutes>t.minutesAvailable*1.1)warnings.push(p.name+': more minutes than the club played')});
    ds.teams.forEach(t=>{for(const k of ['xgFor','xgAgainst','gf','ga'])if(t[k]<0){impossible.push(t.name+': '+k+' is negative');t[k]=null}for(const k in t.totals)if(t.totals[k]<0){impossible.push(t.name+': total '+k+' is negative');t.totals[k]=undefined}if(num(t.possession)&&(t.possession<=0||t.possession>=100)){impossible.push(t.name+': possession outside 0 to 100');t.possession=null}});
    if(impossible.length)warnings.unshift(impossible.length+' impossible value(s) treated as missing: '+impossible.slice(0,3).join('; '));
    /* team totals can be derived if the pipeline did not send them */
    const fields=[...new Set(Object.values(PROCESSES).flatMap(p=>p.f))];
    ds.teams.forEach(t=>fields.forEach(f=>{if(t.totals[f]===undefined){const v=ds.players.filter(p=>p.teamId===t.id&&num(p.stats[f]));t.totals[f]=v.length?v.reduce((s,p)=>s+p.stats[f],0):null}}));
    const has=k=>ds.players.some(p=>num(p.participation?.[k]?.adj));
    ds.maxTier=has('segment')?'A':has('match')?'B':'C';
    ds.matches??=[];ds.playerMatches??={};ds.shots??=[];ds.validation??={};
    const cov={};for(const k in METRICS){const pos=POS_KEYS.filter(p=>k in POS[p].ips);if(!pos.length)continue;const a=ds.players.filter(p=>pos.includes(p.position)&&p.minutes>=450);cov[k]=a.length?a.filter(p=>num(metricValue(p,k))).length/a.length:0}
    /* shots without usable coordinates may still exist, but they can never switch the shot map on */
    ds.shots=ds.shots.filter(s=>Array.isArray(s)&&num(s[3])&&num(s[4])&&s[3]>=0&&s[3]<=105&&s[4]>=0&&s[4]<=68&&s[5]>=0&&s[5]<=1);
    return {ds,errors,warnings,impossible,coverage:cov};
  },
  /* A view of the dataset containing only what the given tier would really have */
  forTier(ds,tier){
    const key=tier==='A'?'segment':'match';
    return {...ds,shots:tier==='A'?ds.shots:[],matches:tier==='C'?[]:ds.matches,playerMatches:tier==='C'?{}:ds.playerMatches,
      players:ds.players.map(p=>({...p,participation:tier==='C'?null:p.participation?.[key]||null,draws:tier==='C'?null:p.bootstrap?.[key]||null}))};
  }
};

export { Adapter, DEFAULT_CFG, METRICS, POS, PROCESSES, WEIGHT_GRID, metricValue, scoreLeague, spearman, stability };
