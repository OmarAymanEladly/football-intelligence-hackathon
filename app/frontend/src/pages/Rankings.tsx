import { useState } from 'react';
import { Link } from 'react-router';
import { METRICS, num, POS, POS_KEYS, type Pos, type Row } from '../engine/index.ts';
import { Bar, ClubSelect, Evi, Modal, Range, SegNav, Who } from '../components/ui.tsx';
import { inCompare, toggleCompare } from '../model/compare.ts';
import { fmt, lc, mval, ord } from '../model/format.ts';
import { DIM, evidence, LENS, matchesQuery } from '../model/players.ts';
import { cohort, interval, PRESETS, resampleFreq, S, setPreset, teamOf, update, type LensId, type PresetId } from '../model/store.ts';
import { Fewer } from './Home.tsx';

const LENSES = (Object.keys(LENS) as LensId[]).map(id => [id, LENS[id].n] as [LensId, string]);
const COLUMNS: ('cpis' | 'ips' | 'tcs' | 'ris')[] = ['cpis', 'ips', 'tcs', 'ris'];
const SORTS = [['cpis', 'Impact'], ['ips', 'IPS'], ['tcs', 'TCS'], ['ris', 'RIS'], ['delta', 'Places gained'], ['min', 'Minutes'], ['trad', 'Conventional'], ['ev', 'Evidence'], ['name', 'Player name']];
const setRk = (o: Partial<typeof S.rk>) => update(() => Object.assign(S.rk, o));

const FILTERS_OFF = { club: '', q: '', min: 0, evidence: '', metric: '', mpct: 0 };
/** Players of one role who pass the filters. Ranks and percentiles still come from the whole role. */
function filtered(pos: Pos, mx: string) {
  const k = S.rk;
  return cohort(pos).filter(r => (!k.club || r.p.teamId === k.club) && matchesQuery(r, k.q) && (r.availableShare ?? 100) >= k.min && (!k.evidence || evidence(r).level === k.evidence) && (!mx || !k.mpct || (r.metrics[mx].pct ?? -1) >= k.mpct));
}

export function Rankings({ pos }: { pos: Pos }) {
  const k = S.rk, metric = k.metric && k.metric in POS[pos].ips ? k.metric : '', [open, setOpen] = useState(false);
  const sort = k.sort === 'metric' ? (metric ? METRICS[metric].label : 'Impact') : SORTS.find(x => x[0] === k.sort)?.[1] ?? 'Impact';
  const active = [k.q.trim() && `“${k.q.trim()}”`, k.club && teamOf(k.club)?.name, k.min > 0 && `played ${k.min}%+`, k.evidence && `${lc(k.evidence)} evidence`, metric && (k.mpct ? `${METRICS[metric].label} ${k.mpct}+ pct` : `with ${lc(METRICS[metric].label)}`)].filter((x): x is string => !!x);
  const shown = filtered(pos, metric).length;
  return <><h1>Player impact rankings</h1><p className="lede">{POS[pos].why}</p>
    <div style={{ margin: '22px 0 16px' }}><SegNav label="Position">{POS_KEYS.map(p => <Link key={p} to={`/rankings/${p}`} aria-current={p === pos ? 'page' : undefined}>{POS[p].name}</Link>)}</SegNav></div>
    <div className="panel"><div className="fbar"><button className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M1 3.5H15M4 8H12M6.5 12.5H9.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>Filters{active.length ? <span className="cnt" aria-label={`${active.length} active`}>{active.length}</span> : null}</button>
      <p className="small muted">Ranked by <b style={{ color: 'var(--ink)' }}>{LENS[k.lens].n.toLowerCase()}</b>, sorted by {lc(sort)} {k.dir < 0 ? '↓' : '↑'}{active.length ? <> · {active.join(' · ')} · <button className="link" onClick={() => setRk(FILTERS_OFF)}>Clear filters</button></> : null}</p></div>
      <div style={{ marginTop: 16 }}><RankTable pos={pos} metric={metric} /></div></div>
    {open ? <Modal title="Filter and sort" close={() => setOpen(false)} foot={<><button className="link" disabled={!active.length} onClick={() => setRk(FILTERS_OFF)}>Clear filters</button><button className="btn pri" onClick={() => setOpen(false)}>{shown ? `Show ${shown} ${shown === 1 ? 'player' : 'players'}` : 'No players match'}</button></>}>
      <div className="filters">
        <label htmlFor="rkl" className="wide">Rank by<select id="rkl" value={k.lens} onChange={e => { const id = e.target.value as LensId; setRk({ lens: id, sort: id, dir: -1 }); }}>{LENSES.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></label>
        <label htmlFor="rkq">Player<input id="rkq" type="search" value={k.q} onChange={e => setRk({ q: e.target.value })} placeholder="Name" /></label>
        <label htmlFor="rkc">Club<ClubSelect id="rkc" value={k.club} onPick={club => setRk({ club })} /></label>
        <label htmlFor="rkm"><span>Played at least <b className="num">{k.min}%</b> of club minutes</span><Range id="rkm" min={0} max={90} step={5} value={k.min} onValue={min => setRk({ min })} /></label>
        <label htmlFor="rke">Evidence<select id="rke" value={k.evidence} onChange={e => setRk({ evidence: e.target.value })}>{['', 'Strong', 'Moderate', 'Limited'].map(x => <option key={x} value={x}>{x || 'Any'}</option>)}</select></label>
        <label htmlFor="rkx">Extra metric<select id="rkx" value={metric} onChange={e => { const v = e.target.value; setRk({ metric: v, mpct: 0, ...(v ? { sort: 'metric', dir: -1 } : k.sort === 'metric' ? { sort: 'cpis' } : {}) }); }}>
          <option value="">None</option>{Object.keys(POS[pos].ips).map(m => <option key={m} value={m}>{METRICS[m].label}</option>)}</select></label>
        {metric ? <label htmlFor="rkp"><span>Metric percentile <b className="num">{k.mpct}+</b></span><Range id="rkp" min={0} max={90} step={10} value={k.mpct} onValue={mpct => setRk({ mpct })} /></label> : null}
        <label htmlFor="rks">Model<select id="rks" value={S.preset ?? ''} onChange={e => { const v = e.target.value as PresetId | ''; if (v) update(() => setPreset(v)); }}>
          {(Object.keys(PRESETS) as PresetId[]).map(id => <option key={id} value={id}>{PRESETS[id].name}</option>)}{S.preset ? null : <option value="">Custom</option>}</select></label>
        <div className="fl wide"><label htmlFor="rko">Sort by</label><span className="row" style={{ gap: 8 }}><select id="rko" value={k.sort} onChange={e => setRk({ sort: e.target.value, dir: e.target.value === 'name' ? 1 : -1 })}>
          {SORTS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}{metric ? <option value="metric">{METRICS[metric].label}</option> : null}</select>
          <button className="ic" aria-label={k.dir < 0 ? 'Highest first. Switch to lowest first' : 'Lowest first. Switch to highest first'} onClick={() => setRk({ dir: -k.dir })}>{k.dir < 0 ? '↓' : '↑'}</button></span></div>
      </div></Modal> : null}</>;
}

function Th({ id, t, sort, c = 'n', tip }: { id: string; t: string; sort: string; c?: string; tip?: string }) {
  const k = S.rk, on = sort === id;
  return <th className={`${c} ${k.lens === id ? 'on' : ''}`} aria-sort={on ? (k.dir < 0 ? 'descending' : 'ascending') : undefined}>
    <button data-tip={tip} onClick={() => setRk(on ? { sort: id, dir: -k.dir } : { sort: id, dir: id === 'name' ? 1 : -1 })}>{t}{on ? (k.dir < 0 ? ' ↓' : ' ↑') : ''}</button></th>;
}

function RankTable({ pos, metric: mx }: { pos: Pos; metric: string }) {
  const k = S.rk, all = cohort(pos), lens = LENS[k.lens].rank, freq = resampleFreq(pos), sort = k.sort === 'metric' && !mx ? 'cpis' : k.sort;
  const delta = (r: Row) => num(r.rankTrad) && num(r[lens]) ? r.rankTrad - r[lens]! : 0;
  const val = (r: Row): number | string => sort === 'name' ? r.p.name : sort === 'min' ? r.p.minutes : sort === 'delta' ? delta(r) : sort === 'ev' ? evidence(r).n : sort === 'metric' ? r.metrics[mx].pct ?? -1 : r[sort as LensId] ?? -1;
  const sorted = filtered(pos, mx).map(r => ({ r, v: val(r) })).sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) * k.dir || a.r.rank! - b.r.rank!).map(x => x.r);
  const total = sorted.length, rows = k.all ? sorted : sorted.slice(0, 10), th = { sort };
  return <>
    <div className="tw"><table className="cards rk"><thead><tr><th className="n">Rank</th><Th {...th} id="name" t="Player" c="" /><Th {...th} id="cpis" t="Impact" tip="Contextual Player Impact Score" /><Th {...th} id="ips" t="IPS" tip="Individual Performance Score" /><Th {...th} id="tcs" t="TCS" tip="Team Contribution Score" /><Th {...th} id="ris" t="RIS" tip="Team-Relative Impact Score" />
      <Th {...th} id="delta" t="vs conventional" tip="Places gained or lost against the conventional-statistics ranking" /><Th {...th} id="min" t="Minutes" /><Th {...th} id="trad" t="Conventional" />{mx ? <Th {...th} id="metric" t={METRICS[mx].label} /> : null}<Th {...th} id="ev" t="Evidence" c="" /><th className="n an">80% range</th><th className="n an">P(#1)</th><th><span className="sr">Compare</span></th></tr></thead><tbody>
      {rows.map(r => {
        const d = delta(r), iv = interval(r), f = freq?.by[r.id], m = mx ? r.metrics[mx] : null, added = inCompare(r.id);
        return <tr key={r.id} className="hov"><td className="n c2" style={{ font: '600 18px var(--disp)' }}>{r[lens] ?? '–'}</td><td className="c10"><Who r={r} /></td>
          {COLUMNS.map(x => <td key={x} data-l={x === 'cpis' ? 'Impact' : DIM[x].s} className={`n c3 ${k.lens === x ? 'on' : ''}`}><div className="sv"><Bar v={r[x]} c={x === 'cpis' ? 'var(--accent)' : DIM[x].c} /><span>{fmt(r[x])}</span></div></td>)}
          <td className="n c4" data-l="Rank Gain">{k.lens === 'trad' || !d ? <span className="dim">–</span> : <span className={d > 0 ? 'up' : 'down'}>{d > 0 ? '▲' : '▼'} {Math.abs(d)}</span>}</td><td className="n c4" data-l="Minutes">{fmt(r.p.minutes)}</td><td data-l="Conventional" className={`n c4 ${k.lens === 'trad' ? 'on' : ''}`}>{fmt(r.trad)}</td>
          {m ? <td className="n c12" data-l={METRICS[mx].label}>{mval(mx, m.v)}<br /><small className="muted">{num(m.adj) ? `PAdj ${mval(mx, m.adj)}, ` : ''}{num(m.pct) ? `${ord(Math.round(m.pct))} pct` : ''}</small></td> : null}
          <td className="c7"><Evi r={r} /></td><td className="n an c6" data-l="80% range">{iv ? `${fmt(iv.lo)}–${fmt(iv.hi)}` : 'n/a'}</td><td className="n an c6" data-l="P(#1)">{f ? `${fmt(f.top1)}%` : 'n/a'}</td>
          <td className="c5 act"><button className="ic" aria-pressed={added} aria-label={`${added ? 'Remove from' : 'Add to'} comparison: ${r.p.name}`} onClick={() => toggleCompare(r.id)}>{added ? 'Added' : 'Compare'}</button></td></tr>;
      })}
      {rows.length ? null : <tr><td colSpan={14} style={{ padding: '26px 10px' }} className="muted">No {POS[pos].one} matches these filters. <button className="link" onClick={() => setRk(FILTERS_OFF)}>Clear filters</button></td></tr>}</tbody></table></div>
    {total > 10 ? <div className="row w" style={{ marginTop: 14 }}><button className="btn" aria-expanded={k.all} onClick={() => setRk({ all: !k.all })}>{k.all ? 'Show the top ten only' : `View all ${total} players`}</button></div>
      : total === all.length ? <div style={{ marginTop: 12 }}><Fewer n={all.length} pos={pos} /></div>
        : total && total < 10 ? <p className="small" style={{ marginTop: 12 }}><b>{total} of {all.length} eligible players match the filters</b>, so fewer than ten are shown.</p> : null}
    <p className="note">Showing {k.all || total <= 10 ? '' : 'the top '}{rows.length} of {all.length} eligible {POS[pos].name.toLowerCase()}. Ranks and percentiles always use all {all.length}, so filtering never changes a score. Impact ties go to the higher RIS, then more minutes; the other rankings use minutes only. The conventional baseline averages two season percentiles for this role: {POS[pos].trad.map(x => lc(METRICS[x].label)).join(' and ')}. “vs conventional” is Rank Gain: conventional rank minus the rank shown.{mx && rows.some(r => num(r.metrics[mx].adj)) ? ' PAdj is the per-90 figure adjusted for possession; the percentile uses it.' : ''} {S.cmp.length ? <Link to={`/compare/${S.cmp.join(',')}`} style={{ fontWeight: 600, color: 'var(--ink)' }}>Open comparison ({S.cmp.length})</Link> : null}</p></>;
}
