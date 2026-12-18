import { Link } from 'react-router';
import { num, POS, POS_KEYS, type Row } from '../engine/index.ts';
import { Scatter } from '../components/charts.tsx';
import { Avatar, ClubSelect, Dot, Evi, EvList, Legend, PosSegAll, Seg, Slider, Un, Who, WhyClass } from '../components/ui.tsx';
import { CLASS_IDS, classify, CLS, clsDef } from '../model/classify.ts';
import { inCompare, toggleCompare } from '../model/compare.ts';
import { explain } from '../model/explain.ts';
import { fmt, ord, sgn } from '../model/format.ts';
import { cohort, cur, DEFAULT_CLS, P, S, update, type ClassId, type Thresholds } from '../model/store.ts';
import { toast } from '../model/toast.ts';

const setDisc = (o: Partial<typeof S.disc>) => update(() => Object.assign(S.disc, o));
const setCls = (o: Partial<Thresholds>) => update(() => Object.assign(S.cls, o));
const pct = (v: number | null | undefined) => num(v) ? `${ord(Math.floor(v))} pct` : 'n/a';

export function Discover() {
  const d = S.disc, c = S.cls;
  return <><h1>Impact discovery</h1><p className="lede">Every ranked player gets one label from the rules below. Move a threshold and the labels and the explanations change together.</p>
    <div className="grid gm" style={{ marginTop: 22 }}><div className="panel"><h3>What the labels mean</h3><div className="body"><Definitions /></div></div>
      <div className="panel"><div className="row sb"><h3>Thresholds</h3><button className="link small" onClick={() => { setCls(DEFAULT_CLS); toast('Default thresholds restored'); }}>Restore defaults</button></div>
        <Seg style={{ marginTop: 12 }} label="Threshold scale" value={c.basis} onPick={basis => setCls({ basis })} items={[['pct', 'Percentile within role', '75 means the top quarter of the role'], ['score', 'Score 0–100', 'Average 50, standard deviation 18. 75 is about the top 8%']]} />
        <Slider id="c-ips" label="High individual performance (IPS)" min={40} max={95} step={5} value={c.ips} out={c.ips} onValue={ips => setCls({ ips })} />
        <Slider id="c-ris" label="High team-relative impact (RIS)" min={40} max={95} step={5} value={c.ris} out={c.ris} onValue={ris => setCls({ ris })} />
        <Slider id="c-gain" label="Rank Gain for a hidden gem" min={1} max={10} step={1} value={c.gain} out={`+${c.gain}`} onValue={gain => setCls({ gain })} />
        <Slider id="c-min" label="Minimum playing time" min={40} max={90} step={5} value={c.min} out={`${c.min}%`} onValue={min => setCls({ min })} />
        <Slider id="c-ev" label="Evidence checks passed" min={1} max={5} step={1} value={c.ev} out={`${c.ev} of 5`} onValue={ev => setCls({ ev })} />
        <p className="note">Our starting points, not official requirements. Percentiles are the default because 75 then means the same in every role: the top quarter.</p></div></div>
    <section className="panel" style={{ marginTop: 20 }}><h3>Rank Gain = conventional rank − contextual impact rank</h3><p style={{ maxWidth: '90ch' }}>18th on conventional numbers and 1st on impact is 18 − 1 = +17. A positive gain means team context moves the player up. On its own it does not make a hidden gem: a player who climbs from 30th to 20th has gained ten places and is still low. A gem needs high team-relative impact, individual numbers that do not already stand out, and the gain.</p></section>
    <div className="panel" style={{ marginTop: 20 }}><div className="filters"><div className="fl">Role<PosSegAll value={d.pos} onPick={pos => setDisc({ pos })} /></div><label htmlFor="dc">Club<ClubSelect id="dc" value={d.club} onPick={club => setDisc({ club })} /></label>
      <label htmlFor="dk">Label<select id="dk" value={d.cat} onChange={e => setDisc({ cat: e.target.value as ClassId | '' })}><option value="">All labels</option>{CLASS_IDS.map(k => <option key={k} value={k}>{CLS[k].n}</option>)}</select></label>
      <Seg items={[['chart', 'Chart'], ['table', 'Table']]} value={d.table ? 'table' : 'chart'} onPick={v => setDisc({ table: v === 'table' })} label="View" /></div>
      <div style={{ marginTop: 18 }}><Results /></div></div></>;
}

function Definitions() {
  const n: Partial<Record<ClassId, number>> = {}, ranked = POS_KEYS.flatMap(cohort), out = Object.values(cur().byId).filter(r => !r.eligible).length;
  ranked.forEach(r => { const k = classify(r).id; n[k] = (n[k] || 0) + 1; });
  return <>{CLASS_IDS.map(k => <button key={k} className="cdef" aria-pressed={S.disc.cat === k} onClick={() => setDisc({ cat: S.disc.cat === k ? '' : k })}><Dot k={k} /><span><b>{CLS[k].n}</b><br /><span className="small muted">{clsDef(k)}</span></span><span className="num">{n[k] || 0}</span></button>)}
    <p className="note">Counts are ranked players. Another {out} played too little to be ranked, so they have no label at all.</p></>;
}

function Results() {
  const d = S.disc, label = new Map(POS_KEYS.flatMap(cohort).map(r => [r.id, classify(r).id]));
  const rows = POS_KEYS.flatMap(cohort).filter(r => num(r.ips) && num(r.ris) && (!d.pos || r.pos === d.pos) && (!d.club || r.p.teamId === d.club) && (!d.cat || label.get(r.id) === d.cat));
  if (!rows.length) return <Un>No player matches these filters. <button className="link" onClick={() => setDisc({ pos: '', club: '', cat: '' })}>Clear the filters</button></Un>;
  const gems = rows.filter(r => label.get(r.id) === 'gem').sort((a, b) => b.gain! - a.gain! || b.ris! - a.ris!);
  const s = P(rows.some(r => r.id === d.sel) ? d.sel! : gems[0]?.id ?? [...rows].sort((a, b) => b.cpis! - a.cpis!)[0].id)!;
  const order = (r: Row) => CLASS_IDS.indexOf(label.get(r.id)!);
  return <div className="grid gm">{d.table ? <div className="tw"><table className="cards"><thead><tr><th>Player</th><th>Role</th><th className="n">IPS</th><th className="n">RIS</th><th className="n">Conventional rank</th><th className="n">Impact rank</th><th className="n">Rank Gain</th><th>Label</th></tr></thead><tbody>
    {[...rows].sort((a, b) => order(a) - order(b) || b.cpis! - a.cpis!).map(r => <tr key={r.id} className="hov"><td className="c12"><Who r={r} size={30} /></td><td className="c4" data-l="Role">{POS[r.pos].one}</td><td className="n c4" data-l="IPS">{fmt(r.ips)}<br /><small className="muted">{pct(r.ipsPct)}</small></td><td className="n c4" data-l="RIS">{fmt(r.ris)}<br /><small className="muted">{pct(r.risPct)}</small></td><td className="n c4" data-l="Conv. rank">{r.rankTrad}</td><td className="n c4" data-l="Impact rank">{r.rank}</td><td className="n c4" data-l="Rank Gain">{r.gain ? sgn(r.gain) : 0}</td><td className="c12" data-l="Label"><button className="link" onClick={() => setDisc({ sel: r.id, table: false })}>{CLS[label.get(r.id)!].n}</button></td></tr>)}</tbody></table></div>
    : <div><Scatter rows={rows} sel={s.id} onPick={sel => setDisc({ sel })} /><div style={{ marginTop: 8 }}><Legend items={[['var(--ris)', 'Hidden gems area'], ['var(--p0)', 'Other players'], ['var(--accent)', 'Selected']]} /></div><p className="small muted" style={{ marginTop: 6 }}>{rows.length} players. Larger dots played more minutes. The chart splits at the positional average (50). The labels use the stricter thresholds above, so a player’s area and label can differ.</p></div>}
    <div className="stack"><div className="stack" style={{ gap: 12 }}><div className="row" style={{ gap: 16 }}><Avatar r={s} size={84} /><div><h2>{s.p.name}</h2><p className="small muted">{s.t.name}, {POS[s.pos].one}</p><p style={{ marginTop: 6 }} className="row w"><span className="tag"><Dot k={label.get(s.id)!} />{CLS[label.get(s.id)!].n}</span><Evi r={s} /></p></div></div>
      <div><h3>Why this classification?</h3><div style={{ marginTop: 8 }}><WhyClass r={s} /></div></div><details><summary>Supporting football evidence</summary><div className="why" style={{ marginTop: 10 }}><EvList points={explain(s).points} /></div></details>
      <div className="row w"><Link className="btn pri" to={`/player/${s.id}`}>Open profile</Link><button className="btn" aria-pressed={inCompare(s.id)} onClick={() => toggleCompare(s.id)}>{inCompare(s.id) ? 'In comparison' : 'Add to comparison'}</button></div></div>
      {gems.length ? <div style={{ marginTop: 14 }}><h3>Hidden gems in view</h3><div className="stack" style={{ marginTop: 10, gap: 4 }}>{gems.slice(0, 5).map(r => <button key={r.id} className="opt" style={{ padding: '8px 12px' }} onClick={() => setDisc({ sel: r.id })}><Avatar r={r} size={34} /><span>{r.p.name}<small className="muted" style={{ display: 'block', fontWeight: 400 }}>{r.t.name}, {POS[r.pos].one}</small></span><span className="m num muted">Rank Gain {sgn(r.gain)} ({r.rankTrad} → {r.rank})</span></button>)}</div></div> : <p className="muted">No hidden gems in the current view.</p>}</div></div>;
}
