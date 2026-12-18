import { useEffect, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { combine, METRICS, num, POS, POS_KEYS, PROCESSES, scoredValue, WEIGHT_GRID, type Maybe, type Row } from '../engine/index.ts';
import { COLS, Panel, Radar, RangeBar, Rosette } from '../components/charts.tsx';
import { Avatar, Bar, Crest, css, Evi, Legend, Mb, Seg, SegNav, Un } from '../components/ui.tsx';
import { explain } from '../model/explain.ts';
import { fmt, lc, mval, ord, pc, sgn } from '../model/format.ts';
import { DIM, DIMS, ini, lowMetric, sur, topMetrics } from '../model/players.ts';
import { Store } from '../model/storage.ts';
import { cohort, interval, P, S, tier, update } from '../model/store.ts';
import { toast } from '../model/toast.ts';

/** Two or three ranked players in one role. Whatever is missing or does not fit is replaced by the best alternative. */
export function pickPlayers(ids: string[]): Row[] {
  const found = ids.map(P).filter((r): r is Row => !!r?.eligible), pos = found[0]?.pos ?? POS_KEYS.find(k => cohort(k).length > 1) ?? 'DM';
  const L = found.filter((r, i) => r.pos === pos && found.indexOf(r) === i).slice(0, 3), pool = cohort(pos);
  if (!L.length && pool[0]) L.push(pool[0]);
  if (L.length === 1) { const o = pool.find(r => r !== L[0] && r.p.teamId !== L[0].p.teamId) ?? pool.find(r => r !== L[0]); if (o) L.push(o); }
  return L;
}
const path = (ids: string[]) => `/compare/${ids.join(',')}`;

export function Compare({ ids }: { ids: string[] }) {
  const L = pickPlayers(ids), key = L.map(r => r.id).join(), go = useNavigate();
  useEffect(() => { if (S.cmp.join() !== key) update(() => { S.cmp = key ? key.split(',') : []; }); }, [key]);
  if (L.length < 2) return <><h1>Comparison lab</h1><div style={{ marginTop: 20 }}><Un>This dataset has too few ranked players in one role to compare.</Un></div></>;

  const pos = L[0].pos, keys = Object.keys(POS[pos].ips), list = L.map((r, i) => ({ r, c: COLS[i] })), pool = cohort(pos), set = (next: string[]) => void go(path(next)), chosen = L.map(r => r.id);
  const mixes = Object.fromEntries(L.map(r => [r.id, 0]));
  WEIGHT_GRID.forEach(w => { mixes[[...L].sort((a, b) => combine(b, w)! - combine(a, w)!)[0].id]++; });
  const option = (r: Row) => `${r.rank}. ${r.p.name} (${r.t.name})`;
  const Tr = ({ label, value, show, tip, neg }: { label: string; value: (r: Row) => Maybe<number>; show: (r: Row) => ReactNode; tip?: string; neg?: boolean }) => {
    const v = L.map(value), ok = v.filter(num), b = ok.length < 2 ? null : (neg ? Math.min : Math.max)(...ok), lead = b != null && v.filter(x => x === b).length === 1 ? v.indexOf(b) : -1;
    return <tr><th data-tip={tip}>{label}</th>{L.map((r, i) => <td key={r.id} className="n" style={i === lead ? { fontWeight: 700 } : { color: 'var(--ink2)' }}>{show(r)}</td>)}</tr>;
  };
  const total = (r: Row, k: string) => r.p.stats[METRICS[k].f!], anyAdj = keys.some(k => L.some(r => num(r.metrics[k].adj)));
  const onOff = (r: Row) => { const p = r.p.participation, [a, b] = tier() === 'A' ? [p?.onXgd90, p?.offXgd90] : [p?.withPpg, p?.withoutPpg]; return num(a) && num(b) ? a - b : null; };
  const square = (c: string, s = 9) => <i style={{ display: 'inline-block', width: s, height: s, borderRadius: 2, background: c, marginRight: 6 }} />;

  return <><h1>Comparison lab</h1><p className="lede">Put two or three players in the same role side by side. The lab shows where each one leads and what that depends on.</p>
    <div className="row w" style={{ margin: '22px 0 18px', alignItems: 'flex-end', gap: 14 }}><SegNav label="Position">{POS_KEYS.filter(k => cohort(k).length > 1).map(k => { const [a] = cohort(k), b = cohort(k).find(r => r.p.teamId !== a.p.teamId) ?? cohort(k)[1]; return <Link key={k} to={path([a.id, b.id])} aria-current={k === pos ? 'page' : undefined}>{POS[k].name}</Link>; })}</SegNav></div>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }} id="cmpc">{list.map(({ r, c }, i) => <div key={i} className="panel stack">
      <div className="row sb"><label className="sr" htmlFor={`cs${i}`}>Player {i + 1}</label><select id={`cs${i}`} value={r.id} style={{ flex: 1 }} onChange={e => set(chosen.map((x, j) => j === i ? e.target.value : x))}>{pool.map(x => <option key={x.id} value={x.id} disabled={x !== r && L.includes(x)}>{option(x)}</option>)}</select>
        {L.length > 2 ? <button className="ic" aria-label={`Remove ${r.p.name}`} onClick={() => set(chosen.filter(x => x !== r.id))}>✕</button> : null}</div>
      <div className="row" style={{ gap: 16 }}><Avatar r={r} size={84} /><div><Link to={`/player/${r.id}`} style={{ font: '600 20px/1.15 var(--disp)', textDecoration: 'none' }}>{square(c, 11)}{r.p.name}</Link><p className="small muted row" style={{ marginTop: 4, gap: 6 }}><Crest t={r.t} size={18} /> {r.t.name}</p><p style={{ marginTop: 8 }}><span className="mid">{fmt(r.cpis, 1)}</span> <span className="small muted">{ord(r.rank)} of {r.n}</span></p></div><span className="cros"><Rosette r={r} size={78} full /></span></div><RangeBar r={r} c={c} /></div>)}
      {L.length < 3 && pool.length > 2 ? <div className="un" style={{ display: 'grid', placeContent: 'center', gap: 10, textAlign: 'center' }}><span>Add a third {POS[pos].one}</span><select aria-label="Add a third player" value="" onChange={e => { if (e.target.value) set([...chosen, e.target.value]); }}><option value="">Choose a player</option>{pool.filter(x => !L.includes(x)).map(x => <option key={x.id} value={x.id}>{option(x)}</option>)}</select></div> : null}</div>
    <section className="panel" style={{ marginTop: 20 }}><h3>The trade-off</h3><div className="body stack" style={{ maxWidth: '88ch', fontSize: 16 }}><TradeOff L={L} /><p className="small muted">Across {WEIGHT_GRID.length} weight mixes: {L.map(r => `${sur(r.p)} ahead in ${mixes[r.id]}`).join(', ')}.</p></div></section>
    <div className="grid g2" style={{ marginTop: 20 }}><Panel title="Role profile" sub="Positional percentiles. The table gives the values, because radar areas can exaggerate differences."><Radar list={list} keys={keys} /><Legend items={list.map(x => [x.c, x.r.p.name])} /></Panel>
      <Panel title="Individual quality against team impact" sub="Where does each score come from?"><div className="stack" style={{ gap: 18 }}>{[...DIMS, 'cpis' as const].map(d => <div key={d}><b className="small">{d === 'cpis' ? 'Contextual impact' : DIM[d].n}</b>{list.map(({ r, c }) => <Mb key={r.id} tight style={{ padding: '3px 0' }} label={<span className="small">{ini(r.p)}</span>} r={fmt(r[d], 1)}><Bar v={r[d]} c={c} /></Mb>)}</div>)}</div></Panel></div>
    <section className="panel" style={{ marginTop: 20 }}><div className="row w sb"><h3>Side by side</h3><Seg items={[['p90', 'Per 90'], ['raw', 'Season totals']]} value={S.cmpRaw ? 'raw' : 'p90'} onPick={v => update(() => { S.cmpRaw = v === 'raw'; })} label="Scale" /></div><div className="tw body"><table className="cmp" style={css({ '--n': L.length })}><thead><tr><th />{list.map(({ r, c }) => <th key={r.id} className="n" style={{ color: 'var(--ink)' }}>{square(c)}{ini(r.p)}</th>)}</tr></thead><tbody>
      <Tr label="Minutes played" value={r => r.p.minutes} show={r => <>{fmt(r.p.minutes)} <small>({fmt(r.availableShare)}%)</small></>} />
      {keys.map(k => {
        const season = S.cmpRaw && METRICS[k].kind === 'per90';
        return <Tr key={k} label={METRICS[k].label} neg={METRICS[k].neg} tip={`${METRICS[k].d}. Small figures: possession-adjusted rate where used, then the percentile`} value={r => season ? total(r, k) : scoredValue(r.metrics[k])}
          show={r => { const m = r.metrics[k]; return <>{season ? fmt(total(r, k), k === 'xg' || k === 'xa' ? 1 : 0) : mval(k, m.v)}{num(m.pct) ? <small className="dim"> {num(m.adj) && !season ? `PAdj ${mval(k, m.adj)}, ` : ''}{ord(Math.round(m.pct))}</small> : null}</>; }} />;
      })}
      {Object.keys(POS[pos].tcs).map(k => <Tr key={k} label={`Share of team ${PROCESSES[k].label.toLowerCase()}`} value={r => r.shares[k].v} show={r => pc(r.shares[k].v)} tip={`Share of ${PROCESSES[k].d}`} />)}
      {tier() === 'C' ? <Tr label="With / without" value={() => null} show={() => 'needs match data'} />
        : tier() === 'A' ? <Tr label="Team xG Difference per 90, on / off" value={onOff} show={r => `${sgn(r.p.participation?.onXgd90, 2)} / ${sgn(r.p.participation?.offXgd90, 2)}`} />
          : <Tr label="Points per match with / without" value={onOff} show={r => `${fmt(r.p.participation?.withPpg, 2)} / ${fmt(r.p.participation?.withoutPpg, 2)}`} />}
      {tier() !== 'C' ? <Tr label="Adjusted participation (coefficient)" value={r => r.participation} show={r => num(r.participation) ? <>{sgn(r.participation, 2)} <small className="dim">± {fmt(r.p.participation?.se, 2)}</small></> : 'no comparison possible'} tip="Ridge estimate, adjusted for team-mates, opponents and venue" /> : null}
      <Tr label="Replacement gap" value={r => r.gap} show={r => r.gap == null ? 'no cover to compare' : sgn(r.gap)} /><Tr label="Margin over own squad" value={r => r.standout} show={r => sgn(r.standout)} tip="IPS minus the minutes-weighted IPS of club team-mates" />
      <tr><th>Evidence</th>{L.map(r => <td key={r.id} className="n"><Evi r={r} /></td>)}</tr></tbody></table></div>{anyAdj && !S.cmpRaw ? <p className="note">The large figure is the plain count per 90. PAdj is the same count adjusted for possession; the bold leader and the percentile use it.</p> : null}</section>
    <div className="grid" style={{ marginTop: 20, gridTemplateColumns: `repeat(${L.length},minmax(0,1fr))` }} id="cmps">{L.map(r => { const t = topMetrics(r, 2), l = lowMetric(r), lim = explain(r).limits[r.rank === 1 ? 1 : 0]; return <div key={r.id} className="panel"><h3>{sur(r.p)}</h3><div className="body stack" style={{ fontSize: 14.5 }}><p><b>Stronger:</b> {t.map(m => lc(METRICS[m.k].label)).join(', ') || 'no role metrics available'}</p>{l ? <p><b>Weaker:</b> {lc(METRICS[l.k].label)} ({ord(Math.round(l.pct))} percentile)</p> : null}<p className="muted">{lim}</p></div></div>; })}</div>
    <div className="row w" style={{ marginTop: 20 }}><button className="btn" onClick={() => save(chosen)}>Save this comparison</button>{S.saved.filter(s => s.every(i => P(i))).map(s => <Link key={s.join()} className="tag" style={{ textDecoration: 'none' }} to={path(s)}>{s.map(i => sur(P(i)!.p)).join(' v ')}</Link>)}</div></>;
}

function save(ids: string[]) {
  if (S.saved.some(s => s.join() === ids.join())) return toast('Already saved');
  update(() => { S.saved = [ids, ...S.saved].slice(0, 8); });
  toast(Store.set('saved', S.saved) ? 'Comparison saved in this browser' : 'This browser is blocking storage, so it lasts only until the page is closed');
}

function TradeOff({ L }: { L: Row[] }) {
  const top = (k: 'ips' | 'tcs' | 'ris' | 'cpis') => [...L].sort((a, b) => (b[k] ?? -1) - (a[k] ?? -1)), i = top('ips'), r = top('ris'), t = top('tcs'), c = top('cpis'), N = ({ x }: { x: Row }) => <b>{x.p.name}</b>, o: ReactNode[] = [];
  const dI = (i[0].ips ?? 0) - (r[0].ips ?? 0), dR = (r[0].ris ?? 0) - (i[0].ris ?? 0);
  if (i[0] === r[0]) o.push(<><N x={i[0]} /> leads on both individual performance (IPS {fmt(i[0].ips)}) and team-relative impact (RIS {fmt(i[0].ris)}), so the order does not hinge on that choice.</>);
  else if (dI < 5 && dR < 5) o.push(<>Little separates <N x={i[0]} /> and <N x={r[0]} /> on individual performance ({fmt(i[0].ips)} and {fmt(r[0].ips)}) or team-relative impact ({fmt(i[0].ris)} and {fmt(r[0].ris)}).</>);
  else if (dI < 5) o.push(<><N x={r[0]} /> has the clearer team-relative case (RIS {fmt(r[0].ris)} against {fmt(i[0].ris)} for <N x={i[0]} />) with near-identical individual performance.</>);
  else if (dR < 5) o.push(<><N x={i[0]} /> is the stronger individual performer (IPS {fmt(i[0].ips)} against {fmt(r[0].ips)} for <N x={r[0]} />), and those two are close to level on team-relative impact.</>);
  else o.push(<><N x={i[0]} /> is the stronger individual performer (IPS {fmt(i[0].ips)} against {fmt(r[0].ips)}), while <N x={r[0]} /> appears more important to their own club (RIS {fmt(r[0].ris)} against {fmt(i[0].ris)}). Which one ranks higher depends on how much the question is about {i[0].t.name} and {r[0].t.name} rather than the league.</>);
  if ((t[0].tcs ?? 0) - (t[1].tcs ?? 0) >= 5) o.push(<><N x={t[0]} /> carries the larger share of their own team’s work (TCS {fmt(t[0].tcs)} against {fmt(t[1].tcs)} for {sur(t[1].p)}).</>);
  const g = L.filter(x => x.gap != null).sort((a, b) => b.gap! - a.gap!), low = g[g.length - 1];
  if (g.length > 1 && g[0].gap! - low.gap! >= 5) o.push(<>Cover matters here: the next option at {g[0].t.name} rates {sgn(-g[0].gap!)} points against {sur(g[0].p)}, compared with {sgn(-low.gap!)} at {low.t.name}.</>);
  const a = interval(c[0]), b = interval(c[1]), lead = fmt((c[0].cpis ?? 0) - (c[1].cpis ?? 0), 1);
  if (a && b) o.push(a.lo <= b.hi ? <>The resampling ranges overlap ({fmt(a.lo)}–{fmt(a.hi)} and {fmt(b.lo)}–{fmt(b.hi)}), so the {lead}-point lead over {sur(c[1].p)} is suggestive, not settled.</> : <>The resampling ranges do not overlap, which makes the {lead}-point lead over {sur(c[1].p)} comparatively firm.</>);
  return <>{o.map((x, n) => <p key={n}>{x}</p>)}</>;
}
