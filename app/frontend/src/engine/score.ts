/* Everything on every page comes from scoreLeague(dataset, config). Pure functions, no DOM. */
import { METRICS, PADJ, POS, POS_KEYS, PROCESSES } from './config.ts';
import type { Config, Maybe, MetricCell, PartKey, Player, Pos, Row, Scored, ScoringInput, Stability, Team, ViewPlayer, Weights } from './types.ts';

export const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
export const sdev = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

type HasStats = Pick<Player, 'minutes' | 'stats'>;

export function metricValue(p: HasStats, key: string): number | null {
  const m = METRICS[key], s = p.stats || {};
  if (!p.minutes) return null;
  if (m.kind === 'per90') { const v = s[m.f!]; return num(v) ? v * 90 / p.minutes : null; }
  if (m.kind === 'rate') { const a = s[m.num!], b = s[m.den!]; return num(a) && num(b) && b >= 5 ? 100 * a / b : null; }
  const a = s[m.a!], b = s[m.b!];
  return num(a) && num(b) ? (a - b) * 90 / p.minutes : null;
}

const possessionOf = (t: Pick<Team, 'possession'>) => num(t.possession) ? clamp(t.possession / 100, .25, .75) : .5;

/** Player's share of a team process. Only fields present for BOTH player and team are summed. */
export function processShare(p: HasStats, t: Pick<Team, 'totals'>, key: string): number | null {
  let a = 0, b = 0, ok = false;
  for (const f of PROCESSES[key].f) {
    const x = p.stats?.[f], y = t.totals?.[f];
    if (num(x) && num(y)) { a += x; b += y; ok = true; }
  }
  return ok && b > 0 ? a / b : null;
}
export function processRate(p: HasStats, t: Team, key: string): number | null {
  const P = PROCESSES[key];
  let a = 0, ok = false;
  for (const f of P.f) { const x = p.stats?.[f]; if (num(x)) { a += x; ok = true; } }
  if (!ok || !p.minutes) return null;
  const poss = possessionOf(t);
  return a * 90 / p.minutes * (P.ctx === 'off' ? .5 / (1 - poss) : P.ctx === 'on' ? .5 / poss : 1);
}

/** Mid-rank percentile of v within the reference values. */
export function pctRank(v: Maybe<number>, ref: number[], neg?: boolean): number | null {
  if (!num(v) || ref.length < 3) return null;
  let lo = 0, eq = 0;
  for (const r of ref) { if (r < v) lo++; else if (r === v) eq++; }
  const p = 100 * (lo + eq / 2) / ref.length;
  return neg ? 100 - p : p;
}
/** Weighted mean that re-weights over whatever is available and reports coverage. Missing is never zero. */
export function weighted(parts: { w: number; v: Maybe<number> }[]) {
  let s = 0, w = 0, all = 0;
  for (const x of parts) { all += x.w; if (num(x.v)) { s += x.w * x.v; w += x.w; } }
  return { v: w > 0 ? s / w : null, coverage: all ? w / all : 0 };
}
export type Composite = { ips: Maybe<number>; tcs: Maybe<number>; ris: Maybe<number> };
export const combine = (c: Composite, w: Weights) =>
  weighted([{ w: w.ips, v: c.ips }, { w: w.tcs, v: c.tcs }, { w: w.ris, v: c.ris }]).v;

/** The figure percentiles and scores are built on: possession-adjusted where that applies, raw otherwise. */
export const scoredValue = (m: MetricCell) => m.adj ?? m.v;

const byMinutes = (a: Row, b: Row) => b.p.minutes - a.p.minutes || (a.id < b.id ? -1 : 1);
const tieBreak = (a: Row, b: Row) => (b.ris ?? 0) - (a.ris ?? 0) || byMinutes(a, b);
const PARTS: PartKey[] = ['participation', 'gap', 'standout'];

const emptyRow = (p: ViewPlayer, t: Team, eligible: boolean, availableShare: number | null): Row => ({
  p, t, id: p.id, pos: p.position as Pos, eligible, availableShare, metrics: {}, shares: {}, rates: {},
  parts: { participation: { v: null, pct: null }, gap: { v: null, pct: null }, standout: { v: null, pct: null } },
  ipsRaw: null, tcsRaw: null, risRaw: null, ips: null, tcs: null, ris: null, cpis: null, coverage: 0, risCoverage: 0,
  shareScore: null, rateScore: null, trad: 0, cover: [], coverIps: null, gap: null, standout: null, participation: null
});

export function scoreLeague(DS: ScoringInput, cfg: Config, opts: { eligible?: Set<string> } = {}): Scored {
  const T = Object.fromEntries(DS.teams.map(t => [t.id, t]));
  const R: Scored = { byId: {}, ranks: {} as Scored['ranks'], leaders: {} as Scored['leaders'], rulers: {}, cfg };
  const rows = DS.players.filter(p => p.position && POS[p.position] && T[p.teamId]).map(p => {
    const t = T[p.teamId], availableShare = t.minutesAvailable ? 100 * p.minutes / t.minutesAvailable : null;
    const eligible = opts.eligible ? opts.eligible.has(p.id)
      : cfg.elig.mode === 'minutes' || availableShare == null ? p.minutes >= (cfg.elig.mode === 'minutes' ? cfg.elig.value : 900)
        : availableShare >= cfg.elig.value;
    return R.byId[p.id] = emptyRow(p, t, eligible, availableShare);
  });

  /* put a raw composite on the common ruler: shrink by minutes, then mean 50 / SD 18 within position */
  const ruler = (list: Row[], cohort: Row[], out: 'ips' | 'tcs' | 'ris', shrink: boolean) => {
    const raw = `${out}Raw` as const;
    const ref = cohort.map(r => r[raw]).filter(num);
    if (ref.length < 3) { list.forEach(r => { r[out] = null; }); return; }
    const m = mean(ref);
    const sh = (r: Row) => { const v = r[raw]; return shrink && num(v) ? m + (v - m) * r.p.minutes / (r.p.minutes + cfg.k || 1) : v; };
    const vals = cohort.map(sh).filter(num), m2 = mean(vals), s = sdev(vals) || 1;
    R.rulers[cohort[0].pos + out] = { m, m2, s };
    list.forEach(r => { const v = sh(r); r[out] = num(v) ? clamp(50 + 18 * (v - m2) / s, 1, 99) : null; });
  };

  for (const pos of POS_KEYS) {
    const C = POS[pos], list = rows.filter(r => r.pos === pos), cohort = list.filter(r => r.eligible);
    const keys = Object.keys(C.ips), tk = Object.keys(C.tcs);
    for (const k of new Set([...keys, ...C.trad])) {
      list.forEach(r => {
        const v = metricValue(r.p, k);
        r.metrics[k] = { v, adj: cfg.padj && PADJ.has(k) && num(v) ? v * .5 / (1 - possessionOf(r.t)) : null, pct: null };
      });
      const ref = cohort.map(r => scoredValue(r.metrics[k])).filter(num);
      list.forEach(r => { r.metrics[k].pct = pctRank(scoredValue(r.metrics[k]), ref, METRICS[k].neg); });
    }
    list.forEach(r => {
      const x = weighted(keys.filter(k => k !== cfg.drop).map(k => ({ w: C.ips[k], v: r.metrics[k].pct })));
      r.ipsRaw = x.v; r.coverage = x.coverage;
    });
    ruler(list, cohort, 'ips', true);
    for (const k of Object.keys(PROCESSES)) list.forEach(r => {
      r.shares[k] = { v: processShare(r.p, r.t, k), pct: null }; r.rates[k] = { v: processRate(r.p, r.t, k), pct: null };
    });
    for (const k of tk) for (const g of ['shares', 'rates'] as const) {
      const ref = cohort.map(r => r[g][k].v).filter(num);
      list.forEach(r => { r[g][k].pct = pctRank(r[g][k].v, ref); });
    }
    list.forEach(r => {
      r.shareScore = weighted(tk.map(k => ({ w: C.tcs[k], v: r.shares[k].pct }))).v;
      r.rateScore = weighted(tk.map(k => ({ w: C.tcs[k], v: r.rates[k].pct }))).v;
      r.tcsRaw = weighted([{ w: cfg.shareWeight, v: r.shareScore }, { w: 100 - cfg.shareWeight, v: r.rateScore }]).v;
    });
    ruler(list, cohort, 'tcs', true);
    /* conventional view: season totals of the headline stats people usually quote, never possession-adjusted */
    for (const k of C.trad) {
      const tot = (r: Row) => METRICS[k].kind === 'per90' ? r.p.stats?.[METRICS[k].f!] : r.metrics[k].v;
      const ref = cohort.map(tot).filter(num);
      list.forEach(r => { r.trad += (pctRank(tot(r), ref) ?? 50) / C.trad.length; });
    }
  }

  /* team-relative pieces need every role's IPS first */
  const byTeam: Record<string, Row[]> = {};
  rows.forEach(r => (byTeam[r.p.teamId] ??= []).push(r));
  const wmean = (a: Row[]) => { const w = a.reduce((s, r) => s + r.p.minutes, 0); return w ? a.reduce((s, r) => s + r.p.minutes * r.ips!, 0) / w : null; };
  rows.forEach(r => {
    const mates = byTeam[r.p.teamId].filter(x => x !== r && num(x.ips) && x.p.minutes >= 90);
    const role = byTeam[r.p.teamId].filter(x => x.pos === r.pos).sort((a, b) => b.p.minutes - a.p.minutes);
    const starters = new Set(role.slice(0, POS[r.pos].slots));
    r.cover = mates.filter(x => x.pos === r.pos && (!starters.has(r) || !starters.has(x)));
    r.coverIps = r.cover.length ? wmean(r.cover) : null;
    r.gap = num(r.ips) && num(r.coverIps) ? r.ips - r.coverIps : null;
    const tm = mates.length ? wmean(mates) : null;
    r.standout = num(r.ips) && num(tm) ? r.ips - tm : null;
    const adj = r.p.participation?.adj;
    r.participation = num(adj) ? adj : null;
  });

  for (const pos of POS_KEYS) {
    const list = rows.filter(r => r.pos === pos), cohort = list.filter(r => r.eligible);
    for (const k of PARTS) {
      const ref = cohort.map(r => r[k]).filter(num);
      list.forEach(r => { r.parts[k] = { v: r[k], pct: pctRank(r[k], ref) }; });
    }
    list.forEach(r => { const x = weighted(PARTS.map(k => ({ w: cfg.ris[k], v: r.parts[k].pct }))); r.risRaw = x.v; r.risCoverage = x.coverage; });
    ruler(list, cohort, 'ris', false);
    list.forEach(r => { r.cpis = combine(r, cfg.w); });
    /* only the impact ranking may use RIS to split ties; the other lists must stay independent of it */
    const order = (k: 'cpis' | 'ips' | 'tcs' | 'ris' | 'trad') => cohort.filter(r => num(r[k])).sort((a, b) => b[k]! - a[k]! || (k === 'cpis' ? tieBreak(a, b) : byMinutes(a, b)));
    for (const [k, name] of [['cpis', 'rank'], ['ips', 'rankIps'], ['tcs', 'rankTcs'], ['ris', 'rankRis'], ['trad', 'rankTrad']] as const) {
      order(k).forEach((r, i) => { r[name] = i + 1; });
    }
    R.ranks[pos] = order('cpis');
    R.leaders[pos] = R.ranks[pos][0] || null;
    R.ranks[pos].forEach(r => {
      const n = r.n = R.ranks[pos].length, q = (rank: number) => 100 * (n - rank + .5) / n;
      r.percentile = Math.round(q(r.rank!));
      r.ipsPct = r.rankIps ? q(r.rankIps) : null;
      r.tcsPct = r.rankTcs ? q(r.rankTcs) : null;
      r.risPct = r.rankRis ? q(r.rankRis) : null;
      r.gain = r.rankTrad && r.rank ? r.rankTrad - r.rank : null;
    });
  }
  return R;
}

export function spearman(a: number[], b: number[]): number | null {
  const rk = (v: number[]) => {
    const s = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), o: number[] = [];
    for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; for (let k = i; k < j; k++) o[s[k][1]] = (i + j - 1) / 2; i = j; }
    return o;
  };
  if (a.length < 3) return null;
  const x = rk(a), y = rk(b), mx = mean(x), my = mean(y);
  let n = 0, dx = 0, dy = 0;
  x.forEach((v, i) => { n += (v - mx) * (y[i] - my); dx += (v - mx) ** 2; dy += (y[i] - my) ** 2; });
  return dx && dy ? n / Math.sqrt(dx * dy) : null;
}

/** The 36 weight scenarios: every mix in steps of 10 points where each dimension has at least 10% and the three total 100%. */
export const WEIGHT_GRID: Weights[] = (() => {
  const g: Weights[] = [];
  for (let a = 10; a <= 80; a += 10) for (let b = 10; a + b <= 90; b += 10) g.push({ ips: a, tcs: b, ris: 100 - a - b });
  return g;
})();

export function stability(cohort: Row[]): Record<string, Stability> {
  const out: Record<string, Stability> = {};
  cohort.forEach(r => { out[r.id] = { top1: 0, top3: 0, best: 999, worst: 0 }; });
  for (const w of WEIGHT_GRID) {
    cohort.map(r => ({ r, v: combine(r, w)! })).sort((a, b) => b.v - a.v || tieBreak(a.r, b.r)).forEach(({ r }, i) => {
      const o = out[r.id];
      if (i === 0) o.top1++;
      if (i < 3) o.top3++;
      o.best = Math.min(o.best, i + 1); o.worst = Math.max(o.worst, i + 1);
    });
  }
  for (const o of Object.values(out)) { o.top1 = 100 * o.top1 / WEIGHT_GRID.length; o.top3 = 100 * o.top3 / WEIGHT_GRID.length; }
  return out;
}
