/* Live audit of the loaded dataset and of every number the model produced from it, and the optional event-level modules. */
import { combine, MAP_PROCESSES, METRICS, num, POS, POS_KEYS, WEIGHT_GRID } from '../engine/index.ts';
import { fmt } from './format.ts';
import type { Check } from './players.ts';
import { cached, cur, DATA, FEATURES, REPORT, S, stateKey, view } from './store.ts';

export const MODULES = {
  shotMap: { n: 'Shot map', need: 'shots with x and y coordinates', has: () => DATA.meta.capabilities?.shotLocations !== false && view().shots.length > 0 },
  heatmap: { n: 'Touch heatmap', need: 'touches with x and y coordinates', has: () => false },
  passNetwork: { n: 'Passing network', need: 'passes with passer and receiver', has: () => false }
};
export type ModuleId = keyof typeof MODULES;
export const moduleOn = (k: ModuleId) => FEATURES[k] === 'auto' && MODULES[k].has();

export const selfChecks = (): Check[] => cached('chk' + stateKey(), () => {
  const R = Object.values(cur().byId), E = R.filter(r => r.eligible);
  const all = E.flatMap(r => [...Object.values(r.metrics), ...Object.values(r.shares), ...Object.values(r.parts)]).map(x => x.pct).filter(num);
  const raw = DATA.players.flatMap(p => Object.values(p.stats)).filter(num), neg = raw.filter(v => v < 0).length, bad = REPORT.impossible.length;
  const sh = R.flatMap(r => Object.values(r.shares).map(x => x.v)).filter(num);
  const sums = DATA.teams.flatMap(t => MAP_PROCESSES.map(k => R.filter(r => r.p.teamId === t.id).reduce((s, r) => s + (r.shares[k].v || 0), 0)));
  const rates = E.flatMap(r => Object.entries(r.metrics).filter(([k]) => METRICS[k].kind === 'rate').map(([, m]) => m.v)).filter(num);
  const one = (o: Record<string, number>) => Math.abs(Object.values(o).reduce((a, b) => a + b, 0) - 1) < 1e-9;
  return [
    { ok: !bad && !neg, t: bad ? `${bad} impossible raw value(s) were found and treated as missing` : `No negative raw values: xG, xA, goals, shots and all ${fmt(raw.length)} season counts are zero or more` },
    { ok: all.every(v => v >= 0 && v <= 100), t: `All ${fmt(all.length)} percentiles are between 0 and 100` },
    { ok: rates.every(v => v >= 0 && v <= 100), t: 'All percentage statistics are between 0% and 100%' },
    { ok: sh.every(v => v >= 0 && v <= 1) && sums.every(v => v <= 1.01), t: 'Contribution shares use the club’s own season total and add up to no more than 100% (1% allowed for rounding in the source)' },
    { ok: E.every(r => r.availableShare == null || r.availableShare <= 100.01), t: 'No ranked player has more minutes than their club played' },
    { ok: E.every(r => [r.ips, r.tcs, r.ris, r.cpis].every(v => !num(v) || (v >= 1 && v <= 99)) && (!num(r.cpis) || Math.abs(combine(r, S.cfg.w)! - r.cpis) < 1e-9)), t: 'Every impact score equals its weighted parts and stays between 1 and 99' },
    { ok: WEIGHT_GRID.length === 36 && WEIGHT_GRID.every(w => w.ips + w.tcs + w.ris === 100), t: `All ${WEIGHT_GRID.length} weight scenarios total 100%` },
    { ok: POS_KEYS.every(k => one(POS[k].ips) && one(POS[k].tcs)), t: 'Metric and process weights total 100% in all six roles' }
  ];
});
