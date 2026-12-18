import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { mean, METRICS, num, POS, PROCESSES, spearman, WEIGHT_GRID, type PlayerMatch, type Row, type Weights } from '../engine/index.ts';
import { Panel, RangeBar, Rosette } from '../components/charts.tsx';
import { Avatar, Bar, CheckList, Crest, css, Evi, EvList, Legend, LimList, Mb, Un, WhyClass } from '../components/ui.tsx';
import { anatomyItems } from '../model/anatomy.ts';
import { moduleOn } from '../model/checks.ts';
import { useWidth } from '../components/screen.ts';
import { classify, clsDef } from '../model/classify.ts';
import { inCompare, toggleCompare } from '../model/compare.ts';
import { explain } from '../model/explain.ts';
import { adjNote, fmt, lc, mval, ord, pc, plural, sgn } from '../model/format.ts';
import { DIM, DIMS, evidence, lowMetric, noCover, sur, topMetrics, typicalShare } from '../model/players.ts';
import { cohort, cur, isDemo, normW, P, resampleFreq, S, stab, teamOf, tier, view } from '../model/store.ts';

function teamXgd(r: Row, mi: number) { const m = view().matches[mi]; return m ? (m.home === r.p.teamId ? m.hxg - m.axg : m.axg - m.hxg) : null; }
function matchLabel(r: Row, mi: number) {
  const m = view().matches[mi];
  if (!m) return '';
  const h = m.home === r.p.teamId, o = teamOf(h ? m.away : m.home);
  return `${isDemo() ? 'Simulated round' : 'Round'} ${m.md} ${h ? 'v' : 'at'} ${o?.name ?? 'unknown club'}, ${h ? m.hg : m.ag}–${h ? m.ag : m.hg}`;
}
const rowsOf = (r: Row): PlayerMatch[] => Object.hasOwn(view().playerMatches, r.id) ? view().playerMatches[r.id] : [];

export function Player({ id }: { id: string }) {
  const r = P(id);
  if (!r) return <><h1>Player not found</h1><div style={{ marginTop: 20 }}><Un>This player is not in the current dataset. <Link to="/rankings/GK">Browse rankings</Link></Un></div></>;
  const p = r.p, c = POS[r.pos], w = normW(S.cfg.w), added = inCompare(id), scored = r.eligible && num(r.cpis), e = scored ? explain(r) : null, k = classify(r);
  const facts = [p.roleBasis === 'assumed' && 'Detailed role assumed for this demo', num(p.age) && `Age ${p.age}`, p.foot && `${p.foot}-footed`, num(p.apps) && plural(p.apps, 'appearance'), num(p.starts) && plural(p.starts, 'start'), `${fmt(p.minutes)} minutes (${fmt(r.availableShare)}% of the club’s)`].filter(Boolean);
  const head = <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0,1fr) minmax(230px,300px)', gap: 28, alignItems: 'center' }} id="phead"><div className="duo"><Avatar r={r} size={132} />{scored ? <Rosette r={r} size={168} full /> : null}</div>
    <div><h1 style={{ fontSize: 'clamp(28px,3.2vw,42px)' }}>{p.name}</h1><p className="row w muted" style={{ marginTop: 10, gap: 8 }}><Link className="row" style={{ gap: 8 }} to={`/clubs/${p.teamId}`}><Crest t={r.t} size={26} /> {r.t.name}</Link><span className="tag">{c.one}</span>{scored ? <Link className="tag" to="/discover" data-tip={clsDef(k.id)}>{k.n}</Link> : null}{isDemo() ? <span className="tag demo">Synthetic statistics</span> : null}</p>
      <p className="small muted" style={{ marginTop: 8 }}>{facts.join(' · ')}</p>
      {e ? <p style={{ font: '600 22px/1.25 var(--disp)', marginTop: 16 }}>{e.head}</p> : null}
      {scored ? <div className="row w" style={{ marginTop: 16 }}><button className="btn" aria-pressed={added} onClick={() => toggleCompare(id)}>{added ? 'In comparison' : 'Add to comparison'}</button>{r.rank! <= 3 ? <Link className="btn" to={`/compare/${cohort(r.pos).slice(0, 3).map(x => x.id).join(',')}`}>Compare the top three</Link> : null}</div> : null}</div>
    <div>{scored ? <><div className="row" style={{ alignItems: 'flex-end', gap: 14 }}><span className="big" style={{ fontSize: 72 }}>{fmt(r.cpis, 1)}</span><span className="small muted" style={{ lineHeight: 1.35, paddingBottom: 4 }}>Impact score<br /><b style={{ color: 'var(--ink)' }}>{ord(r.rank)}</b> of {r.n} {c.name.toLowerCase()}</span></div><div style={{ marginTop: 14 }}><RangeBar r={r} /></div></> : r.eligible ? <Un>No score under these settings: every part of the model that still has weight is unavailable for this player. <Link to="/lab">Change the settings</Link></Un> : <Un>Below the eligibility threshold ({fmt(p.minutes)} minutes), so not ranked. Scores would rest on too little playing time.</Un>}</div></div>;
  if (!e) return head;
  const ev = evidence(r), gap = { gap: 20 };
  return <>{head}
    <div className="grid g2" style={{ marginTop: 20 }}>
      <div className="stack" style={gap}><AnatomyPanel r={r} /><div className="panel"><h3>What the evidence says about {sur(p)}</h3><div className="why body"><EvList points={e.points} /></div></div><RoleMetrics r={r} /><OutputPanel r={r} /><TeamLink r={r} />
        <div className="panel"><div className="row sb"><h3>Evidence quality: {ev.level.toLowerCase()}</h3><Evi r={r} /></div><div className="body"><CheckList checks={ev.checks} asks /></div></div></div>
      <div className="stack" style={gap}><Build r={r} w={w} /><Panel title={`Why “${k.n.toLowerCase()}”?`} note={<>Thresholds are set on the <Link to="/discover">Discovery page</Link>.</>}><WhyClass r={r} /></Panel><Shares r={r} /><WithWithout r={r} /><GapPanel r={r} /><Firm r={r} /></div></div>
    <div className="grid g2" style={{ marginTop: 20 }}><Trend r={r} /><Panel title="What this does not tell you"><LimList items={e.limits} /></Panel></div>
    <ShotMap r={r} /></>;
}

function Build({ r, w }: { r: Row; w: Weights }) {
  return <Panel title="How the score is built" sub="Each dimension runs from 0 to 100 with the positional average at 50.">
    <div className="stackb">{DIMS.map(d => num(r[d]) ? <div key={d} style={{ ...css({ '--c': DIM[d].c }), flex: Math.max(.1, w[d] * r[d]!) }} data-tip={`${DIM[d].n}: ${fmt(r[d], 1)} × ${fmt(w[d])}% = ${fmt(r[d]! * w[d] / 100, 1)} points`}>{fmt(r[d]! * w[d] / 100, 1)}</div> : null)}</div>
    <div style={{ marginTop: 14 }}>{DIMS.map(d => <Mb key={d} label={DIM[d].n} r={fmt(r[d], 1)} sub={`weight ${fmt(w[d])}%`}><Bar v={r[d]} c={DIM[d].c} /></Mb>)}</div>
    <p className="an small muted" style={{ marginTop: 8 }}>Ranks in role: conventional {r.rankTrad}, IPS {r.rankIps ?? 'n/a'}, TCS {r.rankTcs ?? 'n/a'}, RIS {r.rankRis ?? 'n/a'}. Raw composites: IPS {fmt(r.ipsRaw, 1)}, TCS {fmt(r.tcsRaw, 1)}, RIS {fmt(r.risRaw, 1)}.</p></Panel>;
}

function RoleMetrics({ r }: { r: Row }) {
  const c = POS[r.pos], keys = Object.keys(c.ips), hi = topMetrics(r, 2), lo = lowMetric(r), adjusted = keys.some(k => num(r.metrics[k].adj));
  return <Panel title="Role metrics" sub={<>Percentile among {r.n} eligible {c.name.toLowerCase()}. Per 90 minutes unless shown as a percentage.{adjusted ? ` “PAdj” is the same count adjusted for how much of the ball ${r.t.name} had; those percentiles use it.` : ''}</>}
    note={hi.length && lo ? <>Strengths: {hi.map(m => lc(METRICS[m.k].label)).join(', ')}. Weakest relative area: {lc(METRICS[lo.k].label)}, {ord(Math.round(lo.pct))} percentile.{r.coverage < 1 ? ' Missing metrics are left out and the remaining weights are rescaled; they are never counted as zero.' : ''}</> : null}>
    {keys.map(k => {
      const m = r.metrics[k];
      return <Mb key={k} label={METRICS[k].label} tip={`${METRICS[k].d}${num(m.adj) ? `\n${mval(k, m.v)} per 90, ${adjNote(k, m)}` : ''}\nWeight in this role: ${Math.round(c.ips[k] * 100)}%`} r={mval(k, m.v)}
        sub={num(m.pct) ? <>{num(m.adj) ? <>PAdj {mval(k, m.adj)}<br /></> : null}{ord(Math.round(m.pct))} percentile</> : ''}>{num(m.pct) ? <Bar v={m.pct} c="var(--ips)" /> : <span className="small dim">not in the dataset for this player</span>}</Mb>;
    })}</Panel>;
}

function Shares({ r }: { r: Row }) {
  const c = POS[r.pos], tk = Object.keys(c.tcs), mx = Math.max(.01, ...tk.flatMap(k => cohort(r.pos).map(x => x.shares[k].v || 0))), poss = r.t.possession;
  return <Panel title={`Share of ${r.t.name}’s work`} sub={`Season share of each team process. The tick marks a typical ${c.one} at their own club.`}
    note={<>Opportunity-adjusted rate score: {fmt(r.rateScore)}. {!num(poss) ? 'Possession is unknown, so rates are not adjusted.' : poss < 48 ? `${r.t.name} average ${fmt(poss)}% possession, so defensive counts are scaled down and on-ball counts up.` : poss > 52 ? `${r.t.name} average ${fmt(poss)}% possession, so defensive counts are scaled up and on-ball counts down.` : 'Possession is close to even, so the adjustment is small.'}</>}>
    {tk.map(k => {
      const ty = typicalShare(r.pos, k), v = r.shares[k].v;
      return <Mb key={k} label={PROCESSES[k].label} r={pc(v)} sub={`typical ${pc(ty)}`}><div style={{ position: 'relative' }} data-tip={`${pc(v)} of ${PROCESSES[k].d}\nTypical for the role: ${pc(ty)}`}><Bar v={num(v) ? 100 * v / mx : null} c="var(--tcs)" />{num(ty) ? <i style={{ position: 'absolute', left: `${100 * ty / mx}%`, top: -5, width: 2, height: 18, background: 'var(--ink)' }} /> : null}</div></Mb>;
    })}</Panel>;
}

function Firm({ r }: { r: Row }) {
  const st = stab(r.pos)[r.id], fq = resampleFreq(r.pos)?.by[r.id];
  return <Panel title="How firm is this ranking?" body="kp body" note="These are frequencies across tested assumptions. They are not the probability that this is truly the best player. The weight mixes test our assumptions; resampling tests which matches happened to be in the sample.">
    <div><b>{fmt(st.top1)}%</b><span>of {WEIGHT_GRID.length} weight mixes put them first</span></div><div><b>{st.best === st.worst ? ord(st.best) : `${st.best}–${st.worst}`}</b><span>range of ranks across those mixes</span></div>
    {fq ? <div><b>{fmt(fq.top3)}%</b><span>of resampled {isDemo() ? 'synthetic ' : ''}seasons keep them in the top three</span></div> : null}</Panel>;
}

function WithWithout({ r }: { r: Row }) {
  const pt = r.p.participation, title = `The team with and without ${sur(r.p)}`, A = tier() === 'A';
  if (!pt) return <Panel title={title}><Un>Needs match-by-match records. {tier() === 'C' ? 'This dataset tier holds season totals only' : 'This player has none'}, so no participation claim is made and the weight moves to the replacement gap and squad margin.</Un></Panel>;
  const on = A ? pt.onXgd90 : pt.withPpg, off = A ? pt.offXgd90 : pt.withoutPpg, mx = A ? Math.max(1, Math.abs(on || 0), Math.abs(off || 0)) * 1.1 : 3;
  const line = (l: string, v: typeof on, s: string, faint: boolean) => {
    const x = A ? 50 + 50 * (v || 0) / mx : 100 * (v || 0) / mx;
    return <Mb label={l} r={num(v) ? (A ? sgn(v, 2) : fmt(v, 2)) : 'n/a'} sub={s}><div style={{ position: 'relative', height: 14, background: 'color-mix(in srgb,var(--ris) 14%,transparent)', borderRadius: 3 }}>
      {num(v) ? <i style={{ position: 'absolute', left: `${A ? Math.min(50, x) : 0}%`, width: `${A ? Math.abs(x - 50) : x}%`, top: 0, bottom: 0, background: 'var(--ris)', borderRadius: 3, opacity: faint ? .55 : 1 }} /> : null}{A ? <i style={{ position: 'absolute', left: '50%', top: -4, bottom: -4, width: 1, background: 'var(--ink2)' }} /> : null}</div></Mb>;
  };
  return <Panel title={title} sub={A ? 'Team xG Difference (xG − xGA) per 90 minutes. Below zero means the team conceded the better chances' : 'Points per match, from matches with 45+ minutes played (weaker than true on-pitch data)'}
    note={!num(pt.adj) ? <>No adjusted figure. {A && num(pt.offMin) ? `The club played only ${fmt(pt.offMin)} minutes without them, too few to estimate one.` : 'There is too little without them to compare with.'} This part is left out of the score and its weight moves to the {r.gap == null ? 'squad margin' : 'replacement gap and squad margin'}.</> : <>Regression coefficient, adjusted for team-mates, opponents and home advantage: <b style={{ color: 'var(--ink)' }}>{sgn(pt.adj, 2)}</b>{num(pt.se) ? `, give or take ${fmt(pt.se, 2)}` : ''} in xG Difference per 90{num(r.parts.participation.pct) ? `, ${ord(Math.round(r.parts.participation.pct))} percentile in the role` : ''}. The raw gap mixes in who else played and against whom; the adjusted figure is the one used in the score.</>}>
    {line('With', on, A ? `${fmt(pt.onMin)} min` : `${fmt(pt.nWith)} matches`, false)}{line('Without', off, A ? `${fmt(pt.offMin)} min` : `${fmt(pt.nWithout)} matches`, true)}</Panel>;
}

function GapPanel({ r }: { r: Row }) {
  if (r.gap == null) return <Panel title="Replacement gap"><Un>{noCover(r)}, so there is nobody to compare with. The gap is left out of the score rather than assumed to be large.</Un></Panel>;
  const role = Object.values(cur().byId).filter(x => x.p.teamId === r.p.teamId && x.pos === r.pos && num(x.ips) && x.p.minutes >= 90).sort((a, b) => b.ips! - a.ips!);
  return <Panel title={`Replacement gap: ${sgn(r.gap)}`} sub={`Individual performance of everyone at ${r.t.name} in the same role`} note={`The gap compares against cover only (minutes-weighted average ${fmt(r.coverIps)}), not co-starters. It ignores youth players, role changes and signings.`}>
    {role.map(x => <Mb key={x.id} label={<span style={x === r ? { fontWeight: 700 } : undefined}>{sur(x.p)}</span>} r={fmt(x.ips)} sub={`${fmt(x.p.minutes)} min${x !== r && !r.cover.includes(x) ? ', co-starter' : ''}`}><Bar v={x.ips} c={x === r ? 'var(--ris)' : 'var(--p0)'} /></Mb>)}</Panel>;
}

function TeamLink({ r }: { r: Row }) {
  const [ref, W] = useWidth(520);
  const ms = rowsOf(r).filter(m => m[1] >= 30).flatMap(m => { const y = teamXgd(r, m[0]); return num(y) ? [{ m, x: m[2], y }] : []; });
  if (ms.length < 8) return <Panel title="Individual level and team performance"><Un>Needs at least eight matches with player-match and team-match records.</Un></Panel>;
  const rho = spearman(ms.map(d => d.x), ms.map(d => d.y)) ?? 0, H = 270, b = Math.max(1.5, ...ms.map(d => Math.abs(d.y))), x = (v: number) => 44 + (W - 56) * v / 100, y = (v: number) => 14 + (H - 54) * (b - v) / (2 * b);
  const reading = Math.abs(rho) < .2 ? 'little visible link' : rho >= .5 ? 'a clear positive link' : rho > 0 ? 'a modest positive link' : 'the two tend to move in opposite directions';
  return <Panel title={`When ${sur(r.p)} plays well, does the team?`} sub="Each dot is a match: the player’s own index against the team’s xG Difference (xG − xGA)"
    note={`Rank correlation ${sgn(rho, 2)} over ${ms.length} matches: ${reading}. Good teams also make players look good, so this is a relationship, not a cause.`}>
    <svg className="ch" viewBox={`0 0 ${W} ${H}`} ref={ref} role="img" aria-label="Player match index against team xG difference">
      {[-1, 0, 1].map(s => s * Math.floor(b)).map(v => <g key={v}><line className={v ? 'gl' : 'ref'} x1={x(0)} x2={x(100)} y1={y(v)} y2={y(v)} /><text x="38" y={y(v) + 4} textAnchor="end">{v ? sgn(v) : 0}</text></g>)}
      {[0, 50, 100].map(v => <text key={v} x={x(v)} y={H - 22} textAnchor="middle">{v}</text>)}
      {ms.map(d => <circle key={d.m[0]} cx={x(d.x)} cy={y(d.y)} r="6" fill="var(--ips)" fillOpacity=".85" stroke="var(--panel)" strokeWidth="2" data-tip={`${matchLabel(r, d.m[0])}\nPlayer index ${d.x} · team xG difference ${sgn(d.y, 2)}`} />)}
      <text x={x(50)} y={H - 4} textAnchor="middle">Player match index (percentile for the role)</text></svg></Panel>;
}

function Trend({ r }: { r: Row }) {
  const [ref, W] = useWidth(520);
  const ms = view().matches, a = rowsOf(r).filter(m => ms[m[0]]);
  if (!a.length) return <Panel title="Season form"><Un>Needs player-match records.</Un></Panel>;
  const H = 240, last = Math.max(...ms.map(m => m.md)), bw = (W - 50) / last, x = (v: number) => 40 + bw * (v - 1), y = (v: number) => 12 + (H - 50) * (100 - v) / 100;
  const roll = a.flatMap((m, i) => i < 3 ? [] : [[x(ms[m[0]].md) + bw / 2, y(mean(a.slice(Math.max(0, i - 4), i + 1).map(q => q[2])))].map(v => v.toFixed(1)).join()]);
  const ticks = [1, 6, 12, 18, 24, 30].filter(v => v < last - 2).concat(last);
  return <Panel title="Season form" sub="Match index by round. Empty slots are rounds the player missed or the club did not play.">
    <svg className="ch" viewBox={`0 0 ${W} ${H}`} ref={ref} role="img" aria-label="Match index by round">
      {[0, 50, 100].map(v => <g key={v}><line className={v === 50 ? 'ref' : 'gl'} x1="40" x2={W - 8} y1={y(v)} y2={y(v)} /><text x="33" y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {a.map(m => <rect key={m[0]} x={x(ms[m[0]].md) + 1.5} y={y(m[2])} width={Math.max(2, bw - (bw < 12 ? 2 : 3))} height={Math.max(2, y(0) - y(m[2]))} rx="3" fill="var(--ips)" fillOpacity={m[1] >= 45 ? .55 : .25} data-tip={`${matchLabel(r, m[0])}\nIndex ${m[2]} · ${m[1]} min${m[3] ? ` · ${plural(m[3], 'goal')}` : ''}${m[4] ? ` · ${plural(m[4], 'assist')}` : ''}`} />)}
      <polyline points={roll.join(' ')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
      {ticks.map(v => <text key={v} x={x(v) + bw / 2} y={H - 18} textAnchor="middle">{v}</text>)}<text x={W / 2} y={H - 2} textAnchor="middle">Round</text></svg>
    <Legend items={[['var(--ips)', 'Match index (pale: under 45 minutes)'], ['var(--accent)', 'Average of last five']]} /></Panel>;
}

function AnatomyPanel({ r }: { r: Row }) {
  const A = anatomyItems(r);
  if (!A) return null;
  type Line = { d: 'ips' | 'tcs' | 'ris' | 'mix'; l: string; v: number; tip?: string };
  const sorted = [...A.items].sort((x, y) => Math.abs(y.v) - Math.abs(x.v)), rest = sorted.slice(10);
  const lines: Line[] = sorted.slice(0, 10).map(x => ({ d: x.d, l: x.l, v: x.v, tip: `${x.l}\n${ord(Math.round(x.pct))} percentile${x.raw ? ` (${x.raw})` : ''}\nWeight inside ${DIM[x.d].s}: ${fmt(100 * x.wt)}%` }));
  if (rest.length) lines.push({ d: 'mix', l: `${rest.length} smaller terms, combined`, v: rest.reduce((q, x) => q + x.v, 0) });
  if (Math.abs(A.resid) >= .05) lines.push({ d: 'mix', l: 'Bounded to the 1–99 scale', v: A.resid });
  let at = A.base;
  const steps = lines.map(x => { const a = at; at += x.v; return { ...x, a, b: at }; }), pts = [A.base, r.cpis!, ...steps.map(x => x.b)];
  const lo = Math.max(0, Math.floor((Math.min(...pts) - 4) / 5) * 5), hi = Math.min(100, Math.ceil((Math.max(...pts) + 2) / 5) * 5), X = (v: number) => 100 * (v - lo) / (hi - lo || 1);
  const line = (key: string, cls: string, l: ReactNode, a: number, b: number, c: string, v: string, tip?: string) => <div key={key} className={`r ${cls}`} data-tip={tip}><span className="lbl">{l}</span><div className="trk" style={css({ '--z': `${X(A.base)}%` })}><i className={b < a ? 'neg' : ''} style={{ ...css({ '--c': c }), left: `${X(Math.min(a, b))}%`, width: `${Math.max(.6, Math.abs(X(b) - X(a)))}%` }} /></div><span className="v">{v}</span></div>;
  return <div className="panel"><div className="row sb w"><h3>Score anatomy</h3><span className="small muted">Axis {fmt(lo)} to {fmt(hi)} on the impact scale</span></div><p>Where {sur(r.p)}’s {fmt(r.cpis, 1)} comes from. Start at a player who is exactly average for the role on every indicator, then add what each indicator moves.</p>
    <div className="body wf">{line('base', 'base', 'Average for the role', lo, A.base, 'var(--ink3)', fmt(A.base, 1), 'A player at the 50th percentile on every indicator, with these minutes')}
      {steps.map(x => line(x.d + x.l, '', <>{x.d === 'mix' ? null : <small>{DIM[x.d].s}</small>}{x.l}</>, x.a, x.b, x.d === 'mix' ? 'var(--p0)' : DIM[x.d].c, sgn(x.v, 1), x.tip))}
      {line('tot', 'tot', 'Impact score', lo, r.cpis!, 'var(--accent)', fmt(r.cpis, 1))}</div>
    <Legend items={[['var(--ips)', 'Individual (IPS)'], ['var(--tcs)', 'Team contribution (TCS)'], ['var(--ris)', 'Team-relative (RIS)']]} />
    <p className="note">An exact split, because the score is a weighted sum of percentiles: each indicator adds its weight × its distance from the 50th percentile, scaled the same way as the score. Striped bars pull the score down.</p>
    <div className="an" style={{ marginTop: 14 }}><span className="anlabel">Analyst: all {A.items.length} terms</span><div className="tw" style={{ marginTop: 8 }}><table><thead><tr><th>Indicator</th><th>Dim.</th><th className="n">Value</th><th className="n">Pctl</th><th className="n">Weight</th><th className="n">Points</th></tr></thead><tbody>
      {sorted.map(x => <tr key={x.d + x.l}><td>{x.l}</td><td style={{ color: DIM[x.d].c }}>{DIM[x.d].s}</td><td className="n">{x.raw || '–'}</td><td className="n">{fmt(x.pct)}</td><td className="n">{fmt(100 * x.wt)}%</td><td className={`n ${x.v < 0 ? 'down' : 'up'}`}>{sgn(x.v, 2)}</td></tr>)}</tbody></table></div>
      <p className="note">Baseline {fmt(A.base, 2)} + terms {sgn(A.items.reduce((q, x) => q + x.v, 0), 2)}{Math.abs(A.resid) >= .005 ? ` + bounding ${sgn(A.resid, 2)}` : ''} = {fmt(r.cpis, 2)}. Minutes shrinkage factor {fmt(r.p.minutes / (r.p.minutes + S.cfg.k), 2)}.</p></div></div>;
}

/** Output against expectation: needs season totals only, so it works where a shot map cannot. */
function OutputPanel({ r }: { r: Row }) {
  const s = r.p.stats, gk = r.pos === 'GK';
  const pairs: [string, string, string, string, number][] = gk ? [['Shots on target faced', 'sotFaced', 'Saves', 'saves', 0], ['Post-shot xG faced', 'psxg', 'Goals conceded', 'goalsConceded', 1]]
    : [['Expected goals (xG)', 'xg', 'Goals', 'goals', 1], ['Shots', 'shots', 'Shots on target', 'sot', 0], ['Expected assists (xA)', 'xa', 'Assists', 'assists', 1]];
  const ok = pairs.filter(p => num(s[p[1]]) && num(s[p[3]]));
  if (!ok.length) return <Panel title="Output against expectation"><Un>Goals, xG and shot counts are not in this dataset.</Un></Panel>;
  const diff = (a: string, b: string) => { const x = s[a], y = s[b]; return num(x) && num(y) ? x - y : null; };
  const perShot = (k: string, f: number) => { const x = s[k], n = s.shots; return num(x) && num(n) && n >= 5 ? f * x / n : null; };
  const saved = r.metrics.savePct?.v ?? null;
  const facts: [value: number | null, shown: string, text: string][] = gk ? [[diff('psxg', 'goalsConceded'), sgn(diff('psxg', 'goalsConceded'), 1), 'goals prevented (PSxG − conceded), a derived difference that can be below zero'], [saved, `${fmt(saved)}%`, 'of on-target shots saved']]
    : [[diff('goals', 'xg'), sgn(diff('goals', 'xg'), 1), 'goals minus xG, a derived difference that can be below zero'], [perShot('sot', 100), `${fmt(perShot('sot', 100))}%`, 'of shots on target'], [perShot('xg', 1), fmt(perShot('xg', 1), 2), 'xG per shot, the average chance quality']];
  const tight = { padding: '3px 0' };
  return <div className="panel"><h3>{gk ? 'Shot stopping' : 'Attacking output'} against expectation</h3><p>Season totals. Each pair shares one scale, starting at zero.</p>
    <div className="body stack" style={{ gap: 12 }}>{ok.map(([la, a, lb, b, d]) => { const mx = Math.max(s[a]!, s[b]!, .01); return <div key={a}><Mb label={la} r={fmt(s[a], d)} style={tight}><Bar v={100 * s[a]! / mx} c="var(--p0)" /></Mb><Mb label={lb} r={fmt(s[b], 0)} style={tight}><Bar v={100 * s[b]! / mx} c="var(--ips)" /></Mb></div>; })}</div>
    <div className="kp" style={{ marginTop: 16 }}>{facts.filter(f => num(f[0])).map(([, v, t]) => <div key={t}><b style={{ fontSize: 24 }}>{v}</b><span>{t}</span></div>)}</div></div>;
}

function ShotMap({ r }: { r: Row }) {
  if (!moduleOn('shotMap') || !['FW', 'AM', 'FB'].includes(r.pos)) return null;
  const sh = view().shots.filter(s => s[0] === r.id).sort((a, b) => b[5] - a[5]);
  if (!sh.length) return null;
  const X = (v: number) => (v - 3) * 6, Y = (v: number) => (105 - v) * 6 + 8;
  return <div className="grid g2" style={{ marginTop: 20 }}><Panel title="Shot map" sub={`${plural(sh.length, 'shot')} worth ${fmt(sh.reduce((a, q) => a + q[5], 0), 1)} xG, ${sh.filter(q => q[6] === 2).length} scored. Size shows chance quality.`}>
    <svg className="ch" viewBox="0 0 372 212" role="img" aria-label="Shot map"><rect className="gl" x={X(13.84)} y="8" width={40.32 * 6} height={16.5 * 6} /><rect className="gl" x={X(24.84)} y="8" width={18.32 * 6} height={5.5 * 6} /><line className="gl" x1="0" x2={62 * 6} y1="8" y2="8" /><line x1={X(30.34)} x2={X(37.66)} y1="5" y2="5" stroke="var(--ink)" strokeWidth="4" />
      {sh.map((q, i) => <circle key={i} cx={X(q[4])} cy={Y(q[3])} r={3.5 + 13 * Math.sqrt(q[5])} fill={q[6] === 2 ? 'var(--accent)' : 'var(--ips)'} fillOpacity={q[6] === 2 ? .95 : q[6] === 1 ? .65 : .2} stroke="var(--panel)" strokeWidth="1.5" data-tip={`${matchLabel(r, q[1])}, ${q[2]}'\nxG ${fmt(q[5], 2)} · ${['off target', 'saved', 'goal'][q[6]]}`} />)}</svg>
    <Legend items={[['var(--accent)', 'Goal'], ['var(--ips)', 'On target'], ['color-mix(in srgb,var(--ips) 30%,transparent)', 'Off target']]} /></Panel></div>;
}
