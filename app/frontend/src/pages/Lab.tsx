import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DEFAULT_CFG, mean, METRICS, num, POS, POS_KEYS, spearman, WEIGHT_GRID, type Dim, type PartKey, type Row, type Weights } from '../engine/index.ts';
import { Panel, Slope, slopeData, WeightMap, weightMap } from '../components/charts.tsx';
import { Avatar, Bar, css, PosSeg, Range, Seg, Slider, Un } from '../components/ui.tsx';
import { fmt } from '../model/format.ts';
import { DIM, DIMS, ini, sur } from '../model/players.ts';
import { base, cohort, cur, isCustom, isDemo, normW, PRESETS, resampleFreq, resetModel, S, scoreWith, setPreset, stab, syncPreset, update, type PresetId } from '../model/store.ts';
import { toast } from '../model/toast.ts';

const PART_LABEL: Record<PartKey, string> = { participation: 'RIS: participation', gap: 'RIS: replacement gap', standout: 'RIS: margin over squad' };
/** Presets may hold small equal weights; sliders work on a 0-100 scale. */
const slider = (w: Weights): Weights => w.ips + w.tcs + w.ris < 50 ? { ips: 33, tcs: 33, ris: 33 } : { ips: Math.round(w.ips), tcs: Math.round(w.tcs), ris: Math.round(w.ris) };

export function Lab() {
  const c = S.cfg, w = slider(c.w), n = normW(c.w), [warn, setWarn] = useState(false);
  const setWeight = (d: Dim, v: number) => {
    const next = { ...w, [d]: v }, empty = next.ips + next.tcs + next.ris <= 0;
    if (empty) next[d] = 5;
    setWarn(empty); update(() => { S.cfg.w = next; syncPreset(); });
  };
  const setPart = (k: PartKey, v: number) => { const next = { ...c.ris, [k]: v }; if (next.participation + next.gap + next.standout <= 0) next[k] = 5; update(() => { S.cfg.ris = next; }); };
  const share = c.elig.mode === 'share';
  return <><h1>Model lab</h1><p className="lede">Every score rests on choices. Change them here and watch which conclusions hold. Changes apply across the whole platform until you restore the default.</p>
    <div className="lab" style={{ marginTop: 24 }}><div className="panel ctl"><div className="row sb"><h3>Assumptions</h3><button className="link small" onClick={() => { update(resetModel); setWarn(false); toast('Default model restored'); }}>Restore default</button></div>
      <div className="stack" style={{ gap: 6, marginTop: 12 }}>{(Object.keys(PRESETS) as PresetId[]).map(id => { const on = S.preset === id, q = normW(PRESETS[id].w); return <button key={id} className="opt" style={{ padding: '7px 12px' }} aria-pressed={on} data-tip={PRESETS[id].d} onClick={() => update(() => setPreset(id))}><i style={{ width: 11, height: 11, borderRadius: '50%', border: `2px solid ${on ? 'var(--accent)' : 'var(--ink3)'}`, background: on ? 'var(--accent)' : undefined }} />{PRESETS[id].name}<span className="m num muted">{DIMS.map(d => fmt(q[d])).join('/')}</span></button>; })}</div>
      {DIMS.map(d => <Slider key={d} id={`w-${d}`} label={DIM[d].n} color={DIM[d].c} min={0} max={100} step={5} value={w[d]} out={`${fmt(n[d])}%`} onValue={v => setWeight(d, v)} />)}
      <p className="small muted" style={{ marginTop: 8 }}>{warn ? <b className="down">At least one dimension needs weight.</b> : 'Weights are always rescaled to total 100%.'}</p>
      <div className="sl" style={{ marginTop: 16 }}><div><label htmlFor="elig">Minimum playing time</label><b>{share ? `${c.elig.value}%` : `${fmt(c.elig.value)} min`}</b></div><Range id="elig" key={c.elig.mode} {...(share ? { min: 10, max: 80, step: 5 } : { min: 200, max: 1800, step: 50 })} value={c.elig.value} onValue={value => update(() => { S.cfg.elig = { ...S.cfg.elig, value }; })} />
        <Seg style={{ justifySelf: 'start', marginTop: 4 }} label="Eligibility rule" items={[['share', 'Share of club minutes'], ['minutes', 'Minutes']]} value={c.elig.mode} onPick={mode => update(() => { S.cfg.elig = { mode, value: mode === 'share' ? 40 : 900 }; })} /></div>
      <details open={S.labOpen} onToggle={e => { S.labOpen = e.currentTarget.open; }}><summary>Inside the dimensions</summary>
        {(Object.keys(PART_LABEL) as PartKey[]).map(k => <Slider key={k} id={`r-${k}`} label={PART_LABEL[k]} color="var(--ris)" min={0} max={100} step={5} value={c.ris[k]} out={c.ris[k]} onValue={v => setPart(k, v)} />)}
        <Slider id="share" label="TCS: share against adjusted rate" color="var(--tcs)" min={0} max={100} step={5} value={c.shareWeight} out={`${c.shareWeight} / ${100 - c.shareWeight}`} onValue={v => update(() => { S.cfg.shareWeight = v; })} />
        <Slider id="k" label="Reliability shrinkage (minutes)" color="var(--accent)" min={0} max={900} step={50} value={c.k} out={c.k} onValue={v => update(() => { S.cfg.k = v; })} />
        <div className="sl" style={{ marginTop: 14 }}><div><span>Possession-adjust defending (PAdj)</span></div><Seg style={{ justifySelf: 'start', marginTop: 4 }} label="Possession adjustment" items={[['off', 'Off'], ['on', 'On']]} value={c.padj ? 'on' : 'off'} onPick={v => { update(() => { S.cfg.padj = v === 'on'; }); toast(v === 'on' ? 'Defensive actions adjusted for possession' : 'Possession adjustment off'); }} />
          <p className="small muted" style={{ marginTop: 4 }}>Scales tackles, interceptions, recoveries, blocks and clearances by the opponent’s share of the ball, so deep-block defenders are not over-credited. On by default.<ResamplingNote /></p></div></details></div>
      <Output /></div></>;
}

/** The resampled scores come with the dataset. They were made with the default rules, so only weights can be changed live. */
export function ResamplingNote() {
  const c = S.cfg, d = DEFAULT_CFG;
  const same = c.padj === d.padj && c.k === d.k && c.shareWeight === d.shareWeight && c.drop === d.drop && JSON.stringify(c.ris) === JSON.stringify(d.ris) && JSON.stringify(c.elig) === JSON.stringify(d.elig);
  return same ? null : <> <b>Resampling ranges follow the dimension weights only.</b> They were calculated with the default rules{c.padj ? '' : ', possession adjustment included'}.</>;
}

function Output() {
  const B = base(), C = cur(), pos = S.labPos, co = cohort(pos), keep = POS_KEYS.filter(k => B.leaders[k]?.id === C.leaders[k]?.id).length;
  const rho = (f: (r: Row) => number | null | undefined, g: (r: Row) => number | null | undefined) => { const v = POS_KEYS.map(k => { const a = C.ranks[k].filter(r => num(f(r)) && num(g(r))); return spearman(a.map(r => f(r)!), a.map(r => g(r)!)); }).filter(num); return v.length ? mean(v) : null; };
  const head = <div><div className="row w sb" style={{ marginBottom: 12 }}><h2>Final Six under these assumptions</h2><span className="muted small">{keep === 6 ? 'All six match the default model' : `${keep} of 6 match the default model`}</span></div>
    <div className="six">{POS_KEYS.map(k => { const r = C.leaders[k], b = B.leaders[k], changed = r?.id !== b?.id; return r ? <Link key={k} to={`/player/${r.id}`} className={changed ? 'chg' : ''}><Avatar r={r} size={56} /><b>{r.p.name}</b><span className="muted">{r.t.name}<br />{POS[k].one}, {fmt(r.cpis, 1)}</span>{changed && b ? <span>Replaces {b.p.name}</span> : null}</Link> : <a key={k}><b>No eligible {POS[k].one}</b></a>; })}</div></div>;
  const agreement = <div className="panel kp"><div><b>{fmt(rho(r => r.cpis, r => B.byId[r.id]?.cpis), 2)}</b><span>rank agreement with the default model (Spearman, averaged over roles; 1 is identical)</span></div><div><b>{fmt(rho(r => r.cpis, r => r.trad), 2)}</b><span>rank agreement with conventional statistics</span></div><div><b>{co.length}</b><span>eligible {POS[pos].name.toLowerCase()} in the reference group</span></div></div>;
  const pick = <PosSeg value={pos} onPick={p => update(() => { S.labPos = p; })} />;
  if (co.length < 3) return <div className="stack" style={{ gap: 20 }}>{head}{agreement}{pick}<Un>Fewer than three {POS[pos].name.toLowerCase()} are eligible under this rule, so there is nothing to compare. Lower the minimum playing time.</Un></div>;

  const st = stab(pos), wm = weightMap(pos), fq = resampleFreq(pos), lead = co[0], leadTop = st[lead.id].top1, custom = isCustom(), area = wm.top.find(x => x.r.id === lead.id);
  const rows = [...co].sort((a, b) => st[b.id].top3 - st[a.id].top3 || a.rank! - b.rank!).slice(0, 10), cols = { display: 'grid', gridTemplateColumns: '1fr 74px 74px', gap: 10 };
  const ablation = Object.keys(POS[pos].ips).map(k => { const a = scoreWith({ ...S.cfg, drop: k }).ranks[pos]; return { k, l: a[0], rho: spearman(a.map(r => r.cpis!), a.map(r => C.byId[r.id].cpis!)) }; });
  const verdict: ReactNode = leadTop >= 85 ? 'a robust pick' : leadTop >= 50 ? 'usually first, but the weights matter' : 'a pick that depends on the weights';
  return <div className="stack" style={{ gap: 20 }}>{head}{agreement}{pick}
    <div className="grid gm"><Panel title="Weight map" sub="Every point in the triangle is a mix of the three dimensions; the colour shows who leads there. Click to try a mix. The dot is the current one. Percentages are shares of the whole triangle."><WeightMap d={wm} onPick={x => update(() => { S.cfg.w = x; syncPreset(); })} />
      <div className="leg" style={{ justifyContent: 'center' }}>{wm.top.map(x => <span key={x.r.id}><i style={css({ '--c': x.c })} />{x.r.p.name} ({x.r.t.name}) {fmt(x.p)}%</span>)}{wm.rest > .5 ? <span><i style={css({ '--c': 'var(--p0)' })} />Others {fmt(wm.rest)}%</span> : null}</div></Panel>
      <Panel title="Who stays near the top?" sub={`Share of scenarios in the top three. “Weight mixes” changes our assumptions; “Resampled” changes which ${isDemo() ? 'synthetic ' : ''}matches were played.`}
        note={<>{lead.p.name} leads {fmt(leadTop)}% of the {WEIGHT_GRID.length} mixes: {verdict}. A frequency across assumptions, not a probability of being the best. The mixes are every 10-point step with at least 10% on each dimension, so this differs from the area on the weight map{area ? ` (${fmt(area.p)}%)` : ''}.<ResamplingNote /></>}>
        <div className="small muted" style={{ ...cols, textAlign: 'right', marginBottom: 6 }}><span /><span>Weight mixes</span><span>Resampled</span></div>
        {rows.map(r => { const f = fq?.by[r.id]; return <div key={r.id} style={{ ...cols, alignItems: 'center', padding: '6px 0' }}><div><Link to={`/player/${r.id}`} style={{ textDecoration: 'none', fontSize: 14 }}>{r.rank}. {ini(r.p)} <span className="dim">{r.t.name}</span></Link><Bar v={st[r.id].top3} c="var(--accent)" /></div><span className="num" style={{ textAlign: 'right' }}>{fmt(st[r.id].top3)}%</span><span className="num muted" style={{ textAlign: 'right' }}>{f ? `${fmt(f.top3)}%` : 'n/a'}</span></div>; })}</Panel></div>
    <div className="grid g2"><Panel title={custom ? 'Default model to current model' : 'Conventional statistics to impact'} sub={`Rank movement, ${POS[pos].name.toLowerCase()}`}><Slope compact d={custom ? slopeData(pos, 'rank', 'rank', 'Default model', 'Current model', B, C) : slopeData(pos)} /></Panel>
      <Panel title="Take one metric away" sub="One role metric is dropped, the remaining weights are rescaled to 100%, and every score is recalculated. Rank agreement is Spearman’s correlation with the full model." body="body tw"><table><thead><tr><th>Without</th><th>Leader</th><th className="n">Rank agreement</th></tr></thead><tbody>
        {ablation.map(a => <tr key={a.k}><td>{METRICS[a.k].label}</td><td>{a.l.id === lead.id ? <span className="muted">{sur(a.l.p)}, unchanged</span> : <b>{sur(a.l.p)}</b>}</td><td className="n">{fmt(a.rho, 2)}</td></tr>)}</tbody></table></Panel></div></div>;
}
