/* Explanation templates: every sentence is filled from scored data. */
import { METRICS, num, POS, PROCESSES, type Row } from '../engine/index.ts';
import { fmt, lc, metricText, pc, sgn } from './format.ts';
import { aboveText, evidence, sur, topMetrics, topShare, typicalShare } from './players.ts';
import { cohort, interval, isDemo, tier } from './store.ts';

export interface Point { c: string; k: string; t: string }
export interface Explanation { head: string; points: Point[]; limits: string[] }

export function explain(r: Row): Explanation {
  const p = r.p, c = POS[r.pos], n = sur(p), pts: Point[] = [], lim: string[] = [], tm = topMetrics(r), sh = topShare(r), pt = p.participation;
  if (tm.length) pts.push({ c: 'var(--ips)', k: 'ips', t: `${METRICS[tm[0].k].label}: ${metricText(tm[0].k, tm[0])}, ${aboveText(tm[0])} eligible ${c.name.toLowerCase()}.${tm[1] ? ` Next best: ${lc(METRICS[tm[1].k].label)}, ${metricText(tm[1].k, tm[1])}.` : ''}` });
  if (sh) pts.push({ c: 'var(--tcs)', k: 'tcs', t: `Delivers ${pc(sh.v)} of ${r.t.name}’s ${PROCESSES[sh.k].d}. A typical ${c.one} delivers ${pc(typicalShare(r.pos, sh.k))}.` });
  if (pt && tier() === 'A' && num(pt.onXgd90) && num(pt.offXgd90)) pts.push({ c: 'var(--ris)', k: 'part', t: `Team xG Difference (xG − xGA) per 90 is ${sgn(pt.onXgd90, 2)} with ${n} on the pitch and ${sgn(pt.offXgd90, 2)} in the ${fmt(pt.offMin)} minutes without. The regression coefficient after adjusting for team-mates, opponents and venue is ${sgn(pt.adj, 2)}.` });
  if (pt && tier() === 'B' && num(pt.withPpg) && num(pt.withoutPpg)) pts.push({ c: 'var(--ris)', k: 'part', t: `${r.t.name} took ${fmt(pt.withPpg, 2)} points per match in ${pt.nWith} matches with ${n} and ${fmt(pt.withoutPpg, 2)} in ${pt.nWithout} without. The adjusted regression coefficient is ${sgn(pt.adj, 2)} in xG Difference.` });
  if (r.gap != null) pts.push({ c: 'var(--ris)', k: 'gap', t: `Rates ${fmt(Math.abs(r.gap), 0)} points ${r.gap >= 0 ? 'above' : 'below'} the club’s other options in the role (${r.cover.slice(0, 2).map(x => sur(x.p)).join(', ')}${r.cover.length > 2 ? ` and ${r.cover.length - 2} more` : ''}) on individual performance.` });

  const iv = interval(r), two = cohort(r.pos)[r.rank === 1 ? 1 : 0];
  if (r.rank === 1 && two) lim.push(r.cpis! - two.cpis! < 5 ? `Only ${fmt(r.cpis! - two.cpis!, 1)} points ahead of ${two.p.name}, close enough that a different season sample could reverse it.` : `${fmt(r.cpis! - two.cpis!, 1)} points ahead of ${two.p.name}.`);
  if (iv) lim.push(`${isDemo() ? 'Demonstration on synthetic matches: replaying' : 'Replaying'} the season with resampled matches puts the score between ${fmt(iv.lo, 0)} and ${fmt(iv.hi, 0)} in 80% of runs.${r.cpis! >= iv.hi - 2 ? ' The headline score sits at the top of that range, so some slippage should be expected.' : ''}`);
  evidence(r).checks.filter(x => !x.ok).slice(0, 2).forEach(x => lim.push(x.t + `. The evidence check asks for ${x.need}.`));
  lim.push('The estimate is an association in one season, not proof of what would happen if the player left.');
  if (r.pos === 'GK') lim.unshift('A goalkeeper’s share of team saves mostly reflects minutes played, so team contribution says less here than in outfield roles.');

  const scores: [string, number | null][] = [['ips', r.ips], ['tcs', r.pos === 'GK' ? null : r.tcs], ['part', r.parts.participation.pct], ['gap', r.parts.gap.pct]];
  const best = scores.filter(x => num(x[1])).sort((a, b) => b[1]! - a[1]!)[0]?.[0] ?? '';
  const strong: Record<string, string> = {
    ips: 'Among the league’s best in the role, and the club gets the benefit', tcs: `Carries far more of ${r.t.name}’s work than the role usually does`,
    part: `${r.t.name} look like a different side without them`, gap: 'The drop to the next option is the story'
  };
  const modest: Record<string, string> = {
    ips: 'Good individual output, modest estimated team impact', tcs: `Busy within ${r.t.name}, but the rest of the evidence is quieter`,
    part: 'The side does better with them, but their share of the work is modest', gap: 'Better than the cover, close to average for the league'
  };
  const head = (r.cpis ?? 0) < 50 ? modest[best] || 'Close to average for the role' : p.explanation?.headline || strong[best] || 'Solid, steady contributor';
  return { head, points: pts, limits: lim };
}
