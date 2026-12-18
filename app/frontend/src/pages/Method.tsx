import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { mean, METRICS, num, POS, POS_KEYS, PROCESSES, scoredValue, spearman, TIERS, WEIGHT_GRID, type Dim, type Row, type Tier, type Weights } from '../engine/index.ts';
import { Panel } from '../components/charts.tsx';
import { Bar, CheckList, LimList, Mb, PosSeg, Seg, Un } from '../components/ui.tsx';
import { settleForecast } from '../fan/progress.ts';
import { MODULES, moduleOn, selfChecks, type ModuleId } from '../model/checks.ts';
import { fmt, lc, pc } from '../model/format.ts';
import { clubCount, photoCount } from '../model/media.ts';
import { DIM, DIMS } from '../model/players.ts';
import { loadDataset } from '../model/source.ts';
import { BRAND, cohort, cur, DATA, isCustom, isDemo, normW, P, REPORT, resetModel, S, setDataset, tier, update } from '../model/store.ts';
import { toast } from '../model/toast.ts';

const overlap = (x: Dim, y: Dim) => { const a = POS_KEYS.map(cohort).filter(c => c.length > 4).map(c => { const ok = c.filter(r => num(r[x]) && num(r[y])); return spearman(ok.map(r => r[x]!), ok.map(r => r[y]!)); }).filter(num); return a.length ? mean(a) : null; };
const DIMENSIONS: [Dim, simple: string, tech?: string][] = [
  ['ips', 'How good is the player at their own job?', 'Weighted mean of positional percentiles over role metrics, shrunk by minutes.'],
  ['tcs', 'How much of the team’s work runs through them?'],
  ['ris', 'How different is the team around them, and who could step in?']];

const Step = ({ title, simple, tech }: { title: string; simple: ReactNode; tech: ReactNode }) => <div><b>{title}</b><div>{S.method === 'simple' ? simple : tech}</div></div>;
const trad = (k: (typeof POS_KEYS)[number], sep: string) => POS[k].trad.map(m => lc(METRICS[m].label)).join(sep);

export function Method() {
  const simple = S.method === 'simple', pos = S.methodPos, C = POS[pos], v = DATA.validation, w = normW(S.cfg.w), here = useLocation(), at = new URLSearchParams(here.search).get('at');
  const r = [S.worked ? P(S.worked) : undefined, cohort(pos)[0]].find(x => x?.eligible && x.pos === pos);
  useEffect(() => { if (at) document.getElementById(at)?.scrollIntoView(); }, [at, here.key]);
  const rec = v.recovery, demo = isDemo(), c = S.cfg, parts = c.ris.participation + c.ris.gap + c.ris.standout, part = (x: number) => fmt(100 * x / parts);
  const recipe: Partial<Record<Dim, string>> = { tcs: `${c.shareWeight}% season share of team processes, ${100 - c.shareWeight}% possession-adjusted rate of the same processes.`, ris: `${part(c.ris.participation)}% adjusted participation, ${part(c.ris.gap)}% replacement gap, ${part(c.ris.standout)}% margin over own squad.` };
  return <><div className="row w sb" style={{ alignItems: 'flex-end' }}><div><h1>How {BRAND} works</h1><p className="lede">{simple ? 'We look for the players their own clubs leaned on most: good at the job, carrying a large share of the work, and hard to cover for.' : 'A transparent composite index: positional percentiles, team process shares and an adjusted participation estimate, combined with visible weights.'}</p></div><Seg label="Level of detail" items={[['simple', 'Simple explanation'], ['tech', 'Technical explanation']]} value={S.method} onPick={m => update(() => { S.method = m; })} /></div>
    <section className="sec" style={{ marginTop: 34 }}><div className="grid g3">{DIMENSIONS.map(([d, a, b]) => <div key={d} className="panel" style={{ borderTop: `5px solid ${DIM[d].c}` }}><h3>{DIM[d].n}</h3><p style={{ fontSize: 16, color: 'var(--ink)', marginTop: 8 }}>{simple ? a : recipe[d] ?? b}</p><p className="small muted" style={{ marginTop: 10 }}>Counts for {fmt(w[d])}% of the score</p></div>)}</div>
      <p style={{ marginTop: 20, maxWidth: '80ch' }}>{simple ? 'A striker with 12 of a club’s 25 goals can matter more to that club than one with 20 of 80 elsewhere: 48% of the goals against 25%. That shows reliance. It does not prove the first club would collapse without them.' : 'Individual output (IPS) is a rate compared with the league. Contribution (TCS) is volume compared with the team. Team-relative impact (RIS) compares the team with and without the player, and the player with the club’s alternatives. Keeping them apart is what lets the product separate quality from consequence.'}</p></section>

    <section className="sec"><div className="hd"><h2>From raw numbers to a score</h2></div><div className="panel steps">
      <Step title="1. Compare like with like" simple="Players are only judged against others in the same role, and only if they played enough." tech={`Six positional cohorts. Eligibility: ${c.elig.mode === 'share' ? `≥ ${c.elig.value}% of own club’s available minutes` : `≥ ${c.elig.value} minutes`}. A share is fairer than a fixed number when a split season gives clubs different match counts; the fixed option is one click away if the official rules need it.`} />
      <Step title="2. Make the numbers fair" simple="Counts become “per 90 minutes”, so a regular and a rotation player can be compared." tech="x₉₀ = 90 × count / minutes. Rates stay as percentages with at least 5 attempts. Mid-rank percentile within the cohort, reversed for negative indicators. Missing values are excluded and weights rescaled over what is present." />
      <Step title="3. Adjust for opportunity" simple="Defenders in teams that rarely have the ball get more chances to tackle. We correct for that, and always show the plain number next to the corrected one." tech={`Defensive counts inside IPS (tackles, interceptions, recoveries, blocks, clearances) are multiplied by 0.5 / (1 − possession). The same factor applies to out-of-possession rates in TCS, and 0.5 / possession to in-possession rates. Possession is bounded to 25–75%. The IPS adjustment is ${c.padj ? 'on' : 'switched off in the Model lab'}; raw and adjusted values are kept and labelled separately (PAdj).`} />
      <Step title="4. Measure the team share" simple="What portion of the club’s chances, progress or ball-winning came from this player?" tech="share = player count / team count for each process, season-wide, so availability counts. Only fields present for both player and team enter the ratio." />
      <Step title="5. Look at the team without them" simple="We compare the team’s chances with the player on and off the pitch, after allowing for team-mates, opponents and venue." tech="Weighted ridge regression of segment xG difference per 90 on signed player participation, with near-unpenalised club effects and home advantage (λ = 900 minutes). Tier B uses whole matches; tier C omits the term. A player with under 90 club minutes off the pitch gets no estimate. The coefficient is an association, and it can be negative because it is a difference, not raw xG." />
      <Step title="6. Look at the bench" simple="If the next player in line is nearly as good, losing this one hurts less." tech="gap = IPS − minutes-weighted IPS of same-role team-mates outside the starting set. Co-starters are excluded. No alternative means no value, not zero." />
      <Step title="7. Put everything on one ruler" simple="All three parts run from 0 to 100, where 50 is average for the role." tech={`Each composite is shrunk towards the cohort mean by minutes / (minutes + ${c.k}), then set to mean 50, SD 18, bounded 1–99. Equal spread means a 30% weight really has 30% influence. RIS is not shrunk again because ridge already does it.`} />
      <Step title="8. Show the anatomy" simple="Every profile breaks the score into what each statistic added or took away." tech="Because CPIS is linear in the percentiles, contribution = dimension weight × indicator weight × (percentile − 50) × 18 × shrink / SD. That is an exact Shapley split against a role-average player." />
    </div><div className="code" style={{ marginTop: 16 }}>CPIS = {(w.ips / 100).toFixed(2)} × IPS + {(w.tcs / 100).toFixed(2)} × TCS + {(w.ris / 100).toFixed(2)} × RIS{isCustom() ? '     (custom model, default weights are 0.30 / 0.30 / 0.40)' : ''}</div></section>

    <section className="sec"><div className="hd"><div><h2>What counts in each role</h2><p>{C.why}</p></div></div><PosSeg value={pos} onPick={p => update(() => { S.methodPos = p; S.worked = null; })} />
      <div className="grid g2" style={{ marginTop: 18 }}><Panel title="Role metrics and weights" body="tw body" note={`Team processes for this role: ${Object.entries(C.tcs).map(([k, x]) => `${PROCESSES[k].label.toLowerCase()} ${Math.round(x * 100)}%`).join(', ')}.`}><table><tbody>{Object.entries(C.ips).map(([k, x]) => <tr key={k}><td><b style={{ fontWeight: 600 }}>{METRICS[k].label}</b><br /><span className="small muted">{METRICS[k].d}</span></td><td style={{ width: 110 }}><Bar v={x * 300} c="var(--ips)" /></td><td className="n">{Math.round(x * 100)}%</td></tr>)}</tbody></table></Panel>
        <div className="panel"><div className="row w sb"><h3>Worked example</h3>{r ? <select aria-label="Player for the worked example" value={r.id} onChange={e => update(() => { S.worked = e.target.value; })}>{cohort(pos).map(x => <option key={x.id} value={x.id}>{x.p.name} ({x.t.name})</option>)}</select> : null}</div>{r ? <Worked r={r} w={w} /> : <div className="body"><Un>No eligible {C.one} in this dataset.</Un></div>}</div></div></section>

    <section className="sec"><div className="hd"><h2>How we check it</h2></div><div className="grid g2">
      <Panel title="Can it find impact that we planted?" sub={rec ? `The demo statistics are simulated, so each player’s true effect is known. Over ${v.recoveryLeagues || 1} simulated leagues, this is how closely each ranking matched it.` : 'Only possible on simulated data.'}
        note={rec ? <>Average rank correlation, where 1 is perfect. The combined score beat conventional statistics in {v.recoveryWins} of {v.recoveryLeagues} leagues. Three cautions: our simulation shares the model’s view of how impact works; {fmt(rec.cpis, 2)} leaves plenty unexplained; and it <b>cannot show that the possession adjustment works</b>, because the simulation creates defensive actions with the same possession effect that the model removes.{rec.ris >= rec.cpis - .02 ? ` RIS alone (${fmt(rec.ris, 2)}) does at least as well as the full blend here.` : ''}</> : null}>
        {rec ? ([['trad', 'Conventional statistics', 'var(--p0)'], ['ips', 'Individual performance', 'var(--ips)'], ['tcs', 'Team contribution', 'var(--tcs)'], ['ris', 'Team-relative impact', 'var(--ris)'], ['cpis', 'Combined impact score', 'var(--accent)']] as const).map(([k, l, col]) => <Mb key={k} label={l} r={fmt(rec[k], 2)}><Bar v={100 * rec[k]} c={col} /></Mb>) : <Un>This check does not apply to official data, where true impact is unknown.</Un>}</Panel>
      <Panel title="Does it hold still?" note={<>Rank correlations inside roles. High overlap would mean two dimensions measure the same thing.{demo ? ' These come from synthetic matches, so they are demonstrations, not findings.' : ''} Weight, metric-removal and resampling tests are live in the <Link to="/lab">Model lab</Link>.</>}>
        <table><tbody>{([['First half against second half, IPS', v.splitHalf?.ips], ['First half against second half, TCS', v.splitHalf?.tcs], ['Overlap between IPS and TCS', overlap('ips', 'tcs')], ['Overlap between IPS and RIS', overlap('ips', 'ris')], ['Overlap between TCS and RIS', overlap('tcs', 'ris')]] as const).map(([l, x]) => <tr key={l}><td>{l}</td><td className="n"><b>{num(x) ? fmt(x, 2) : 'not supplied'}</b></td></tr>)}</tbody></table></Panel></div></section>

    <section className="sec"><div className="hd"><div><h2>How the robustness figures are made</h2><p>Different questions, different numbers. They should never be read as one.</p></div></div><div className="panel steps">
      <Step title="Conventional baseline" simple="The ranking people would usually quote for the role." tech={`${POS_KEYS.map(k => `${POS[k].name}: ${trad(k, ' + ')}`).join('; ')}. Season totals (rates for percentages), each turned into a percentile within the role, then averaged 50/50. No minutes shrinkage, no possession adjustment and no team context.`} />
      <Step title="Weight sensitivity" simple={`We try ${WEIGHT_GRID.length} different mixes of the three dimensions and count how often each player stays on top.`} tech={`${WEIGHT_GRID.length} scenarios: every combination of IPS, TCS and RIS in steps of 10 points, each at least 10%, totalling 100%. There are C(9,2) = 36 ways to do that. The figure shown is scenarios led ÷ ${WEIGHT_GRID.length}.`} />
      <Step title="Weight map" simple="The triangle shows the leader at every possible mix, not only the tested ones." tech={`The triangle is cut into 676 equal cells and scored at each centre. Its percentages are areas over all mixes, including the edges where a dimension drops towards 0%. The ${WEIGHT_GRID.length} scenarios stay inside a 10% border, so the two percentages differ by design.`} />
      <Step title="Rank agreement" simple="How similar two rankings are, from −1 (reversed) to 1 (identical)." tech="Spearman rank correlation within each role, with tied values given their average rank, then a plain mean over the six roles where one figure is shown." />
      <Step title="Removing a metric" simple="We drop one statistic and score everyone again." tech="The other IPS weights are divided by their new total so they add up to 100%. IPS, replacement gap, squad margin, RIS and the final score are all recalculated, because each depends on IPS." />
      <Step title="Match resampling" simple={demo ? 'A demonstration only, because the matches are synthetic.' : 'We replay the season with a random draw of its matches.'} tech={<>{v.bootstrapDraws ? `${v.bootstrapDraws} bootstrap draws` : 'Bootstrap draws'}: whole matches are sampled with replacement, then totals, percentiles (possession adjustment included) and the ridge model are recalculated with eligibility held fixed. This is uncertainty from the sample of matches, not sensitivity to our weights.{demo ? <b> The current draws come from synthetic matches and say nothing about real players.</b> : ''} Without match records it is switched off.</>} />
    </div></section>
    <section className="sec"><div className="grid g2"><Panel title="What it can say"><LimList items={['Which players combined strong role performance, a large share of team work and better team results around them.', 'How far that conclusion survives different weights, metrics and match samples.', 'Where a squad has little recorded cover behind a regular.']} /></Panel>
      <Panel title="What it cannot say"><LimList items={['That a player caused the results. Line-ups, opponents and injuries are not random.', 'What would happen if a player left, or how they would do at another club.', 'Much about leadership, off-ball positioning or instructions that the data does not record.', 'Anything firm about a goalkeeper who plays nearly every minute: there is no “without” to compare.']} /></Panel></div></section>
    <DataSection /></>;
}

function Worked({ r, w }: { r: Row; w: Weights }) {
  const C = POS[r.pos], ks = Object.keys(C.ips).filter(k => num(r.metrics[k].pct)), av = ks.reduce((s, k) => s + C.ips[k], 0), R = cur().rulers, i = R[r.pos + 'ips'], t = R[r.pos + 'tcs'], s = R[r.pos + 'ris'], k = S.cfg.k, sh = r.p.minutes / (r.p.minutes + k || 1);
  if (!i || !t || !s || ![r.ipsRaw, r.tcsRaw, r.risRaw].every(num)) return <div className="body"><Un>Too few ranked players, or too much missing data, for a worked example.</Un></div>;
  const terms = ks.map(x => `${C.ips[x].toFixed(2)}×${fmt(r.metrics[x].pct, 1)}`), lines: string[] = [];
  for (let n = 0; n < terms.length; n += 3) lines.push(terms.slice(n, n + 3).join(' + '));
  const a = ks.find(x => num(r.metrics[x].adj)), ips = i.m + (r.ipsRaw! - i.m) * sh, tcs = t.m + (r.tcsRaw! - t.m) * sh;
  return <div className="code body" style={{ fontSize: 12.5 }}>{`${a ? `Example metric: ${METRICS[a].label.toLowerCase()}
 ${fmt(r.metrics[a].v, 2)} per 90 × 0.5 / (1 − ${fmt((r.t.possession ?? 50) / 100, 3)}) = ${fmt(scoredValue(r.metrics[a]), 2)} adjusted
     → ${fmt(r.metrics[a].pct, 1)} percentile

` : ''}IPS
 raw = ${lines.join(' +\n       ')}${av < .999 ? `\n       ÷ ${av.toFixed(2)} available weight` : ''}
     = ${fmt(r.ipsRaw, 1)}
 shrink = ${fmt(i.m, 1)} + (${fmt(r.ipsRaw, 1)} − ${fmt(i.m, 1)}) × ${fmt(sh, 2)} = ${fmt(ips, 1)}
 IPS = 50 + 18 × (${fmt(ips, 1)} − ${fmt(i.m2, 1)}) / ${fmt(i.s, 1)} = ${fmt(r.ips, 1)}

TCS
 raw = ${S.cfg.shareWeight}% × ${fmt(r.shareScore, 1)} share + ${100 - S.cfg.shareWeight}% × ${fmt(r.rateScore, 1)} rate = ${fmt(r.tcsRaw, 1)}
 TCS = 50 + 18 × (${fmt(tcs, 1)} − ${fmt(t.m2, 1)}) / ${fmt(t.s, 1)} = ${fmt(r.tcs, 1)}

RIS
 participation ${fmt(r.parts.participation.pct, 1)}, gap ${fmt(r.parts.gap.pct, 1)}, squad margin ${fmt(r.parts.standout.pct, 1)} (percentiles)
 raw = ${fmt(r.risRaw, 1)}${r.risCoverage < 1 ? ' (rescaled over available parts)' : ''}
 RIS = 50 + 18 × (${fmt(r.risRaw, 1)} − ${fmt(s.m2, 1)}) / ${fmt(s.s, 1)} = ${fmt(r.ris, 1)}

CPIS = ${DIMS.map(d => `${(w[d] / 100).toFixed(2)}×${fmt(r[d], 1)}`).join(' + ')} = ${fmt(r.cpis, 1)}`}</div>;
}

const YES = <span className="up">✓ yes</span>, NO = <span className="dim">unavailable</span>;
const CAPABILITIES: [string, ReactNode, ReactNode, ReactNode][] = [['Role percentiles, shares, opportunity adjustment', YES, YES, YES], ['Replacement gap and squad margin', YES, YES, YES], ['Weight map, stability, metric removal', YES, YES, YES], ['With/without and adjusted participation', YES, 'by match, weaker', NO], ['Resampling ranges', YES, YES, NO], ['Form, player-to-team match relationship', YES, YES, NO]];

function DataSection() {
  const t = tier(), demo = isDemo(), assumed = DATA.players.filter(p => p.roleBasis === 'assumed').length;
  return <section className="sec" id="data"><div className="hd"><div><h2>Data status</h2>{demo ? <p><b style={{ color: 'var(--ink)' }}>Demo mode.</b> {DATA.teams.length} real clubs and {DATA.players.length} players from their 2025–26 squads, with synthetic statistics and results. How often each player appears follows their real minutes. Everything else is random: simulated ability is not an opinion about any player, although regular starters are drawn from a slightly higher range and the ten clubs with a known finish are stronger the higher they finished. {assumed} roles are our assumption, because the source says only “defender”, “midfielder” or “central midfielder”. The official dataset replaces all of this.</p> : <p>Source: {DATA.meta.label}{DATA.meta.season ? `, ${DATA.meta.season}` : ''}.</p>}</div></div>
    <div className="grid gm"><div className="panel"><div className="row w sb"><h3>What if the dataset is thinner?</h3><div className="seg" role="group" aria-label="Data tier">{(Object.keys(TIERS) as Tier[]).map(k => <button key={k} aria-pressed={t === k} disabled={k < DATA.maxTier} onClick={() => { update(() => { S.tier = k === DATA.maxTier ? null : k; }); toast(k === DATA.maxTier ? 'Full data restored' : `Showing what tier ${k} would support`); }}>{k}: {TIERS[k].name}</button>)}</div></div><p style={{ marginTop: 10 }}>{TIERS[t].d}.</p>
      <div className="tw body"><table><thead><tr><th>Capability</th><th>A</th><th>B</th><th>C</th></tr></thead><tbody>{CAPABILITIES.map(([name, ...cells]) => <tr key={name}><td>{name}</td>{cells.map((x, i) => <td key={i} className={'ABC'[i] === t ? 'on' : ''}>{x}</td>)}</tr>)}</tbody></table></div></div>
      <Connect /></div>
    <div className="grid g2" style={{ marginTop: 20 }}><Panel title="Automatic data checks" sub="Run on the dataset that is loaded now"><CheckList checks={selfChecks()} /></Panel>
      <Panel title="Event-level modules" sub="The Challenge Announcement says the dataset “may include” event-level records. It does not mention locations, so nothing here is drawn from invented positions." note="The shot map is finished and switches itself on when shots arrive with coordinates. The other two wait for confirmed fields.">
        {(Object.keys(MODULES) as ModuleId[]).map(k => <div key={k} className="row sb" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}><span><b>{MODULES[k].n}</b><br /><span className="small muted">Needs {MODULES[k].need}</span></span><span className="tag">{moduleOn(k) ? 'On' : k === 'shotMap' ? 'Off until the data has it' : 'Not built yet'}</span></div>)}</Panel></div>
    <div className="panel" style={{ marginTop: 20 }}><h3>Picture credits</h3><p>{photoCount} player portraits were collected from FotMob and FilGoal, and {clubCount} club logos from TheSportsDB and FilGoal. They belong to their owners. The right to reuse them has not been confirmed, so check with the organisers before any public launch. Initials or a drawn crest appear when a picture is missing.</p></div></section>;
}

/** Preview of another dataset, in this browser tab only. Nothing is uploaded. */
function Connect() {
  const open = async (file: File) => {
    let raw: unknown;
    try { raw = JSON.parse(await file.text()); } catch { return update(() => { S.loadMsg = { ok: false, title: 'That file is not valid JSON. The current dataset is unchanged.', lines: [] }; }); }
    let errors: string[], warnings: string[] = [];
    try { const r = setDataset(raw); errors = r.errors; warnings = r.warnings; } catch { errors = ['The file does not follow contract v1.0.']; }
    if (!errors.length) settleForecast();
    update(() => {
      if (errors.length) { S.loadMsg = { ok: false, title: 'Not loaded. The current dataset is unchanged.', lines: errors.slice(0, 5) }; return; }
      S.origin = 'file'; resetModel();
      S.loadMsg = { ok: true, title: `Loaded ${DATA.players.length} players and ${DATA.teams.length} clubs at tier ${DATA.maxTier}.`, lines: warnings.length ? [`${warnings.length} warning(s): ${warnings.slice(0, 4).join('; ')}`] : [] };
    });
  };
  const back = async () => {
    try { await loadDataset(); } catch { return update(() => { S.loadMsg = { ok: false, title: 'The original data could not be loaded. Your file is still in use.', lines: [] }; }); }
    update(() => { resetModel(); S.loadMsg = { ok: true, title: 'Original data restored.', lines: [] }; });
  };
  const m = S.loadMsg;
  return <Panel title="Connect a dataset" sub="Load a processed JSON file that follows contract v1.0. Scores, pages and games update together. The file stays in this browser tab." body="body stack">
    <label className="btn pri" style={{ justifySelf: 'start', cursor: 'pointer' }}>Choose JSON file<input type="file" accept=".json,application/json" className="sr" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void open(f); }} /></label>
    <div className="row w"><button className="btn" onClick={downloadTemplate}>Download contract template</button>{S.origin === 'file' ? <button className="btn" onClick={() => void back()}>Return to the original data</button> : null}</div>
    <div role="status">{m ? <><b className={m.ok ? 'up' : 'down'}>{m.title}</b>{m.lines.map((l, i) => <div key={i}>{l}</div>)}</> : null}</div>
    <details><summary>Metric coverage in this dataset</summary><div style={{ marginTop: 8 }}>{Object.entries(REPORT.coverage).map(([k, v]) => <Mb key={k} style={{ padding: '2px 0' }} label={<span className="small">{METRICS[k].label}</span>} r={<span className="small">{pc(v)}</span>}><Bar v={100 * v} c={v >= .95 ? 'var(--p0)' : 'var(--down)'} /></Mb>)}</div></details></Panel>;
}

function downloadTemplate() {
  const t = DATA.teams[0], players = DATA.players.filter(p => p.teamId === t.id).slice(0, 2), { maxTier: _, ...rest } = DATA;
  const o = { ...rest, meta: { ...DATA.meta, source: 'official', label: 'Replace with dataset name' }, teams: [t], players, matches: DATA.matches.slice(0, 1), playerMatches: Object.fromEntries(players.map(p => [p.id, (DATA.playerMatches[p.id] || []).slice(0, 1)])), shots: [], validation: {} };
  const url = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = 'tacticly-contract-template.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
