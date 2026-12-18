// Builds the Tacticly demonstration league: REAL 2025-26 clubs and players, SYNTHETIC performance data.
// Adapted from tools/generate-demo-data.mjs on the streamlit-app branch (ten clubs) to all 21 clubs.
//
//   node app/backend/tools/generate-demo-data.mjs                 writes app/backend/data/demo-dataset.json
//   node app/backend/tools/generate-demo-data.mjs --recovery 26   re-measures recovery.json over 26 leagues first
//   node app/backend/tools/generate-demo-data.mjs --no-ratings    ignores ratings-365.local.json (see below)
//
// Identities, roles and real minutes come from roster.json (see build_roster.py). Real minutes only decide how often a
// player is picked. Every goal, xG value, result and ability below is drawn from a seeded random process and is not an
// opinion about any player. Two things lean on reality: players who start often draw their ability from a slightly
// higher range, and the ten clubs with a known finishing position are stronger the higher they finished.
//
// If ratings-365.local.json is present (git-ignored, made on your machine by ratings-365.local.py), the simulation
// leans on real 2025-26 form instead: a player's ability follows their minute-weighted 365Scores rating, compared only
// with players in the same position and pulled toward average when they played few matches, and the clubs without a
// known finishing position are as strong as their real points per game. The ratings never enter the dataset; only the
// simulated statistics they shape do. Without the file the generator falls back to the rules above and says so.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_CFG, POS_KEYS, scoreLeague, spearman } from '../../frontend/src/engine/index.ts';

const here = name => fileURLToPath(new URL(name, import.meta.url));
const ROSTER = JSON.parse(fs.readFileSync(here('./roster.json'), 'utf8')).clubs;
const OUT = here('../data/demo-dataset.json'), BACKUP = here('../../frontend/public/demo-dataset.json'), RECOVERY = here('./recovery.json');
const SEED = 2026, DRAWS = 60;

const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100, cl = (x, a, b) => Math.max(a, Math.min(b, x));
const sum = a => a.reduce((x, y) => x + y, 0);
const RATINGS_FILE = here('./ratings-365.local.json');
const RATINGS = fs.existsSync(RATINGS_FILE) ? JSON.parse(fs.readFileSync(RATINGS_FILE, 'utf8')) : null;
/** --no-ratings keeps the old rules but still reports agreement, to compare before and after. */
const USE_RATINGS = RATINGS && !process.argv.includes('--no-ratings');
/** Within-position z-score of each rated player, shrunk toward 0 by matches played: n/(n+5). */
const FORM = (() => {
  if (!USE_RATINGS) return new Map();
  const all = ROSTER.flatMap(c => c.players).map(p => ({ p, r: RATINGS.players[p.id] })).filter(x => x.r), out = new Map();
  for (const pos of POS_KEYS) {
    const g = all.filter(x => x.p.position === pos), base = g.filter(x => x.r.minutes >= 270), m = sum(base.map(x => x.r.rating)) / base.length;
    const sd = Math.sqrt(sum(base.map(x => (x.r.rating - m) ** 2)) / (base.length - 1)) || 1;
    g.forEach(x => out.set(x.p.id, cl((x.r.rating - m) / sd, -2.5, 2.5) * x.r.matches / (x.r.matches + 5)));
  }
  return out;
})();
/** Strength for clubs without a known finish, read off a straight line through the known clubs' (points per game, strength). */
const strFromPpg = (() => {
  const ppg = USE_RATINGS ? RATINGS.clubPpg : null, KNOWN = [.6, .5, .45, .25, .15, .05, -.05, -.1, -.15, -.2];
  if (!ppg) return null;
  const xs = [], ys = []; ROSTER.forEach((c, i) => { if (c.official && ppg[c.id] != null) { xs.push(ppg[c.id]); ys.push(KNOWN[i]); } });
  const mx = sum(xs) / xs.length, my = sum(ys) / ys.length, b = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / sum(xs.map(x => (x - mx) ** 2));
  return id => ppg[id] == null ? null : Math.min(-.21, my + b * (ppg[id] - mx));
})();

const ON = ['dribbles', 'boxTouches', 'f3Passes', 'progPasses', 'progCarries', 'crosses', 'passes', 'turnovers'];
const OFF = ['tackles', 'interceptions', 'recoveries', 'blocks', 'clearances', 'duels', 'aerials', 'crossesClaimed', 'sweeper'];
// expected count per 90 by role, in the order GK FB CB DM AM FW
const BASE = {
  passes: [28, 45, 55, 58, 45, 28], crosses: [0, 3.6, .1, .3, 2, 1.8], dribbles: [0, .9, .2, .6, 1.6, 1.9], boxTouches: [0, .9, .5, .5, 2.6, 4.6],
  f3Passes: [.3, 6, 2, 6, 9, 5], progPasses: [.5, 4.5, 3.6, 5.5, 5, 2], progCarries: [0, 2.6, .9, 1.4, 3, 2.6], turnovers: [.3, 1.6, .7, 1.4, 2.4, 2.6],
  tackles: [0, 2.2, 1.5, 2.6, 1.1, .7], interceptions: [.1, 1.5, 1.7, 1.7, .6, .4], recoveries: [1, 4.6, 4.5, 6.5, 3.6, 2.2], blocks: [0, .8, 1.3, .8, .3, .1],
  clearances: [.8, 2.4, 4.6, 1.5, .4, .3], aerials: [.1, 2, 4, 2.2, 1, 2.8], duels: [.2, 6, 5, 7, 6.5, 7], errors: [.1, .06, .08, .06, .05, .03],
  crossesClaimed: [1.3, 0, 0, 0, 0, 0], sweeper: [.9, 0, 0, 0, 0, 0]
};
const RATE = { passPct: [.7, .78, .86, .87, .8, .74], crossPct: [0, .26, .2, .24, .28, .24], aerialPct: [.9, .48, .6, .52, .4, .42], duelPct: [.6, .52, .58, .53, .47, .44] };
const SHW = [0, .5, .5, .6, 1.8, 2.6], ASW = [.04, 1.3, .25, .8, 2.4, 1.5];
const GKONLY = ['saves', 'sotFaced', 'psxg', 'goalsConceded', 'crossesClaimed', 'sweeper'];
// match index: position-specific action value, later turned into a percentile among same-role appearances of 20+ minutes
const INDEX = {
  GK: { saves: 1, goalsConceded: -1.5, psxg: 1.4, crossesClaimed: .4, sweeper: .3, errors: -2 },
  FB: { progCarries: .35, progPasses: .25, keyPasses: .7, xa: 4, tackles: .6, interceptions: .6, assists: 1.5, errors: -2 },
  CB: { interceptions: .7, blocks: .6, aerialsWon: .4, duelsWon: .4, progPasses: .25, clearances: .12, errors: -2.5 },
  DM: { recoveries: .35, interceptions: .7, tackles: .6, progPasses: .3, turnovers: -.4, keyPasses: .5 },
  AM: { xa: 5, keyPasses: .6, goals: 2, assists: 1.5, progCarries: .3, dribbles: .3, turnovers: -.3 },
  FW: { xg: 3.5, goals: 2, assists: 1.5, xa: 3, dribbles: .3, sot: .4, turnovers: -.2 }
};

/** Average starting places per role for one club: one goalkeeper, ten outfield places shared by real minutes.
 *  They are fractions: a role with 0.3 of a place starts in about three matches out of ten. */
export function formation(players) {
  const outfield = sum(players.filter(p => p.position !== 'GK').map(p => p.realMinutes));
  return Object.fromEntries(POS_KEYS.map(k => [k, k === 'GK' ? 1 : 10 * sum(players.filter(p => p.position === k).map(p => p.realMinutes)) / outfield]));
}

/** Expected share of the club's minutes per player. Nobody can exceed 1, so any excess goes to the rest of the role. */
function targetShares(players, places) {
  const out = new Map();
  for (const k in places) {
    let left = places[k], open = players.filter(p => p.position === k);
    while (open.length) {
      const m = sum(open.map(p => p.realMinutes)), full = open.filter(p => left * p.realMinutes / m >= 1);
      if (!full.length) { open.forEach(p => out.set(p.id, left * p.realMinutes / m)); break; }
      full.forEach(p => out.set(p.id, 1)); left -= full.length; open = open.filter(p => !full.includes(p));
    }
  }
  return out;
}

/** Single round robin with balanced home and away matches. With an odd number of clubs one of them rests each round. */
function roundRobin(list, phase) {
  let a = [...list]; if (a.length % 2) a.push(null);
  const n = a.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const x = [];
    for (let i = 0; i < n / 2; i++) { const h = a[i], w = a[n - 1 - i]; if (h && w) x.push((i || r) % 2 ? { h, w, phase } : { h: w, w: h, phase }); }
    rounds.push(x); a = [a[0], a[n - 1], ...a.slice(1, n - 1)];
  }
  return rounds;
}

export function simulate(seed, draws) {
  let state = seed;
  const rnd = () => { state |= 0; state = state + 0x6D2B79F5 | 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const N = (m = 0, s = 1) => m + s * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const Poi = l => { if (l > 30) return Math.max(0, Math.round(N(l, Math.sqrt(l)))); const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; };
  const Bin = (n, p) => { let c = 0; for (let i = 0; i < n; i++) if (rnd() < p) c++; return c; };
  const pick = (a, w) => { let s = sum(w) * rnd(); for (let i = 0; i < a.length; i++) { s -= w[i]; if (s <= 0) return a[i]; } return a[a.length - 1]; };

  // Simulated strength follows the real finishing order for the ten clubs we know; the others are random below them.
  const KNOWN = [.6, .5, .45, .25, .15, .05, -.05, -.1, -.15, -.2];
  const teams = ROSTER.map((c, i) => { const rough = -.22 - .25 * rnd(), str = c.official ? KNOWN[i] : strFromPpg?.(c.id) ?? rough; return { ...c, i, str, places: formation(c.players), poss: cl(50 + str * 16 + N(0, 1.5), 38, 62) }; });
  const P = [];
  teams.forEach(t => {
    const share = targetShares(t.players, t.places);
    POS_KEYS.forEach((pos, pi) => {
      [...t.players].filter(q => q.position === pos).sort((a, b) => b.realMinutes - a.realMinutes).forEach(who => {
        const form = FORM.get(who.id), guess = N((share.get(who.id) || 0) >= .5 ? .35 : -.45, .85) + t.str * .5, sk = {};
        // with ratings: rated players follow their form; anyone without a rating is treated as average for their club
        const tal = !USE_RATINGS ? guess : form == null ? .3 * t.str + N(0, .45) : 1.25 * form + .3 * t.str + N(0, .3);
        const load = USE_RATINGS ? .8 : .65, spread = USE_RATINGS ? .6 : .75;
        [...Object.keys(BASE), ...Object.keys(RATE), 'shoot', 'create', 'finish', 'stop'].forEach(k => { sk[k] = load * tal + N(0, spread); });
        P.push({ id: who.id, name: who.name, basis: who.roleBasis, t, pos, pi, tal, sk, tau: .10 * tal + N(0, .17), share: share.get(who.id) || 0, mins: 0, out: new Set() });
      });
    });
  });

  const top = teams.filter(t => t.official?.group === 'championship'), bottom = teams.filter(t => !top.includes(t));
  const first = roundRobin(teams, 'regular'), champ = roundRobin(top, 'championship'), releg = roundRobin(bottom, 'relegation');
  const rounds = [...first, ...releg.map((r, i) => [...(champ[i] || []), ...r])];
  // absences give the with/without comparison something to work with
  P.forEach(p => { let n = rnd() < .65 ? 1 : 2; while (n--) { const s = 1 + (rnd() * rounds.length | 0), l = 1 + (rnd() * 7 | 0); for (let k = s; k < s + l; k++) p.out.add(k); } });

  const matches = [], segs = [], pm = []; let nShots = 0;
  const tab = Object.fromEntries(teams.map(t => [t.id, { w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, played: 0 }]));
  const squad = new Map(teams.map(t => [t, P.filter(p => p.t === t)]));

  // whoever is furthest behind their expected minutes is most likely to play, with enough noise to vary the side
  const due = (p, noise) => p.share * (tab[p.t.id].played + 1) - p.mins / 90 + N(0, noise);
  /** Whole starting places for one match: fractions are rounded at random so that they average out and always total ten. */
  function shape(t) {
    let at = rnd(); const out = {};
    for (const k in t.places) { if (k === 'GK') { out.GK = 1; continue; } const next = at + t.places[k]; out[k] = Math.floor(next + 1e-9) - Math.floor(at + 1e-9); at = next; }
    return out;
  }
  function lineup(t, round) {
    const xi = [], bench = [], slots = shape(t);
    for (const pos in slots) {
      const all = squad.get(t).filter(p => p.pos === pos), fit = all.filter(p => !p.out.has(round));
      const c = (fit.length < slots[pos] ? all : fit).map(p => [p, due(p, .9)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      xi.push(...c.slice(0, slots[pos])); bench.push(...c.slice(slots[pos]));
    }
    return { xi, bench };
  }
  function play(h, w, phase, round) {
    const M = { i: matches.length, md: round, phase, h: h.id, w: w.id, hg: 0, ag: 0, hx: 0, ax: 0 }; matches.push(M);
    const side = [h, w].map(t => {
      const { xi, bench } = lineup(t, round), iv = new Map(xi.map(p => [p, [0, 90]])); let subs = 3 + (rnd() * 3 | 0), b = [...bench];
      while (subs--) {
        const m = 52 + (rnd() * 36 | 0), c = xi.filter(p => p.pos !== 'GK' && iv.get(p)[1] === 90 && b.some(x => x.pos === p.pos)); if (!c.length) break;
        const o = pick(c, c.map(p => 1.15 - p.share)), n = b.find(x => x.pos === o.pos); iv.get(o)[1] = m; iv.set(n, [m, 90]); b = b.filter(x => x !== n);
      }
      return { t, iv };
    });
    const cuts = [...new Set([0, 90, ...side.flatMap(s => [...s.iv.values()].flat())])].sort((a, b) => a - b), row = new Map();
    side.forEach((s, si) => s.iv.forEach((v, p) => row.set(p, { p, mi: M.i, si, min: v[1] - v[0], st: v[0] === 0 ? 1 : 0, s: { goals: 0, assists: 0, xg: 0, xa: 0, shots: 0, sot: 0, keyPasses: 0, saves: 0, sotFaced: 0, psxg: 0, goalsConceded: 0 } })));
    const possH = cl(50 + (h.poss - w.poss) * .8 + N(0, 4), 28, 72);
    for (let c = 0; c < cuts.length - 1; c++) {
      const a = cuts[c], b = cuts[c + 1], d = b - a, on = side.map(s => [...s.iv].filter(([, v]) => v[0] <= a && v[1] >= b).map(x => x[0]));
      const S = (h.str - w.str) * .75 + .22 + sum(on[0].map(p => p.tau)) - sum(on[1].map(p => p.tau)), xg = [0, 0];
      [0, 1].forEach(si => {
        const lam = cl(.95 + (si ? -S : S) / 2, .25, 2.8); let n = Poi(lam / .105 * d / 90);
        while (n--) {
          const q = cl(-Math.log(1 - rnd()) * .1 + .015, .015, .82), sh = pick(on[si], on[si].map(p => SHW[p.pi] * Math.exp(.3 * p.sk.shoot) + 1e-6));
          const mates = on[si].filter(p => p !== sh), as = rnd() < .76 ? pick(mates, mates.map(p => ASW[p.pi] * Math.exp(.32 * p.sk.create))) : null;
          const gk = on[1 - si].find(p => p.pos === 'GK'), pot = cl(.3 + q * .9, .3, .95), ot = rnd() < pot; let ps = 0, g = false;
          if (ot) { ps = cl(q / pot * Math.exp(N(0, .35) + .06 * sh.sk.finish), .02, .97); g = rnd() < cl(ps * (1 - .13 * (gk?.sk.stop || 0)), .01, .98); }
          const R = row.get(sh).s; R.shots++; R.xg += q; xg[si] += q; if (ot) R.sot++; if (g) R.goals++;
          if (as) { const A = row.get(as).s; A.keyPasses++; A.xa += q; if (g) A.assists++; }
          if (ot && gk) { const G = row.get(gk).s; G.sotFaced++; G.psxg += ps; if (g) G.goalsConceded++; else G.saves++; }
          if (g) { if (si) M.ag++; else M.hg++; }
          nShots++;
        }
      });
      M.hx += xg[0]; M.ax += xg[1]; segs.push({ mi: M.i, d, on, h, w, y: (xg[0] - xg[1]) * 90 / d });
    }
    row.forEach(r => {
      const own = (r.si ? 100 - possH : possH) / 100, s = r.s, p = r.p, e = r.min / 90; p.mins += r.min;
      for (const k in BASE) { const ctx = ON.includes(k) ? own / .5 : OFF.includes(k) ? (1 - own) / .5 : 1; s[k] = Poi(BASE[k][p.pi] * e * ctx * Math.exp(.17 * p.sk[k] * (k === 'turnovers' || k === 'errors' ? -1 : 1))); }
      const b = (n, k, sc) => Bin(n, cl(RATE[k][p.pi] + sc * p.sk[k], .02, .97));
      s.passesCompleted = b(s.passes, 'passPct', .022); s.crossesCompleted = b(s.crosses, 'crossPct', .035); s.aerialsWon = b(s.aerials, 'aerialPct', .05); s.duelsWon = b(s.duels, 'duelPct', .04);
      s.cleanSheets = r.min >= 60 && (r.si ? M.hg : M.ag) === 0 ? 1 : 0; pm.push(r);
    });
    const f = (t, a, b) => { const x = tab[t.id]; x.played++; x.gf += a; x.ga += b; if (a > b) { x.w++; x.pts += 3; } else if (a < b) x.l++; else { x.d++; x.pts++; } };
    f(h, M.hg, M.ag); f(w, M.ag, M.hg);
  }
  rounds.forEach((r, i) => r.forEach(g => play(g.h, g.w, g.phase, i + 1)));

  // ---- the part the Python pipeline replaces: aggregate, adjusted participation, bootstrap ----
  const idx = new Map(P.map((p, i) => [p, i])), K = P.length + teams.length + 1;
  // Weighted ridge. Clubs are almost unpenalised, so each player is measured relative to their own club.
  function ridge(obs, lam) {
    const A = Array.from({ length: K }, () => new Float64Array(K)), b = new Float64Array(K);
    for (const o of obs) { if (!o.w) continue; for (const [i, v] of o.x) { b[i] += o.w * v * o.y; for (const [j, u] of o.x) A[i][j] += o.w * v * u; } }
    for (let i = 0; i < K; i++) A[i][i] += i < P.length ? lam : i < K - 1 ? 30 : 5;
    for (let i = 0; i < K; i++) { const Ai = A[i]; for (let j = 0; j <= i; j++) { const Aj = A[j]; let s = Ai[j]; for (let k = 0; k < j; k++) s -= Ai[k] * Aj[k]; Ai[j] = i === j ? Math.sqrt(s) : s / Aj[j]; } }
    const z = new Float64Array(K);
    for (let i = 0; i < K; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i][k] * z[k]; z[i] = s / A[i][i]; }
    for (let i = K - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < K; k++) s -= A[k][i] * z[k]; z[i] = s / A[i][i]; }
    return z;
  }
  const tc = t => P.length + t.i, tById = Object.fromEntries(teams.map(t => [t.id, t])), byMatch = matches.map(() => []);
  pm.forEach(r => byMatch[r.mi].push(r));
  const obsA = segs.map(s => ({ mi: s.mi, w0: s.d, y: s.y, x: [...s.on[0].map(p => [idx.get(p), 1]), ...s.on[1].map(p => [idx.get(p), -1]), [tc(s.h), 1], [tc(s.w), -1], [K - 1, 1]] }));
  const obsB = matches.map(m => ({ mi: m.i, w0: 90, y: m.hx - m.ax, x: [...byMatch[m.i].map(r => [idx.get(r.p), (r.si ? -1 : 1) * r.min / 90]), [tc(tById[m.h]), 1], [tc(tById[m.w]), -1], [K - 1, 1]] }));
  const fit = (obs, w) => ridge(obs.map(o => ({ ...o, w: o.w0 * (w ? w[o.mi] : 1) })), 900);

  /** Season totals, optionally from resampled matches (w = times each match counts) or part of each club's matches. */
  function aggregate(w, keep = () => true) {
    const pl = P.map(p => ({ id: p.id, teamId: p.t.id, position: p.pos, minutes: 0, apps: 0, starts: 0, stats: {} }));
    const tm = teams.map(t => ({ id: t.id, matches: 0, minutesAvailable: 0, possession: t.poss, totals: {} }));
    matches.forEach(m => { const c = w ? w[m.i] : 1; if (c) [m.h, m.w].forEach(id => { if (!keep(m, id)) return; const t = tm[tById[id].i]; t.matches += c; t.minutesAvailable += 90 * c; }); });
    pm.forEach(r => {
      const c = w ? w[r.mi] : 1; if (!c || !keep(matches[r.mi], r.p.t.id)) return;
      const q = pl[idx.get(r.p)], t = tm[r.p.t.i]; q.minutes += c * r.min; q.apps += c; q.starts += c * r.st;
      for (const k in r.s) { if (r.p.pos !== 'GK' && GKONLY.includes(k)) continue; q.stats[k] = (q.stats[k] || 0) + c * r.s[k]; t.totals[k] = (t.totals[k] || 0) + c * r.s[k]; }
    });
    // deliberate gaps, so the interface is seen handling missing data
    pl.forEach(q => { if (q.teamId === 'SMO') q.stats.progCarries = null; if (q.teamId === 'NBE' && q.position === 'GK') q.stats.psxg = null; });
    tm[tById.SMO.i].totals.progCarries = null;
    return { players: pl, teams: tm };
  }
  // An ever-present player has no "without" to compare against, so their effect cannot be estimated. It stays missing.
  const offMin = P.map(() => 0);
  segs.forEach(s => [s.h, s.w].forEach((t, si) => { const on = new Set(s.on[si]); squad.get(t).forEach(p => { if (!on.has(p)) offMin[idx.get(p)] += s.d; }); }));
  const known = (c, i) => offMin[i] >= 90 ? c[i] : null;
  const withPart = (d, c) => ({ ...d, players: d.players.map((p, i) => ({ ...p, participation: { adj: known(c, i) } })) });
  const cA = fit(obsA), cB = fit(obsB), full = aggregate(), R = scoreLeague(withPart(full, cA), DEFAULT_CFG);
  const E = Object.values(R.byId).filter(r => r.eligible).map(r => r.id), elig = new Set(E);
  const tau = Object.fromEntries(P.map(p => [p.id, p.tau]));
  const sp = (f, g) => r2(sum(POS_KEYS.map(pos => { const a = E.filter(id => R.byId[id].pos === pos && [f(id), g(id)].every(Number.isFinite)); return spearman(a.map(f), a.map(g)) ?? 0; })) / POS_KEYS.length);
  const recoveryThisLeague = Object.fromEntries(['trad', 'ips', 'tcs', 'ris', 'cpis'].map(k => [k, sp(i => R.byId[i][k], i => tau[i])]));
  if (!draws) return { recoveryThisLeague };

  const boot = {}, sA = P.map(() => []), sB = P.map(() => []);
  for (let b = 0; b < draws; b++) {
    const w = new Array(matches.length).fill(0); matches.forEach(() => w[rnd() * matches.length | 0]++); const ag = aggregate(w);
    for (const [key, obs, acc] of [['segment', obsA, sA], ['match', obsB, sB]]) {
      const c = fit(obs, w); P.forEach((p, i) => acc[i].push(c[i])); const Q = scoreLeague(withPart(ag, c), DEFAULT_CFG, { eligible: elig });
      elig.forEach(id => { const r = Q.byId[id], o = ((boot[id] ??= {})[key] ??= { ips: [], tcs: [], ris: [] }); for (const k of ['ips', 'tcs', 'ris']) { if (r[k] == null) throw new Error(id + ' has no ' + k + ' in a resampled season'); o[k].push(Math.round(r[k])); } });
    }
  }
  const sd = a => { const m = sum(a) / a.length; return Math.sqrt(sum(a.map(y => (y - m) ** 2)) / a.length); };
  const raw = P.map(() => ({ on: 0, off: 0, onM: 0, offM: 0, wp: 0, wn: 0, op: 0, onn: 0 }));
  segs.forEach(s => [0, 1].forEach(si => {
    const t = si ? s.w : s.h, y = (si ? -1 : 1) * s.y * s.d / 90, on = new Set(s.on[si]);
    squad.get(t).forEach(p => { const x = raw[idx.get(p)]; if (on.has(p)) { x.on += y; x.onM += s.d; } else { x.off += y; x.offM += s.d; } });
  }));
  const played = new Map(pm.map(r => [r.p.id + '|' + r.mi, r]));
  matches.forEach(m => [m.h, m.w].forEach(id => {
    const a = id === m.h ? m.hg : m.ag, b = id === m.h ? m.ag : m.hg, pts = a > b ? 3 : a === b ? 1 : 0;
    squad.get(tById[id]).forEach(p => { const x = raw[idx.get(p)], r = played.get(p.id + '|' + m.i); if (r && r.min >= 45) { x.wp += pts; x.wn++; } else { x.op += pts; x.onn++; } });
  }));
  pm.forEach(r => { r.v = sum(Object.entries(INDEX[r.p.pos]).map(([k, w]) => w * (r.s[k] || 0))); });
  POS_KEYS.forEach(pos => { const a = pm.filter(r => r.p.pos === pos), ref = a.filter(r => r.min >= 20).map(r => r.v); a.forEach(r => { r.ix = Math.round(cl(100 * (ref.filter(x => x < r.v).length + .5) / ref.length, 1, 99)); }); });

  // Clubs play 26 or 33 matches, so each club's own season is cut in the middle instead of at one fixed round.
  const firstHalf = new Set(teams.flatMap(t => { const a = matches.filter(m => m.h === t.id || m.w === t.id); return a.slice(0, a.length >> 1).map(m => m.i + '|' + t.id); }));
  const H = [true, false].map(h => scoreLeague(aggregate(null, (m, id) => firstHalf.has(m.i + '|' + id) === h), DEFAULT_CFG, { eligible: elig }));
  const half = k => sp(i => H[0].byId[i][k], i => H[1].byId[i][k]), cc = (a, b) => sp(i => R.byId[i][a], i => R.byId[i][b]);
  const validation = { bootstrapDraws: draws, splitHalf: { ips: half('ips'), tcs: half('tcs') }, recoveryThisLeague, componentCorrelation: { ips_tcs: cc('ips', 'tcs'), ips_ris: cc('ips', 'ris'), tcs_ris: cc('tcs', 'ris') } };

  const rnd2 = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v == null ? null : r2(v)]));
  const ds = {
    meta: {
      schemaVersion: '1.0', source: 'synthetic', label: 'Demonstration league: real identities, synthetic statistics', realIdentities: true,
      competition: 'Egyptian Premier League', season: '2025–26', tier: 'A',
      notice: 'DEMO MODE — Real player identities with synthetic performance data. Rankings do not represent actual player performance.',
      format: 'Synthetic schedule: every club plays the other twenty once, then the seven championship clubs play each other once and so do the fourteen relegation clubs',
      capabilities: { shotLocations: false, touchLocations: false, passEvents: false }, seed
    },
    teams: full.teams.map((t, i) => {
      const x = tab[t.id], c = teams[i], ms = matches.filter(m => m.h === t.id || m.w === t.id);
      return {
        id: t.id, name: c.name, colors: c.colors, matches: t.matches, minutesAvailable: t.minutesAvailable, possession: r1(t.possession), points: x.pts, w: x.w, d: x.d, l: x.l, gf: x.gf, ga: x.ga,
        xgFor: r1(sum(ms.map(m => m.h === t.id ? m.hx : m.ax))), xgAgainst: r1(sum(ms.map(m => m.h === t.id ? m.ax : m.hx))), ...(c.official ? { official: c.official } : {}), totals: rnd2(t.totals)
      };
    }),
    players: full.players.map((q, i) => {
      const p = P[i], w = raw[i];
      return {
        id: p.id, name: p.name, teamId: p.t.id, position: p.pos, roleBasis: p.basis, apps: q.apps, starts: q.starts, minutes: q.minutes, stats: rnd2(q.stats),
        participation: q.minutes ? {
          segment: { adj: known(cA, i) == null ? null : r2(cA[i]), se: known(cA, i) == null ? null : r2(sd(sA[i])), onXgd90: w.onM ? r2(w.on * 90 / w.onM) : null, offXgd90: w.offM >= 90 ? r2(w.off * 90 / w.offM) : null, onMin: w.onM, offMin: w.offM },
          match: { adj: known(cB, i) == null ? null : r2(cB[i]), se: known(cB, i) == null ? null : r2(sd(sB[i])), withPpg: w.wn ? r2(w.wp / w.wn) : null, withoutPpg: w.onn ? r2(w.op / w.onn) : null, nWith: w.wn, nWithout: w.onn }
        } : null,
        ...(boot[p.id] ? { bootstrap: boot[p.id] } : {})
      };
    }),
    matches: matches.map(m => ({ id: 'm' + m.i, md: m.md, phase: m.phase, home: m.h, away: m.w, hg: m.hg, ag: m.ag, hxg: r2(m.hx), axg: r2(m.ax) })),
    playerMatches: Object.fromEntries(P.map(p => [p.id, pm.filter(r => r.p === p).map(r => [r.mi, r.min, r.ix, r.s.goals, r.s.assists])])),
    shots: [], validation
  };
  return { ds, R, nShots };
}

/** The file is not written if any of these fail. */
export function check(ds) {
  const bad = [], chk = (ok, m) => { if (!ok) bad.push(m); };
  chk(ds.teams.length === 21 && ds.players.length === 648, 'expected 21 clubs and 648 players');
  ds.players.forEach(p => {
    const t = ds.teams.find(x => x.id === p.teamId), s = p.stats;
    for (const k in s) if (s[k] != null) chk(s[k] >= 0 && Number.isFinite(s[k]), p.name + ' ' + k + ' = ' + s[k]);
    [['goals', 'shots'], ['sot', 'shots'], ['goals', 'sot'], ['passesCompleted', 'passes'], ['crossesCompleted', 'crosses'], ['aerialsWon', 'aerials'], ['duelsWon', 'duels'], ['saves', 'sotFaced'], ['assists', 'keyPasses']]
      .forEach(([x, y]) => { if (s[x] != null && s[y] != null) chk(s[x] <= s[y], p.name + ' ' + x + ' > ' + y); });
    if (s.xg != null) chk(s.xg <= s.shots, p.name + ' xG above one per shot');
    chk(p.minutes <= t.minutesAvailable && p.minutes >= 0, p.name + ' minutes'); chk(p.starts <= p.apps && p.apps <= t.matches, p.name + ' appearances');
    for (const k in s) if (s[k] != null && t.totals[k] != null) chk(s[k] <= t.totals[k] + .011, p.name + ' exceeds club total ' + k);
  });
  ds.teams.forEach(t => {
    const q = ds.players.filter(p => p.teamId === t.id), total = k => sum(q.map(p => p.stats[k] || 0)), want = ds.matches.some(m => m.phase === 'championship' && (m.home === t.id || m.away === t.id)) ? 26 : 33;
    chk(t.matches === want && t.minutesAvailable === want * 90, t.name + ' played ' + t.matches + ' matches');
    chk(total('goals') === t.gf, t.name + ' goals do not add up'); chk(Math.abs(total('xg') - t.xgFor) < .25, t.name + ' xG does not add up'); chk(total('goalsConceded') === t.ga, t.name + ' conceded does not add up');
    chk(t.xgFor >= 0 && t.xgAgainst >= 0 && t.possession > 0 && t.possession < 100, t.name + ' ranges'); chk(sum(q.map(p => p.minutes)) === t.minutesAvailable * 11, t.name + ' minutes do not equal 11 per match');
  });
  ds.matches.forEach(m => chk(m.hxg >= 0 && m.axg >= 0 && m.hg >= 0 && m.ag >= 0, m.id + ' negative value'));
  Object.values(ds.playerMatches).flat().forEach(m => chk(m[1] >= 0 && m[1] <= 90 && m[2] >= 0 && m[2] <= 100, 'match row out of range'));
  ds.teams.forEach(t => { const home = ds.matches.filter(m => m.home === t.id).length; chk(Math.abs(2 * home - t.matches) <= 6, t.name + ' played ' + home + ' of ' + t.matches + ' matches at home'); });
  // simulated playing time has to look like the real season
  const real = new Map(ROSTER.flatMap(c => c.players.map(p => [p.id, p.realMinutes])));
  const rho = spearman(ds.players.map(p => p.minutes), ds.players.map(p => real.get(p.id)));
  chk(rho > .95, 'simulated minutes do not follow real minutes: ' + rho);
  return { bad, rho };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const flag = process.argv.indexOf('--recovery');
  if (flag > 0) { // how well does each ranking find the impact that was planted, over many leagues?
    const n = +(process.argv[flag + 1] || 26), total = {}; let wins = 0;
    for (let i = 1; i <= n; i++) { const r = simulate(i, 0).recoveryThisLeague; for (const k in r) total[k] = (total[k] || 0) + r[k]; if (r.cpis > r.trad) wins++; }
    const out = { recovery: Object.fromEntries(Object.entries(total).map(([k, v]) => [k, r2(v / n)])), recoveryLeagues: n, recoveryWins: wins };
    fs.writeFileSync(RECOVERY, JSON.stringify(out) + '\n'); console.log(out);
  }
  const recovery = JSON.parse(fs.readFileSync(RECOVERY, 'utf8')), { ds, R, nShots } = simulate(SEED, DRAWS);
  Object.assign(ds.validation, recovery);
  const { bad, rho } = check(ds);
  if (bad.length) { console.error('REJECTED', bad.length, bad.slice(0, 20)); process.exit(1); }
  fs.mkdirSync(here('../data'), { recursive: true });
  // the site ships its own copy, used when the API cannot be reached
  for (const file of [OUT, BACKUP]) fs.writeFileSync(file, JSON.stringify(ds) + '\n');
  console.log('KB', fs.statSync(OUT).size / 1024 | 0, 'matches', ds.matches.length, 'shots', nShots, 'goals', sum(ds.matches.map(m => m.hg + m.ag)), 'minutes agreement', rho.toFixed(3), JSON.stringify(ds.validation));
  console.table(ds.teams.map(t => ({ club: t.id, m: t.matches, pts: t.points, gf: t.gf, ga: t.ga, poss: t.possession, shape: Object.values(formation(ROSTER.find(c => c.id === t.id).players)).map(x => x.toFixed(1)).join(' '), real: t.official?.position })));
  const name = Object.fromEntries(ds.players.map(p => [p.id, p.name]));
  if (!RATINGS) console.warn('ratings-365.local.json not found: abilities use the fallback rules (see the top of this file)');
  else POS_KEYS.forEach(k => {
    const q = R.ranks[k].filter(r => RATINGS.players[r.id] && RATINGS.players[r.id].minutes >= 450);
    console.log(k, 'agreement with 365Scores rating, rank correlation over', q.length, 'players: impact', (spearman(q.map(r => r.cpis), q.map(r => RATINGS.players[r.id].rating)) ?? NaN).toFixed(2), '| IPS', (spearman(q.map(r => r.ips), q.map(r => RATINGS.players[r.id].rating)) ?? NaN).toFixed(2));
  });
  POS_KEYS.forEach(k => console.log(k, R.ranks[k].length, R.ranks[k].slice(0, 4).map(r => `${name[r.id]}/${r.p.teamId} ${r.cpis.toFixed(1)} [${r.ips | 0},${r.tcs | 0},${r.ris | 0}] t#${r.rankTrad} min ${r.p.minutes}`).join(' || ')));
}
