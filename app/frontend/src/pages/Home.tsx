import { Link } from 'react-router';
import { METRICS, num, POS, POS_KEYS, PROCESSES, WEIGHT_GRID, type Pos, type Row, type Scored } from '../engine/index.ts';
import { PitchLines, Rosette, Slope, slopeData } from '../components/charts.tsx';
import { Avatar, Crest, Evi, EvList, PosSeg, Un, Who } from '../components/ui.tsx';
import { explain } from '../model/explain.ts';
import { fmt, lc, ord, pc } from '../model/format.ts';
import { aboveText, evidence, sur, topMetrics, topShare } from '../model/players.ts';
import { cohort, cur, DATA, interval, isDemo, resampleFreq, S, stab, update, view } from '../model/store.ts';

export const Fewer = ({ n, pos }: { n: number; pos: Pos }) => n < 10 ? <p className="small"><b>Only {n} {POS[pos].name.toLowerCase()} are eligible</b>, so all {n} are shown instead of ten. The others played less than the eligibility rule asks for ({S.cfg.elig.mode === 'share' ? `${S.cfg.elig.value}% of club minutes` : `${fmt(S.cfg.elig.value)} minutes`}).</p> : null;

export function Home() {
  const R = cur(), sel = R.leaders[S.homePos] || POS_KEYS.map(k => R.leaders[k]).find(Boolean), el = Object.values(R.byId).filter(r => r.eligible).length, nMatches = view().matches.length;
  const firm = POS_KEYS.filter(k => { const l = R.leaders[k]; return l && stab(k)[l.id].top1 >= 85; }).length;
  return <>
    <div className="mast"><div><p className="kick">{DATA.meta.competition || 'Egyptian Premier League'} · {DATA.meta.season || '2025–26'} · The Final Six</p><h1>Six players their clubs <em>leaned on</em> most</h1>
      <p className="lede">One from each role, chosen by estimated impact on their own team rather than by raw statistics. These are six positional leaders, not a starting line-up.{isDemo() ? <b style={{ color: 'var(--ink)' }}> The statistics in this demo are synthetic.</b> : null}</p></div>
      <div className="stat"><div><b className="num">{fmt(el)}</b><span>Players ranked</span></div><div><b className="num">{DATA.teams.length}</b><span>Clubs</span></div><div><b className="num">{firm}/6</b><span>Picks that hold<br />in 85%+ of weightings</span></div></div></div>
    <div className="hero"><div className="pitch"><PitchLines /><PitchLines upright />{POS_KEYS.map(k => <Node key={k} k={k} r={R.leaders[k]} on={sel?.pos === k} />)}</div>
      <div className="panel why">{sel ? <WhyPanel r={sel} /> : null}</div></div>
    <div className="row w sb" style={{ marginTop: 14, fontSize: 14, color: 'var(--ink2)' }}><span>{fmt(el)} eligible players from {DATA.teams.length} clubs{nMatches ? ` across ${nMatches} matches` : ''}. Eligible means {S.cfg.elig.mode === 'share' ? `at least ${S.cfg.elig.value}% of the club’s minutes` : `at least ${fmt(S.cfg.elig.value)} minutes`}.</span>
      <span>The six change with the <Link to="/lab">model weights and eligibility rule</Link>.</span></div>
    <section className="sec"><div className="hd"><div><h2>Featured rankings: top ten by role</h2><p>The ten highest contextual impact scores are on the right, next to where conventional statistics put the same players. The lines that climb are players the headline numbers miss.</p></div></div>
      <PosSeg value={S.ctxPos} onPick={p => update(() => { S.ctxPos = p; })} /><ContextBlock pos={S.ctxPos} /></section>
    <AnalystSix R={R} />
  </>;
}

function Node({ k, r, on }: { k: Pos; r: Row | null; on: boolean }) {
  const [x, y] = POS[k].xy, style = { left: `${x}%`, top: `${y}%` };
  if (!r) return <div className="node" data-pos={k} style={style}><b>No eligible {POS[k].one}</b></div>;
  const f = resampleFreq(k)?.by[r.id];
  return <button className="node" data-pos={k} style={style} aria-pressed={on} onClick={() => update(() => { S.homePos = k; })}>
    <span className="pic"><Avatar r={r} size={88} /><span className="sc">{fmt(r.cpis)}</span>{f ? <span className="p1" data-tip="Share of resampled seasons in which this player still ranks first">P(#1) {fmt(f.top1)}%</span> : null}</span>
    <b>{r.p.name}</b><span>{r.t.name}<br />{POS[k].one}</span></button>;
}

function WhyPanel({ r }: { r: Row }) {
  const e = explain(r), st = stab(r.pos)[r.id], f = resampleFreq(r.pos)?.by[r.id], two = cohort(r.pos)[r.rank === 1 ? 1 : 0];
  return <><div className="row sb" style={{ alignItems: 'flex-start' }}><div className="row" style={{ gap: 14, alignItems: 'flex-start' }}><Rosette r={r} size={72} /><div><h2>{r.p.name}</h2><p className="muted row" style={{ marginTop: 6, gap: 7 }}><Crest t={r.t} size={22} /> {r.t.name}, {POS[r.pos].one}</p></div></div>
    <div style={{ textAlign: 'right' }}><div className="big">{fmt(r.cpis, 0)}</div><span className="small muted">impact score</span></div></div>
    <p style={{ font: '600 19px/1.25 var(--disp)' }}>{e.head}</p><EvList points={e.points.slice(0, 4)} />
    <div className="small muted">Leads the category in {fmt(st.top1)}% of {WEIGHT_GRID.length} weight mixes{f ? ` and ${fmt(f.top1)}% of resampled ${isDemo() ? 'synthetic ' : ''}seasons` : ''}. Data behind the estimate: {evidence(r).level.toLowerCase()}.</div>
    <div className="row w" style={{ marginTop: 'auto' }}><Link className="btn pri" to={`/player/${r.id}`}>See all evidence</Link>{two ? <Link className="btn" to={`/compare/${r.id},${two.id}`}>Compare with {sur(two.p)}</Link> : null}</div></>;
}

function ContextBlock({ pos }: { pos: Pos }) {
  const s = slopeData(pos), a = s.rise;
  if (!a) return <Un>Not enough eligible players in this role to rank.</Un>;
  const up = s.riseFrom! - a.rank!, sh = topShare(a), tm = topMetrics(a, 99).find(m => !POS[pos].trad.includes(m.k));
  return <div className="grid gm" style={{ marginTop: 18, alignItems: 'center' }}><div className="panel"><Slope d={s} /></div><div className="stack">
    {up > 0 ? <><h3 style={{ fontSize: 23 }}>{a.p.name} climbs {up} {up === 1 ? 'place' : 'places'}</h3>
      <p className="muted">{ord(s.riseFrom)} on {POS[pos].trad.map(k => lc(METRICS[k].label)).join(' and ')}, {ord(a.rank)} of {a.n} on estimated impact.</p>
      <p>{tm ? <>The usual numbers leave out {lc(METRICS[tm.k].label)} ({aboveText(tm)} the role)</> : 'The usual numbers leave out context'}{sh ? ` and the ${pc(sh.v)} of ${a.t.name}’s ${PROCESSES[sh.k].d} that run through this one player` : ''}.</p></> : <p>Both views broadly agree for this role.</p>}
    <Fewer n={cohort(pos).length} pos={pos} /><p className="small muted">{POS[pos].why}</p><div><Link className="btn" to={`/rankings/${pos}`}>Full {POS[pos].one} rankings</Link></div></div></div>;
}

/** Analyst mode: the Final Six as a working table, with every robustness figure side by side. */
function AnalystSix({ R }: { R: Scored }) {
  const rows = POS_KEYS.map(k => R.leaders[k]).filter((r): r is Row => !!r);
  return <section className="sec an"><div className="hd"><div><span className="anlabel">Analyst readout</span><h2 style={{ marginTop: 8 }}>The Final Six under the microscope</h2><p>Every figure behind each pick in one place. Weight-mix lead is a frequency over the {WEIGHT_GRID.length} tested weightings; P(#1) is the share of resampled seasons in which the pick still ranks first; the margin is the gap to the runner-up on the impact score.</p></div></div>
    <div className="panel anbox"><div className="tw"><table className="cards"><thead><tr><th>Role</th><th>Player</th><th className="n">Impact</th><th className="n">IPS</th><th className="n">TCS</th><th className="n">RIS</th><th className="n">80% range</th><th className="n">Margin</th><th className="n">Weight-mix lead</th><th className="n">P(#1)</th><th>Evidence</th></tr></thead><tbody>
      {rows.map(r => {
        const iv = interval(r), two = cohort(r.pos)[1], st = stab(r.pos)[r.id], f = resampleFreq(r.pos)?.by[r.id], gap = two ? r.cpis! - two.cpis! : null;
        return <tr key={r.id} className="hov"><td className="small muted c12">{POS[r.pos].name}</td><td className="c12"><Who r={r} size={34} /></td><td className="n c3" data-l="Impact"><b>{fmt(r.cpis, 1)}</b></td><td className="n c3" data-l="IPS" style={{ color: 'var(--ips)' }}>{fmt(r.ips, 1)}</td><td className="n c3" data-l="TCS" style={{ color: 'var(--tcs)' }}>{fmt(r.tcs, 1)}</td><td className="n c3" data-l="RIS" style={{ color: 'var(--ris)' }}>{fmt(r.ris, 1)}</td>
          <td className="n c3" data-l="80% range">{iv ? `${fmt(iv.lo)}–${fmt(iv.hi)}` : 'n/a'}</td><td data-l="Margin" className={`n c3 ${num(gap) && gap < 5 ? 'down' : ''}`}>{num(gap) ? `+${fmt(gap, 1)}` : 'n/a'}</td><td className="n c3" data-l="Mix lead">{fmt(st.top1)}%</td><td className="n c3" data-l="P(#1)">{f ? `${fmt(f.top1)}%` : 'n/a'}</td><td className="c12"><Evi r={r} /></td></tr>;
      })}</tbody></table></div>
      <p className="note">A red margin is under 5 points: treat that pick as a near tie. Figures update with the Model lab settings.{isDemo() ? ' Resampling is run on synthetic matches.' : ''}</p></div></section>;
}
