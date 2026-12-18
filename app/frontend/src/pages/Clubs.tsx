import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { MAP_PROCESSES, mean, num, POS, POS_KEYS, PROCESSES, type Maybe, type Row, type Team } from '../engine/index.ts';
import { Panel } from '../components/charts.tsx';
import { useStrip, useWidth } from '../components/screen.ts';
import { Avatar, Bar, Crest, Legend, Mb, Seg, Un } from '../components/ui.tsx';
import { fmt, ord, pc, sgn } from '../model/format.ts';
import { sur } from '../model/players.ts';
import { cached, cur, DATA, isDemo, S, stateKey, teamOf, tier, update, view } from '../model/store.ts';

const SHORT: Record<string, string> = { finishing: 'Finish', creation: 'Create', progression: 'Progress', winning: 'Win ball', protection: 'Protect', shotstopping: 'Save' };
const OUTFIELD = MAP_PROCESSES.slice(0, 5);
interface Dependency { idx: number | null; tops: { r: Row; k: string; v: number }[] }
/** Average of the largest single-player share over the five outfield processes. */
const dependency = (id: string): Dependency => cached('dep' + stateKey() + id, () => {
  const rows = Object.values(cur().byId).filter(r => r.p.teamId === id && r.p.minutes > 0);
  const tops = OUTFIELD.flatMap(k => { const r = rows.filter(x => num(x.shares[k].v)).sort((a, b) => b.shares[k].v! - a.shares[k].v!)[0]; return r ? [{ r, k, v: r.shares[k].v! }] : []; });
  return { idx: tops.length ? mean(tops.map(x => x.v)) : null, tops };
});

export function Clubs({ id }: { id?: string }) {
  const strip = useStrip<HTMLElement>(), go = useNavigate();
  const t = (id && teamOf(id)) || DATA.teams[0], N = DATA.teams.length;
  const rows = Object.values(cur().byId).filter(r => r.p.teamId === t.id && r.p.minutes >= 270).sort((a, b) => POS_KEYS.indexOf(a.pos) - POS_KEYS.indexOf(b.pos) || b.p.minutes - a.p.minutes);
  const el = rows.filter(r => r.eligible && num(r.cpis)).sort((a, b) => b.cpis! - a.cpis!), dep = dependency(t.id), depRank = 1 + DATA.teams.filter(x => (dependency(x.id).idx ?? -1) > (dep.idx ?? -1)).length;
  const byGap = el.filter(r => r.gap != null).sort((a, b) => b.gap! - a.gap!);
  return <><h1>Club intelligence</h1><p className="lede">Who does each club’s work, and where would it feel an absence?</p>
    <nav className="clubs strip" ref={strip} style={{ margin: '22px 0' }} aria-label="Clubs">{DATA.teams.map(x => <Link key={x.id} to={`/clubs/${x.id}`} aria-current={x === t ? 'page' : undefined}><Crest t={x} size={24} />{x.name}</Link>)}</nav>
    <div className="clubpick"><Crest t={t} size={40} /><label className="sr" htmlFor="clp">Club</label><select id="clp" value={t.id} onChange={e => void go(`/clubs/${e.target.value}`)}>{DATA.teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
    <div className="panel row w" style={{ gap: '20px 40px' }}><div className="row" style={{ gap: 16 }}><Crest t={t} size={64} /><div><h2 style={{ fontSize: 32 }}>{t.name}</h2><p className="muted small"><Finish t={t} />{num(t.points) ? `${isDemo() ? 'Simulated record used in this demo: ' : ''}${t.points} points, ${t.w} won, ${t.d} drawn, ${t.l} lost` : ''}</p></div></div>
      <div className="kp" style={{ marginLeft: 'auto' }}><div><b>{pc(dep.idx)}</b><span>average share held by the busiest player in each process ({ord(depRank)} highest of {N})</span></div><div><b>{el.filter(r => r.rank! <= 3).length}</b><span>in their role’s top three</span></div></div></div>
    <DependencyMap rows={rows} />
    <div className="grid g2" style={{ marginTop: 20 }}>
      <Panel title="Where an absence would show most" sub="Replacement gap for regular players, with their actual cover" note="Based on this squad’s recorded minutes. It is not a forecast of results without the player.">
        {byGap.length ? byGap.slice(0, 7).map(r => <Mb key={r.id} label={<Link to={`/player/${r.id}`} style={{ textDecoration: 'none' }}>{sur(r.p)}<small className="muted" style={{ display: 'block', lineHeight: 1.2 }}>{POS[r.pos].one}</small></Link>} r={sgn(r.gap)} sub={`${r.cover.length} cover`}><Bar v={Math.max(0, r.gap!) * 1.3} c="var(--ris)" /></Mb>) : <Un>No regular has a same-role team-mate to compare with.</Un>}</Panel>
      <WithWithout el={el} /><Form t={t} /><Traits t={t} /></div>
    <Questions rows={rows} el={el} byGap={byGap} dep={dep} depRank={depRank} /></>;
}

function Finish({ t }: { t: Team }) {
  const o = t.official;
  return o ? <>Official 2025–26 finish: {ord(o.position)}, {o.points} points ({o.w} won, {o.d} drawn, {o.l} lost){o.group === 'relegation' ? ', as one of the top three in the second-phase relegation group' : ''}.<br /></> : null;
}

function DependencyMap({ rows }: { rows: Row[] }) {
  const mx = Math.max(.01, ...rows.flatMap(r => OUTFIELD.map(k => r.shares[k].v || 0)));
  return <section className="panel" style={{ marginTop: 20 }}><h3>Team dependency map</h3><p>Each cell is one player’s share of the club’s season total. A stronger colour means more of that job runs through them.</p>
    <div className="tw body"><table className="hm"><thead><tr><th className="hp">Player</th>{MAP_PROCESSES.map(k => <th key={k} style={{ textAlign: 'center' }} data-tip={`Share of ${PROCESSES[k].d}`}><span className="l">{PROCESSES[k].label}</span><span className="s" aria-label={PROCESSES[k].label}>{SHORT[k]}</span></th>)}<th className="n">Impact</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td className="hp"><Link className="who" to={`/player/${r.id}`}><Avatar r={r} size={30} nobadge /><span className="tag" style={{ width: 36, justifyContent: 'center' }}>{r.pos}</span><span><b style={{ fontWeight: 500 }}>{r.p.name}</b></span></Link></td>
        {MAP_PROCESSES.map(k => { const v = r.shares[k].v, a = num(v) ? Math.min(1, v / (k === 'shotstopping' ? 1 : mx)) : 0; return <td key={k}><div className="c" style={{ background: `rgba(var(--heat),${(.04 + .82 * a).toFixed(2)})` }} data-tip={`${r.p.name}\n${PROCESSES[k].label}: ${num(v) ? pc(v) : 'not in the dataset'}`}>{num(v) && v >= .005 ? pc(v) : <span className="dim">–</span>}</div></td>; })}
        <td className="n" data-l="Impact">{r.eligible ? fmt(r.cpis) : <span className="dim" data-tip="Below the playing-time threshold">–</span>}</td></tr>)}</tbody></table></div><p className="note">Players with 270+ minutes. Shares reflect minutes as well as activity. A dash means under 0.5% or no data.</p></section>;
}

function WithWithout({ el }: { el: Row[] }) {
  const A = tier() === 'A';
  if (tier() === 'C') return <Panel title="With and without"><Un>Needs match-by-match records.</Un></Panel>;
  return <Panel title="With and without" sub={A ? 'Team xG Difference (xG − xGA) per 90, on-pitch minutes against the rest' : 'Points per match with 45+ minutes played, against other matches'}>
    <div className="tw"><table><thead><tr><th>Player</th><th className="n">With</th><th className="n">Without</th><th className="n">Adjusted</th></tr></thead><tbody>{el.slice(0, 7).map(r => { const q = r.p.participation; return <tr key={r.id}><td><Link to={`/player/${r.id}`} style={{ textDecoration: 'none' }}>{r.p.name}</Link></td><td className="n">{A ? sgn(q?.onXgd90, 2) : fmt(q?.withPpg, 2)}</td><td className="n">{A ? sgn(q?.offXgd90, 2) : fmt(q?.withoutPpg, 2)}</td><td className="n"><b>{sgn(q?.adj, 2)}</b></td></tr>; })}</tbody></table></div></Panel>;
}

function Form({ t }: { t: Team }) {
  const [ref, W] = useWidth(520);
  const ms = view().matches.filter(m => m.home === t.id || m.away === t.id).map(m => ({ m, v: m.home === t.id ? m.hxg - m.axg : m.axg - m.hxg }));
  if (!ms.length) return <Panel title="Season trend"><Un>Needs team-match records.</Un></Panel>;
  const H = 230, b = Math.max(1.5, ...ms.map(d => Math.abs(d.v))), bw = (W - 48) / ms.length, y = (v: number) => 12 + (H - 46) * (b - v) / (2 * b);
  return <Panel title="Season trend" sub="xG Difference (xG − xGA) in each match. Below the line means the opponent had the better chances."><svg className="ch" viewBox={`0 0 ${W} ${H}`} ref={ref} role="img" aria-label="xG difference by match">
    {[-1, 0, 1].map(k => k * Math.floor(b)).map(v => <g key={v}><line className="gl" x1="40" x2={W} y1={y(v)} y2={y(v)} /><text x="33" y={y(v) + 4} textAnchor="end">{v ? sgn(v) : 0}</text></g>)}
    {ms.map((d, i) => { const h = d.m.home === t.id, o = teamOf(h ? d.m.away : d.m.home); return <rect key={d.m.id} x={42 + i * bw} width={bw - (bw < 12 ? 2 : 3)} y={Math.min(y(0), y(d.v))} height={Math.max(2, Math.abs(y(d.v) - y(0)))} rx="3" fill={d.v >= 0 ? 'var(--ips)' : 'var(--ris)'} data-tip={`${isDemo() ? 'Simulated round' : 'Round'} ${d.m.md} ${h ? 'v' : 'at'} ${o?.name}, ${h ? d.m.hg : d.m.ag}–${h ? d.m.ag : d.m.hg}\nxG difference ${sgn(d.v, 2)}`} />; })}</svg>
    <Legend items={[['var(--ips)', 'Better of the chances'], ['var(--ris)', 'Worse of the chances']]} /></Panel>;
}

function Traits({ t }: { t: Team }) {
  const per = (k: 'xgFor' | 'xgAgainst' | 'gf' | 'ga') => (x: Team) => { const v = x[k]; return num(v) && x.matches ? v / x.matches : null; };
  const diff = (x: Team) => { const a = per('xgFor')(x), b = per('xgAgainst')(x); return num(a) && num(b) ? a - b : null; };
  const traits: { l: string; f: (x: Team) => Maybe<number>; low?: boolean; show: (v: number) => string }[] = [
    { l: 'Expected goals created (xG) per match', f: per('xgFor'), show: v => fmt(v, 2) }, { l: 'Expected goals conceded (xGA) per match', f: per('xgAgainst'), low: true, show: v => fmt(v, 2) }, { l: 'xG Difference (xG − xGA) per match', f: diff, show: v => sgn(v, 2) },
    { l: 'Goals per match', f: per('gf'), show: v => fmt(v, 2) }, { l: 'Goals conceded per match', f: per('ga'), low: true, show: v => fmt(v, 2) }, { l: 'Possession', f: x => x.possession, show: v => `${fmt(v)}%` }];
  const rows = traits.flatMap(({ l, f, low, show }) => { const v = f(t), all = DATA.teams.map(f).filter(num); return num(v) ? [{ l, v: show(v), k: 1 + all.filter(x => low ? x < v : x > v).length, n: all.length }] : []; });
  return <Panel title="Strengths and weaknesses" sub={`Rank among ${DATA.teams.length} clubs, best first`}>{rows.length ? rows.map(x => <Mb key={x.l} wide label={x.l} r={x.v} sub={ord(x.k)}><Bar v={100 * (x.n - x.k + 1) / x.n} c="var(--p0)" /></Mb>) : <Un>Team performance fields are not in this dataset.</Un>}</Panel>;
}

function Questions({ rows, el, byGap, dep, depRank }: { rows: Row[]; el: Row[]; byGap: Row[]; dep: Dependency; depRank: number }) {
  const g = byGap[0], route = [...dep.tops].sort((a, b) => b.v - a.v)[0], thin = POS_KEYS.filter(k => rows.filter(r => r.pos === k && num(r.ips) && r.ips >= 45).length < POS[k].slots + 1);
  const text: Record<typeof S.clubAudience, ReactNode[]> = {
    coach: [g ? <>Plan for absence first at {POS[g.pos].one}: the drop from {g.p.name} to the next option is {fmt(g.gap)} points.</> : null, route ? <>{route.r.p.name} handles {pc(route.v)} of {PROCESSES[route.k].d}. An opponent who shuts that route down removes a large part of it.</> : null],
    director: [el.length ? <>Highest estimated impact in the squad: {el.slice(0, 3).map(r => `${r.p.name} (${fmt(r.cpis)})`).join(', ')}. Retention questions start there.</> : null, <>Dependency ranks {ord(depRank)} of {DATA.teams.length} in the league. Higher concentration means more exposure to one departure or injury.</>],
    scout: [thin.length ? <>Roles with the least proven depth: {thin.map(k => POS[k].name.toLowerCase()).join(', ')}. Each has fewer than one starter set plus one player rated 45 or above.</> : 'Every role has at least one rated option beyond the starters.', <>Filter <Link to="/discover">Impact discovery</Link> by the thin role to find players whose value is not in the headline numbers.</>]
  };
  return <section className="panel" style={{ marginTop: 20 }}><div className="row w sb"><h3>Questions this raises</h3><Seg items={[['coach', 'Coach'], ['director', 'Sporting director'], ['scout', 'Scout']]} value={S.clubAudience} onPick={a => update(() => { S.clubAudience = a; })} label="Reader" /></div>
    <div className="body stack" style={{ maxWidth: '85ch' }}>{text[S.clubAudience].filter(Boolean).map((x, i) => <p key={i}>{x}</p>)}</div></section>;
}
