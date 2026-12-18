/* Game sessions. The questions, options, pairs and numbers of a session are drawn ONCE, when it starts, and stored.
   Pages only read the session, so leaving, refreshing or changing the model cannot alter a question or a result. */
import { DEFAULT_CFG, mean, METRICS, num, POS, POS_KEYS, PROCESSES, type Pos, type Row } from '../engine/index.ts';
import { classify } from '../model/classify.ts';
import { fmt, lc, metricText, ord, pc, sgn } from '../model/format.ts';
import { aboveText, sur, topMetrics, topShare } from '../model/players.ts';
import { cached, DEFAULT_CLS, notify } from '../model/store.ts';
import { toast } from '../model/toast.ts';
import { dsKey, eligibleAll, Fan, G, gameModel, gameView, today, type Daily } from './progress.ts';
import { QUIZ } from './quiz.ts';

export type GameId = 'higher-lower' | 'guess' | 'quiz' | 'predict' | 'xi';
export const GAMES: Record<GameId, string> = { 'higher-lower': 'Higher or lower', guess: 'Guess the player', quiz: 'Football IQ', predict: 'Match replay', xi: 'Build your Impact XI' };

interface Base { id: string; score: number; done: boolean; started: number }
export interface GuessRound { ans: string; n: number; out: string | null; opts: string[]; clues: string[]; paid?: number }
export interface PairRound { m: string; a: string; b: string; va: number; vb: number; key: string; out: boolean | null; pick?: 'higher' | 'lower'; paid?: number }
export interface ReplayRound { mi: number; win: string; opts: { id: string; ix: number }[]; tent: string | null; pick?: string; out: boolean | null; paid?: number }
export interface Result { av: number; v: number; pct: number; c: number; names: string[] }
export type GuessSession = Base & { game: 'guess'; i: number; rounds: GuessRound[] };
export type PairSession = Base & { game: 'higher-lower'; i: number; rounds: PairRound[] };
export type QuizSession = Base & { game: 'quiz'; i: number; answers: Record<number, number>; paid: Record<number, number> };
export type ReplaySession = Base & { game: 'predict'; i: number; rounds: ReplayRound[] };
export type XiSession = Base & { game: 'xi'; slot: number; slots: Record<number, string>; result?: Result };
export type Session = GuessSession | PairSession | QuizSession | ReplaySession | XiSession;
type SessionOf<K extends GameId> = Extract<Session, { game: K }>;

/* ---- randomness ---- */
const seeded = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h |= 0; h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const shuffle = <T,>(a: T[], r: () => number = Math.random): T[] => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const any = <T,>(a: T[]): T | undefined => a[Math.random() * a.length | 0];

/* ---- Higher or lower ---- */
const actions90 = (r: Row) => { const { tackles: a, interceptions: b, recoveries: c } = r.p.stats; return num(a) && num(b) && num(c) ? (a + b + c) * 90 / r.p.minutes : null; };
export interface Compared { label: string; get: (r: Row) => number | null | undefined; show: (v: number) => string }
export const COMPARED: Record<string, Compared> = {
  xg: { label: 'Expected goals (xG) this season', get: r => r.p.stats.xg, show: v => fmt(v, 1) }, assists: { label: 'Assists this season', get: r => r.p.stats.assists, show: v => fmt(v) },
  shots: { label: 'Shots this season', get: r => r.p.stats.shots, show: v => fmt(v) }, def: { label: 'Tackles, interceptions and recoveries per 90', get: actions90, show: v => fmt(v, 1) },
  share: { label: 'Share of the club’s ball progression', get: r => r.shares.progression.v, show: v => pc(v) }, cpis: { label: 'Impact score', get: r => r.cpis, show: v => fmt(v, 1) },
  gap: { label: 'Replacement gap (points above the club’s cover)', get: r => r.gap, show: v => sgn(v) }, pct: { label: 'Positional percentile for impact', get: r => r.percentile, show: v => ord(v) }
};
export const PAIR_LEVELS = [{ n: 'Season totals', m: ['xg', 'assists', 'shots'] }, { n: 'Rates and shares', m: ['def', 'share'] }, { n: 'Inside the model', m: ['cpis', 'gap', 'pct'] }];
function newPair(metrics: string[], used: Set<string>): PairRound | null {
  for (let i = 0; i < 400; i++) {
    const m = i > 300 ? 'cpis' : any(metrics)!, c = COMPARED[m], pool = eligibleAll().filter(r => (['cpis', 'gap', 'pct'].includes(m) || r.pos !== 'GK') && num(c.get(r))), a = any(pool);
    if (!a || (m === 'xg' && c.get(a)! < 1)) continue;
    const va = c.get(a)!, b = any(pool.filter(r => r.pos === a.pos && r !== a && c.show(c.get(r)!) !== c.show(va)));
    if (!b) continue;
    const key = `hl:${m}:${[a.id, b.id].sort().join('-')}`;
    if (used.has(key) || (i < 200 && Fan.done(key))) continue;
    used.add(key);
    return { m, a: a.id, b: b.id, va, vb: c.get(b)!, key, out: null };
  }
  return null;
}

/* ---- Guess the player ---- */
export const GUESS_POINTS = [25, 20, 15, 10, 5];
function newGuess(ans: Row): GuessRound {
  const t = topMetrics(ans, 2), s = topShare(ans);
  return {
    ans: ans.id, n: 1, out: null, opts: shuffle([ans, ...shuffle(gameModel().ranks[ans.pos].filter(r => r !== ans)).slice(0, 5)]).map(r => r.id), clues: [
      `A ${POS[ans.pos].one} with ${fmt(ans.p.minutes)} minutes. ${POS[ans.pos].why}`, t[0] ? `Standout number: ${lc(METRICS[t[0].k].label)} of ${metricText(t[0].k, t[0])}, ${aboveText(t[0])} the role.` : 'No standout number is available for this player.',
      s ? `Delivers ${pc(s.v)} of their club’s ${PROCESSES[s.k].d}.` : t[1] ? `Second-best metric: ${METRICS[t[1].k].label}.` : `Ranked ${ord(ans.rankTrad)} on conventional numbers.`,
      `Impact score ${fmt(ans.cpis)}, ${ord(ans.rank)} in the role.${ans.gap != null ? ` Replacement gap ${sgn(ans.gap)}.` : ''}`, `Plays for ${ans.t.name}.`]
  };
}

/* ---- Match replay: settled only from records in the dataset ---- */
function newReplay(mi: number): ReplayRound | null {
  const rows = Object.entries(gameView().playerMatches).flatMap(([id, a]) => { const x = a.find(q => q[0] === mi); return x && x[1] >= 60 && G(id) ? [{ id, ix: x[2] }] : []; }).sort((a, b) => b.ix - a.ix || (a.id < b.id ? -1 : 1));
  const win = rows[0], others = win ? rows.filter(x => x.ix < win.ix) : [];
  return others.length ? { mi, win: win.id, opts: shuffle([win, ...shuffle(others).slice(0, 5)]), tent: null, out: null } : null;
}
function replays(): ReplayRound[] {
  const all = gameView().matches.map((_, i) => i), fresh = all.filter(i => !Fan.done(`pred:${dsKey()}#${i}`)), out: ReplayRound[] = [];
  for (const i of shuffle(fresh.length >= 8 ? fresh : all)) { const r = newReplay(i); if (r) out.push(r); if (out.length === 8) break; }
  return out;
}

/* ---- Impact XI ---- */
export const XI: [pos: Pos, x: number, y: number][] = [['GK', 50, 90], ['FB', 13, 70], ['CB', 37, 74], ['CB', 63, 74], ['FB', 87, 70], ['DM', 35, 52], ['DM', 65, 52], ['AM', 50, 36], ['FW', 17, 20], ['FW', 50, 13], ['FW', 83, 20]];
export const XI_BUDGET = 650;
export const xiCost = (r: Row) => Math.max(5, Math.round(r.trad));
export const xiPicks = (s: XiSession) => XI.map((_, i) => { const r = s.slots[i] ? G(s.slots[i]) : undefined; return r?.eligible ? r : null; });
/** The model's own team under the same rules, found by trading impact against cost at several exchange rates. */
export const xiBench = () => cached('xi', () => {
  const ranks = gameModel().ranks; let best: { t: Row[]; c: number; v: number } | null = null;
  for (let l = 0; l <= 3; l += .05) {
    const club: Record<string, number> = {}, t: Row[] = [];
    for (const [p] of [...XI].sort((a, b) => ranks[a[0]].length - ranks[b[0]].length)) {
      const r = ranks[p].filter(x => !t.includes(x) && (club[x.p.teamId] || 0) < 2).sort((a, b) => (b.cpis! - l * xiCost(b)) - (a.cpis! - l * xiCost(a)))[0];
      if (!r) return null;
      club[r.p.teamId] = (club[r.p.teamId] || 0) + 1; t.push(r);
    }
    const c = t.reduce((s, r) => s + xiCost(r), 0), v = mean(t.map(r => r.cpis!));
    if (c <= XI_BUDGET && (!best || v > best.v)) best = { t, c, v };
  }
  return best;
});

/* ---- starting, reading and finishing ---- */
type Fresh = { [K in GameId]: () => Omit<SessionOf<K>, keyof Base | 'game'> | null };
const FRESH: Fresh = {
  'higher-lower': () => { const rounds: PairRound[] = [], used = new Set<string>(); for (const l of PAIR_LEVELS) for (let k = 0; k < 5; k++) { const r = newPair(l.m, used); if (!r) return null; rounds.push(r); } return { i: 0, rounds }; },
  guess: () => { const top = eligibleAll().filter(r => r.rank! <= 6 && gameModel().ranks[r.pos].length > 1), fresh = shuffle(top.filter(r => !Fan.done('guess:' + r.id))), pick = [...fresh, ...shuffle(top.filter(r => !fresh.includes(r)))].slice(0, 5); return pick.length ? { i: 0, rounds: pick.map(newGuess) } : null; },
  quiz: () => ({ i: 0, answers: {}, paid: {} }),
  predict: () => { const rounds = replays(); return rounds.length ? { i: 0, rounds } : null; },
  xi: () => XI.some(([p]) => gameModel().ranks[p].length < POS[p].slots) ? null : { slot: 0, slots: {} }
};
const idsOf = (s: Session): string[] => s.game === 'quiz' ? [] : s.game === 'xi' ? Object.values(s.slots) : s.game === 'guess' ? s.rounds.flatMap(r => [r.ans, ...r.opts]) : s.game === 'predict' ? s.rounds.flatMap(r => [r.win, ...r.opts.map(o => o.id)]) : s.rounds.flatMap(r => [r.a, r.b]);
/** The saved session, unless it names a player who is no longer in the data. */
export function peek<K extends GameId>(g: K): SessionOf<K> | null { const s = Fan.s.games[dsKey()]?.[g]; return s && idsOf(s).every(G) ? s as SessionOf<K> : null; }
function start<K extends GameId>(g: K): SessionOf<K> | null {
  const fresh = FRESH[g]();
  if (!fresh) return null;
  Fan.s.n++;
  const s = { ...fresh, id: `${g}-${Fan.s.n}-${Date.now().toString(36)}`, game: g, score: 0, done: false, started: Date.now() } as unknown as SessionOf<K>;
  (Fan.s.games[dsKey()] ??= {})[g] = s; Fan.save();
  return s;
}
/** Safe to call while rendering: the first call stores the session and later ones return it. */
export const session = <K extends GameId>(g: K) => peek(g) ?? start(g);
export function restart(g: GameId) { if (peek(g)?.done) { start(g); notify(); } }
function finish(s: Session, right?: number, of?: number) { if (s.done) return; s.done = true; Fan.s.results.unshift({ t: Date.now(), game: s.game, id: s.id, score: s.score, right, of }); }
function settle(s: Session, r: { paid?: number }, key: string, pts: number, label: string, ok: boolean, round: number) { r.paid = Fan.award(ok ? key : `${key}:miss:${s.id}`, ok ? pts : 0, label, `${s.id}:${round}`); s.score += r.paid; }
export const progress = (s: Session) => s.game === 'xi' ? { at: Object.keys(s.slots).length, of: 11, word: 'picked' } : s.game === 'quiz' ? { at: Object.keys(s.answers).length, of: QUIZ.length, word: 'answered' } : { at: (s.rounds as { out: unknown }[]).filter(r => r.out != null).length, of: s.rounds.length, word: 'played' };
export const began = (s: Session) => progress(s).at > 0 || (s.game === 'guess' && s.rounds.some(r => r.n > 1)) || (s.game === 'predict' && s.rounds.some(r => r.tent));
const commit = () => { Fan.save(); notify(); };

/* ---- player actions: each one changes the session, saves it, then redraws ---- */
export function guess(s: GuessSession, id: string) {
  const g = s.rounds[s.i];
  if (g.out || !g.opts.includes(id)) return;
  g.out = id; settle(s, g, 'guess:' + g.ans, GUESS_POINTS[g.n - 1], GAMES.guess, id === g.ans, s.i);
  if (s.rounds.every(r => r.out)) finish(s, s.rounds.filter(r => r.out === r.ans).length, s.rounds.length);
  commit();
}
export function clue(s: GuessSession) { const g = s.rounds[s.i]; if (g.out) return; g.n = Math.min(5, g.n + 1); commit(); }
export function nextRound(s: GuessSession | PairSession) { if (s.rounds[s.i].out != null && s.i < s.rounds.length - 1) { s.i++; commit(); } }
export function call(s: PairSession, pick: 'higher' | 'lower') {
  const h = s.rounds[s.i];
  if (h.out != null) return;
  h.pick = pick; h.out = (h.vb > h.va) === (pick === 'higher'); Fan.s.run = h.out ? Fan.s.run + 1 : 0; Fan.s.best = Math.max(Fan.s.best, Fan.s.run);
  settle(s, h, h.key, 5, GAMES['higher-lower'], h.out, s.i);
  if (s.rounds.every(r => r.out != null)) finish(s, s.rounds.filter(r => r.out).length, s.rounds.length);
  commit();
}
export const quizRight = (s: QuizSession) => Object.entries(s.answers).filter(([k, v]) => v === QUIZ[+k].a).length;
export function answer(s: QuizSession, j: number) {
  const i = s.i, r: { paid?: number } = {};
  if (s.answers[i] != null) return;
  s.answers[i] = j; settle(s, r, 'quiz:' + i, 10, `Football IQ question ${i + 1}`, j === QUIZ[i].a, i); s.paid[i] = r.paid ?? 0;
  if (Object.keys(s.answers).length === QUIZ.length) finish(s, quizRight(s), QUIZ.length);
  commit();
}
export function goTo(s: QuizSession | ReplaySession, i: number) { s.i = i; commit(); }
export function tentative(s: ReplaySession, id: string) { const g = s.rounds[s.i]; if (g.out == null) { g.tent = id; commit(); } }
export function lock(s: ReplaySession) {
  const g = s.rounds[s.i];
  if (g.out != null || !g.tent) return;
  g.pick = g.tent; g.out = g.pick === g.win; settle(s, g, `pred:${dsKey()}#${g.mi}`, 50, GAMES.predict, g.out, s.i);
  if (s.rounds.every(r => r.out != null)) finish(s, s.rounds.filter(r => r.out).length, s.rounds.length);
  commit();
}
export function forecast(k: Pos) { if (Fan.s.preds.forecast) return; Fan.s.preds.forecast = { pick: k, settled: false }; Fan.touch(); toast('Forecast locked. No points until official data settles it'); commit(); }
export function xiSlot(s: XiSession, i: number) { s.slot = i; commit(); }
export function xiPick(s: XiSession, id: string) {
  if (s.done) return;
  if (s.slots[s.slot] === id) delete s.slots[s.slot];
  else { s.slots[s.slot] = id; const n = xiPicks(s).findIndex(x => !x); if (n >= 0) s.slot = n; }
  commit();
}
export function xiSubmit(s: XiSession) {
  const L = xiPicks(s).filter((r): r is Row => !!r);
  if (s.done || L.length < 11 || L.reduce((x, r) => x + xiCost(r), 0) > XI_BUDGET) return;
  const B = xiBench(), av = mean(L.map(r => r.cpis!));
  s.score += Fan.award('xi:done', 30, 'Completed an Impact XI', s.id + ':done');
  if (B && av >= .9 * B.v) s.score += Fan.award('xi:90', 40, 'Impact XI within 90% of the model', s.id + ':90');
  s.result = { av, v: B?.v ?? av, pct: B ? 100 * av / B.v : 100, c: B?.c ?? 0, names: B ? B.t.map(r => sur(r.p)) : [] };
  finish(s); commit();
}

/* ---- Daily: one answer, seeded by date, stored on first view. "Hidden gem" means the Discovery rules at their default thresholds. ---- */
export function daily(): Daily | null {
  const old = Fan.s.daily[today()];
  if (old && [old.ans, ...old.opts].every(G)) return old;
  const r = seeded('daily' + today() + dsKey()), all = eligibleAll().filter(x => x.rankTrad && x.rank), gem = new Map(all.map(x => [x, classify(x, DEFAULT_CLS, DEFAULT_CFG.w).id === 'gem']));
  const rest = (a: Row) => all.filter(x => x !== a && x.pos === a.pos && !gem.get(x) && x.gain! <= 0), usable = all.filter(x => rest(x).length >= 3), gems = usable.filter(x => gem.get(x));
  const a = gems.length ? gems : [...usable].sort((x, y) => y.gain! - x.gain!).slice(0, 5);
  if (!a.length) return null;
  const ans = a[r() * a.length | 0], q: Daily = { ans: ans.id, opts: shuffle([ans, ...shuffle(rest(ans), r).slice(0, 3)], r).map(x => x.id), pick: null };
  Fan.s.daily[today()] = q; Fan.save();
  return q;
}
export function answerDaily(q: Daily, id: string) { if (q.pick) return; q.pick = id; Fan.award('daily:' + today(), id === q.ans ? 25 : 0, 'Daily hidden gem'); commit(); }

export const achievements = () => [
  { n: 'First touch', d: 'Earn your first points', ok: Fan.points > 0 }, { n: 'One-clue wonder', d: 'Guess a player from a single clue', ok: Object.entries(Fan.s.ledger).some(([k, v]) => k.startsWith('guess:') && v === 25) },
  { n: 'Sharp mind', d: 'Get 10 quiz questions right', ok: Fan.won('quiz:') >= 10 }, { n: 'On a run', d: 'Reach 5 in a row in Higher or Lower', ok: Fan.s.best >= 5 },
  { n: 'Called it', d: 'Pick the standout in a match replay', ok: Fan.won('pred:') >= 1 }, { n: 'Gem hunter', d: 'Solve 3 daily challenges', ok: Fan.won('daily:') >= 3 }, { n: 'Bargain builder', d: 'Reach 90% of the model’s XI', ok: !!Fan.s.ledger['xi:90'] }];
export const forecastRoles = POS_KEYS;
