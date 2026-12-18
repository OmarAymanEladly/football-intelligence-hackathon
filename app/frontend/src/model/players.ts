/* Names, best and worst metrics, and the five evidence checks. */
import { METRICS, num, POS, type Cell, type MetricCell, type Pos, type Row, type ViewPlayer, type Weights } from '../engine/index.ts';
import { fmt, median } from './format.ts';
import { cur, cached, cohort, DATA, interval, tier, type LensId } from './store.ts';
import type { Dim } from '../engine/index.ts';

type Named = Pick<ViewPlayer, 'name'>;
export const DIM: Record<Dim, { n: string; s: string; c: string }> = {
  ips: { n: 'Individual performance', s: 'IPS', c: 'var(--ips)' },
  tcs: { n: 'Team contribution', s: 'TCS', c: 'var(--tcs)' },
  ris: { n: 'Team-relative impact', s: 'RIS', c: 'var(--ris)' }
};
export const DIMS = Object.keys(DIM) as Dim[];
export const LENS: Record<LensId, { n: string; rank: 'rankTrad' | 'rankIps' | 'rankTcs' | 'rank' }> = {
  trad: { n: 'Conventional', rank: 'rankTrad' }, ips: { n: 'Individual quality', rank: 'rankIps' },
  tcs: { n: 'Team contribution', rank: 'rankTcs' }, cpis: { n: 'Contextual impact', rank: 'rank' }
};

const last = (p: Named) => p.name.split(' ').slice(1).join(' ') || p.name;
const sharedNames = () => cached('sn', () => {
  const n = new Map<string, number>();
  DATA.players.forEach(p => n.set(last(p), (n.get(last(p)) || 0) + 1));
  return n;
});
export const ini = (p: Named) => p.name.includes(' ') ? p.name[0] + '. ' + last(p) : p.name;
/** Surname, with the initial kept for players who share one. */
export const sur = (p: Named) => (sharedNames().get(last(p)) || 0) > 1 ? ini(p) : last(p);

export type RankedCell = Cell & { k: string; pct: number };
export type RankedMetric = MetricCell & { k: string; pct: number };
export const topShare = (r: Row): RankedCell | undefined => Object.keys(POS[r.pos].tcs).map(k => ({ ...r.shares[k], k }))
  .filter((x): x is RankedCell => num(x.v) && num(x.pct)).sort((a, b) => b.pct - a.pct)[0];
const ranked = (r: Row) => Object.keys(POS[r.pos].ips).map(k => ({ ...r.metrics[k], k })).filter((x): x is RankedMetric => num(x.pct));
export const topMetrics = (r: Row, n = 2) => ranked(r).sort((a, b) => b.pct - a.pct).slice(0, n);
export const lowMetric = (r: Row): RankedMetric | undefined => ranked(r).sort((a, b) => a.pct - b.pct)[0];
export const typicalShare = (pos: Pos, k: string) => median(cohort(pos).map(r => r.shares[k].v).filter(num));
export const aboveText = (m: { pct: number }) => `better than ${Math.round(m.pct)}% of`;
export const matchesQuery = (r: Row, q: string) => r.p.name.toLowerCase().includes(q.trim().toLowerCase());
export const metricName = (k: string) => METRICS[k].label;

export interface Check { ok: boolean; t: string; need?: string }
export interface Evidence { n: number; checks: Check[]; level: 'Strong' | 'Moderate' | 'Limited' }
/** Why there is no replacement gap: no team-mate in the role at all, or only players who start beside them. */
export function noCover(r: Row) {
  const beside = Object.values(cur().byId).filter(x => x.id !== r.id && x.pos === r.pos && x.p.teamId === r.p.teamId && x.p.minutes >= 90 && num(x.ips)).map(x => sur(x.p));
  return beside.length ? `${beside.join(' and ')} also ${beside.length > 1 ? 'play' : 'plays'} this role, but as ${beside.length > 1 ? 'fellow starters' : 'a fellow starter'}, not as cover` : 'No same-role team-mate played 90 minutes or more';
}
/** Evidence quality: five plain checks, not a probability. */
export function evidence(r: Row, w?: Weights): Evidence {
  const c: Check[] = [], pt = r.p.participation;
  c.push({ ok: num(r.availableShare) && r.availableShare >= 55, t: num(r.availableShare) ? `Played ${fmt(r.availableShare, 0)}% of the club’s minutes` : 'Share of the club’s minutes is unknown', need: '55% or more' });
  c.push({ ok: r.coverage >= .95, t: r.coverage >= .95 ? 'All role metrics available' : `${Math.round(r.coverage * 100)}% of role metrics available`, need: 'all metrics' });
  if (pt ? num(pt.offMin) : tier() === 'A') c.push({ ok: num(pt?.offMin) && pt.offMin >= 360, t: pt ? `${fmt(pt.offMin)} club minutes without them to compare against` : 'No participation estimate', need: '360 or more' });
  else if (pt ? num(pt.nWithout) : tier() === 'B') c.push({ ok: num(pt?.nWithout) && pt.nWithout >= 4, t: pt ? `${pt.nWithout} matches without them to compare against` : 'No participation estimate', need: '4 or more' });
  else c.push({ ok: false, t: 'No match-level data, so participation cannot be tested', need: 'match records' });
  c.push({ ok: r.gap != null, t: r.gap != null ? `${r.cover.length} same-role team-mate${r.cover.length > 1 ? 's' : ''} to compare with` : noCover(r), need: 'at least one' });
  const iv = interval(r, w);
  c.push({ ok: !!iv && iv.hi - iv.lo <= 26, t: iv ? `80% resampling range spans ${fmt(iv.hi - iv.lo, 0)} points` : 'No resampling range available', need: '26 points or less' });
  const n = c.filter(x => x.ok).length;
  return { n, checks: c, level: n === 5 ? 'Strong' : n >= 3 ? 'Moderate' : 'Limited' };
}
