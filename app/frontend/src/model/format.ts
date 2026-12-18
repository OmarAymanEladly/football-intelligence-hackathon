import { METRICS, num, type Maybe, type MetricCell } from '../engine/index.ts';

export const fmt = (v: Maybe<number>, d = 0) => num(v) ? v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }) : 'n/a';
export const sgn = (v: Maybe<number>, d = 0) => num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), d) : 'n/a';
export const pc = (v: Maybe<number>) => num(v) ? fmt(100 * v, 0) + '%' : 'n/a';
export const lc = (s: string) => s.toLowerCase().replace(/\bxg\b/g, 'xG').replace(/\bxa\b/g, 'xA');
export const ord = (n: Maybe<number>) => {
  if (!num(n)) return 'n/a';
  const v = n % 100;
  return n + (v > 10 && v < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
};
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const join = (a: string[]) => a.join(', ');
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

/** A metric value in its own unit: percentages with %, differences with a sign. */
export const mval = (k: string, v: Maybe<number>) =>
  !num(v) ? 'n/a' : METRICS[k].kind === 'rate' ? fmt(v, 1) + '%' : METRICS[k].kind === 'diff90' ? sgn(v, 2) : fmt(v, 2);
export const per90 = (k: string) => METRICS[k].kind === 'rate' ? '' : ' per 90';
/** Empty when the metric is not possession-adjusted, so an adjusted figure is never shown without its label. */
export const adjNote = (k: string, m: MetricCell) => num(m.adj) ? `${mval(k, m.adj)} possession-adjusted` : '';
/** Raw value with its unit, followed by the adjusted one when the score uses it. */
export const metricText = (k: string, m: MetricCell) => `${mval(k, m.v)}${per90(k)}${num(m.adj) ? ` (${adjNote(k, m)})` : ''}`;
