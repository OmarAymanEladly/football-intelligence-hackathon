/* Validates, normalises, and downgrades by data tier. If the processed file differs from the contract,
   this is the only file to edit. */
import { METRICS, POS, POS_KEYS, PROCESSES, RAW_PAIRS } from './config.ts';
import { metricValue, num } from './score.ts';
import type { Dataset, Player, Pos, Tier, View } from './types.ts';

const POSITION_ALIASES: Record<string, Pos> = {
  G: 'GK', GKP: 'GK', GOALKEEPER: 'GK', LB: 'FB', RB: 'FB', LWB: 'FB', RWB: 'FB', WB: 'FB', FULLBACK: 'FB',
  DC: 'CB', LCB: 'CB', RCB: 'CB', CD: 'CB', CDM: 'DM', DMC: 'DM', CM: 'DM', CAM: 'AM', AMC: 'AM',
  ST: 'FW', CF: 'FW', LW: 'FW', RW: 'FW', SS: 'FW'
};
export const TIERS: Record<Tier, { name: string; d: string }> = {
  A: { name: 'Rich', d: 'Event times and substitutions: genuine on-pitch comparison, match-resampling uncertainty' },
  B: { name: 'Moderate', d: 'Player-match and team-match records: participation measured per match, resampling uncertainty' },
  C: { name: 'Limited', d: 'Season totals only: shares, opportunity adjustment and replacement gap. No participation claims' }
};

export interface Report { errors: string[]; warnings: string[]; ds?: Dataset; impossible: string[]; coverage: Record<string, number> }

const isObject = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Shapes the pages rely on. Anything here may be missing or null, but not something else. */
function checkShapes(ds: Dataset, errors: string[]) {
  const object = (v: unknown, what: string) => { if (v != null && !isObject(v)) errors.push(what + ' must be an object'); };
  for (const k of ['source', 'label', 'notice', 'season', 'competition', 'format'] as const) if (ds.meta[k] != null && typeof ds.meta[k] !== 'string') errors.push(`meta: ${k} must be text`);
  ds.teams.forEach((t, i) => { if (!isObject(t)) { errors.push(`team ${i + 1} must be an object`); return; } object(t.totals, `team ${i + 1}: totals`); if (t.colors != null && !(Array.isArray(t.colors) && t.colors.every(c => typeof c === 'string'))) errors.push(`team ${i + 1}: colors must be a list of text`); });
  ds.players.forEach((p, i) => {
    const who = `player ${i + 1}`;
    if (!isObject(p)) { errors.push(who + ' must be an object'); return; }
    object(p.stats, who + ': stats'); object(p.participation, who + ': participation'); object(p.bootstrap, who + ': bootstrap');
    for (const level of ['segment', 'match'] as const) { const d = p.bootstrap?.[level]; if (d != null && !(['ips', 'tcs', 'ris'] as const).every(k => Array.isArray(d[k]) && d[k].length === d.ips.length)) errors.push(`${who}: bootstrap ${level} needs ips, tcs and ris lists of one length`); }
  });
  if (ds.matches != null && !Array.isArray(ds.matches)) errors.push('matches must be a list');
  else ds.matches?.forEach((m, i) => { if (!isObject(m) || (['md', 'hg', 'ag', 'hxg', 'axg'] as const).some(k => m[k] != null && !num(m[k]))) errors.push(`match ${i} needs numbers for the round, goals and xG`); });
}

export function normalise(raw: unknown): Report {
  const ds = JSON.parse(JSON.stringify(raw ?? {})) as Dataset, errors: string[] = [], warnings: string[] = [], impossible: string[] = [];
  const rejected = (): Report => ({ errors, warnings, impossible, coverage: {} });
  ds.meta = { ...{ source: 'unknown', label: 'Unnamed dataset' }, ...ds.meta };
  if (!Array.isArray(ds.teams) || !ds.teams.length) errors.push('teams is missing or empty');
  if (!Array.isArray(ds.players) || !ds.players.length) errors.push('players is missing or empty');
  if (errors.length) return rejected();
  checkShapes(ds, errors);
  if (errors.length) return rejected();

  const tid = new Set<string>(), pid = new Set<string>();
  ds.teams.forEach(t => {
    if (!t.id || !t.name) errors.push('A team has no id or name');
    if (tid.has(t.id)) errors.push('Duplicate team id ' + t.id);
    tid.add(t.id); t.totals ??= {}; t.colors ??= ['#97A2C4', '#142044'];
    if (!num(t.minutesAvailable)) t.minutesAvailable = num(t.matches) ? t.matches * 90 : null;
    if (!num(t.possession)) warnings.push(t.name + ': no possession, opportunity adjustment uses 50%');
  });
  let badPos = 0;
  ds.players.forEach(p => {
    if (!p.id || !p.name) errors.push('A player has no id or name');
    if (pid.has(p.id)) errors.push('Duplicate player id ' + p.id);
    pid.add(p.id);
    if (!tid.has(p.teamId)) errors.push((p.name || p.id) + ': unknown teamId ' + p.teamId);
    const key = String(p.position || '').toUpperCase();
    p.position = key in POS ? key as Pos : POSITION_ALIASES[key] || null;
    if (!p.position) badPos++;
    p.stats ??= {};
    if (!num(p.minutes)) { p.minutes = 0; warnings.push(p.name + ': minutes missing, treated as not eligible'); }
  });
  if (badPos) warnings.push(badPos + ' player(s) have no recognised position and are left out');

  /* Impossible raw values are set to missing, never hidden with an absolute value. Signed, derived metrics are calculated here, not imported. */
  const bad = (p: Player, k: string, why: string) => { impossible.push(p.name + ': ' + k + ' ' + why); p.stats[k] = null; };
  const teamById = new Map(ds.teams.map(t => [t.id, t]));
  ds.players.forEach(p => {
    for (const k in p.stats) { const v = p.stats[k]; if (v != null && !num(v)) bad(p, k, 'is not a number'); else if (num(v) && v < 0) bad(p, k, 'is negative (' + v + ')'); }
    RAW_PAIRS.forEach(([a, b]) => { const x = p.stats[a], y = p.stats[b]; if (num(x) && num(y) && x > y) bad(p, a, 'is larger than ' + b); });
    if (p.minutes < 0) { impossible.push(p.name + ': negative minutes'); p.minutes = 0; }
    const t = teamById.get(p.teamId);
    if (t && num(t.minutesAvailable) && p.minutes > t.minutesAvailable * 1.1) warnings.push(p.name + ': more minutes than the club played');
  });
  ds.teams.forEach(t => {
    for (const k of ['xgFor', 'xgAgainst', 'gf', 'ga'] as const) { const v = t[k]; if (num(v) && v < 0) { impossible.push(t.name + ': ' + k + ' is negative'); t[k] = null; } }
    for (const k in t.totals) { const v = t.totals[k]; if (num(v) && v < 0) { impossible.push(t.name + ': total ' + k + ' is negative'); t.totals[k] = undefined; } }
    if (num(t.possession) && (t.possession <= 0 || t.possession >= 100)) { impossible.push(t.name + ': possession outside 0 to 100'); t.possession = null; }
  });
  if (impossible.length) warnings.unshift(impossible.length + ' impossible value(s) treated as missing: ' + impossible.slice(0, 3).join('; '));

  /* team totals can be derived if the pipeline did not send them */
  const fields = [...new Set(Object.values(PROCESSES).flatMap(p => p.f))];
  ds.teams.forEach(t => fields.forEach(f => {
    if (t.totals[f] === undefined) {
      const v = ds.players.filter(p => p.teamId === t.id).map(p => p.stats[f]).filter(num);
      t.totals[f] = v.length ? v.reduce((s, x) => s + x, 0) : null;
    }
  }));
  const has = (k: 'segment' | 'match') => ds.players.some(p => num(p.participation?.[k]?.adj));
  ds.maxTier = has('segment') ? 'A' : has('match') ? 'B' : 'C';
  ds.matches ??= []; ds.playerMatches ??= {}; ds.shots ??= []; ds.validation ??= {};

  const coverage: Record<string, number> = {};
  for (const k in METRICS) {
    const pos = POS_KEYS.filter(p => k in POS[p].ips);
    if (!pos.length) continue;
    const a = ds.players.filter(p => p.position && pos.includes(p.position) && p.minutes >= 450);
    coverage[k] = a.length ? a.filter(p => num(metricValue(p, k))).length / a.length : 0;
  }
  /* shots without usable coordinates may still exist, but they can never switch the shot map on */
  ds.shots = ds.shots.filter(s => Array.isArray(s) && num(s[3]) && num(s[4]) && s[3] >= 0 && s[3] <= 105 && s[4] >= 0 && s[4] <= 68 && s[5] >= 0 && s[5] <= 1);
  return { ds, errors, warnings, impossible, coverage };
}

/** A view of the dataset containing only what the given tier would really have. */
export function forTier(ds: Dataset, tier: Tier): View {
  const key = tier === 'A' ? 'segment' : 'match';
  return {
    ...ds, shots: tier === 'A' ? ds.shots : [], matches: tier === 'C' ? [] : ds.matches, playerMatches: tier === 'C' ? {} : ds.playerMatches,
    players: ds.players.map(p => ({
      ...p, participation: tier === 'C' ? null : p.participation?.[key] || null, draws: tier === 'C' ? null : p.bootstrap?.[key] || null
    }))
  };
}
