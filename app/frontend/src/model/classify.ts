/* ---- Player classification ----
   Rules are tested in this order and the first match wins, so every player gets exactly one label and the same
   data and thresholds always give the same answer. Evidence is checked first: "not enough evidence" is never
   confused with "low impact". */
import { num, type Maybe, type Row, type Weights } from '../engine/index.ts';
import { fmt, ord, sgn } from './format.ts';
import { evidence, type Check } from './players.ts';
import { S, type ClassId, type Thresholds } from './store.ts';

export const CLS: Record<ClassId, { n: string; c: string }> = {
  essential: { n: 'Essential player', c: 'var(--p1)' }, gem: { n: 'Hidden gem', c: 'var(--p2)' }, known: { n: 'Known high impact', c: 'var(--p3)' },
  strong: { n: 'Strong individual', c: 'var(--ips)' }, lower: { n: 'Lower relative impact', c: 'var(--p0)' }, insufficient: { n: 'Insufficient evidence', c: 'none' }
};
export const CLASS_IDS = Object.keys(CLS) as ClassId[];

export const clsDef = (id: ClassId, c: Thresholds = S.cls) => {
  const u = c.basis === 'pct' ? 'percentile' : 'score';
  return {
    essential: `IPS ${u} ≥ ${c.ips} and RIS ${u} ≥ ${c.ris}`,
    gem: `IPS ${u} < ${c.ips}, RIS ${u} ≥ ${c.ris}, and Rank Gain ≥ +${c.gain}`,
    known: `IPS ${u} < ${c.ips}, RIS ${u} ≥ ${c.ris}, but Rank Gain below +${c.gain}: conventional numbers already rate them about as highly`,
    strong: `IPS ${u} ≥ ${c.ips} and RIS ${u} < ${c.ris}`,
    lower: `IPS ${u} < ${c.ips} and RIS ${u} < ${c.ris}`,
    insufficient: `Under ${c.min}% of club minutes, fewer than ${c.ev} of 5 evidence checks passed, or a missing score. Tested first, and it is not a low rating`
  }[id];
};

export interface Classified { id: ClassId; n: string; c: string; checks: Check[] }
export function classify(r: Row, c: Thresholds = S.cls, w?: Weights): Classified {
  if (!r.eligible) return { id: 'insufficient', ...CLS.insufficient, checks: [{ ok: false, t: 'Below the playing-time threshold for being ranked at all' }] };
  const i = c.basis === 'pct' ? r.ipsPct : r.ips, t = c.basis === 'pct' ? r.risPct : r.ris, e = evidence(r, w), u = c.basis === 'pct' ? ' percentile' : '';
  const val = (v: Maybe<number>) => num(v) ? (c.basis === 'pct' ? ord(Math.floor(v)) : fmt(v, 1)) : 'missing';
  const k = { min: r.availableShare == null || r.availableShare >= c.min, ev: e.n >= c.ev, ips: num(i) && i >= c.ips, ris: num(t) && t >= c.ris, gain: num(r.gain) && r.gain >= c.gain };
  const id: ClassId = !k.min || !k.ev || !num(i) || !num(t) ? 'insufficient' : k.ris ? (k.ips ? 'essential' : k.gain ? 'gem' : 'known') : k.ips ? 'strong' : 'lower';
  return {
    id, ...CLS[id], checks: [
      { ok: k.min, t: `Played ${fmt(r.availableShare)}% of the club’s minutes`, need: `at least ${c.min}%` },
      { ok: k.ev, t: `Passed ${e.n} of 5 evidence checks`, need: `at least ${c.ev}` },
      { ok: k.ips, t: `Individual performance (IPS): ${val(i)}${u}`, need: `${c.ips} or more counts as high` },
      { ok: k.ris, t: `Team-relative impact (RIS): ${val(t)}${u}`, need: `${c.ris} or more counts as high` },
      { ok: k.gain, t: `Rank Gain: conventional rank ${r.rankTrad ?? 'n/a'} − contextual rank ${r.rank ?? 'n/a'} = ${sgn(r.gain) || 0}`, need: `+${c.gain} or more, only used to separate hidden gems` }]
  };
}
