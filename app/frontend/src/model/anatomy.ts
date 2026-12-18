/* Score anatomy: the impact score is linear in the percentiles, so every indicator's contribution is exact
   (a Shapley split against a player at the 50th percentile on everything). Clamping to 1-99 is shown as its own line. */
import { METRICS, num, POS, PROCESSES, type Dim, type PartKey, type Row } from '../engine/index.ts';
import { metricText, pc, sgn } from './format.ts';
import { cur, normW, S } from './store.ts';

export interface Term { d: Dim; l: string; pct: number; wt: number; raw: string; v: number }
export interface Anatomy { items: Term[]; base: number; resid: number }

export const PART_NAMES: Record<PartKey, string> = { participation: 'With/without, adjusted', gap: 'Replacement gap', standout: 'Margin over own squad' };

export function anatomyItems(r: Row): Anatomy | null {
  const w = normW(S.cfg.w), C = POS[r.pos], R = cur().rulers, sh = r.p.minutes / (r.p.minutes + S.cfg.k || 1), items: Term[] = [];
  const iR = R[r.pos + 'ips'], tR = R[r.pos + 'tcs'], sR = R[r.pos + 'ris'];
  if (![r.ips, r.tcs, r.ris].every(num) || !iR || !tR || !sR) return null;
  const add = (d: Dim, l: string, pct: number | null, wt: number, f: number, raw: string) => { if (num(pct)) items.push({ d, l, pct, wt, raw, v: w[d] / 100 * f * wt * (pct - 50) }); };

  const ks = Object.keys(C.ips).filter(x => x !== S.cfg.drop && num(r.metrics[x].pct)), W = ks.reduce((a, x) => a + C.ips[x], 0);
  ks.forEach(x => add('ips', METRICS[x].label, r.metrics[x].pct, C.ips[x] / W, 18 * sh / iR.s, metricText(x, r.metrics[x])));

  const tk = Object.keys(C.tcs), a = num(r.shareScore), b = num(r.rateScore), sw = S.cfg.shareWeight / 100;
  for (const [g, fx, lab] of [['shares', a && b ? sw : a ? 1 : 0, 'share'], ['rates', a && b ? 1 - sw : b ? 1 : 0, 'adj. rate']] as const) {
    const k2 = tk.filter(x => num(r[g][x].pct)), W2 = k2.reduce((q, x) => q + C.tcs[x], 0);
    k2.forEach(x => add('tcs', `${PROCESSES[x].label}, ${lab}`, r[g][x].pct, fx * C.tcs[x] / W2, 18 * sh / tR.s, g === 'shares' ? pc(r.shares[x].v) : ''));
  }
  const RW = S.cfg.ris, pk = (['participation', 'gap', 'standout'] as const).filter(x => num(r.parts[x].pct)), W3 = pk.reduce((q, x) => q + RW[x], 0);
  pk.forEach(x => add('ris', PART_NAMES[x], r.parts[x].pct, RW[x] / W3, 18 / sR.s, x === 'participation' ? sgn(r.parts[x].v, 2) : sgn(r.parts[x].v)));

  const D0 = { ips: 50 + 18 * (iR.m + (50 - iR.m) * sh - iR.m2) / iR.s, tcs: 50 + 18 * (tR.m + (50 - tR.m) * sh - tR.m2) / tR.s, ris: 50 + 18 * (50 - sR.m2) / sR.s };
  const base = (['ips', 'tcs', 'ris'] as const).reduce((q, d) => q + w[d] / 100 * D0[d], 0);
  return { items, base, resid: r.cpis! - base - items.reduce((q, x) => q + x.v, 0) };
}
