/* Fan Zone progress. It reads the same model as the rest of the site and never writes to it.
   Everything is one object saved in this browser under "tacticly.fan" after every action.
   Every paid round has an id (session + round) and a content key (the same question or pair). Each can be paid once.
   The total is always the sum of the ledger, and the history records every entry. */
import { DEFAULT_CFG, forTier, POS_KEYS, scoreLeague, stability, type Pos } from '../engine/index.ts';
import { Store } from '../model/storage.ts';
import { cached, DATA, dataVersion, isDemo, notify } from '../model/store.ts';
import { toast } from '../model/toast.ts';
import type { GameId, Session } from './sessions.ts';

export const LEVELS: [from: number, name: string][] = [[0, 'Football Fan'], [100, 'Football Expert'], [250, 'Tactical Analyst'], [500, 'Elite Scout'], [900, 'Football Intelligence Master']];
export interface Daily { ans: string; opts: string[]; pick: string | null }
interface FanState {
  name: string; n: number; ledger: Record<string, number>; rounds: Record<string, number>;
  hist: { t: number; label: string; pts: number; rid?: string }[]; preds: { forecast?: { pick: Pos; settled: boolean; ans?: Pos } };
  days: string[]; games: Record<string, Partial<Record<GameId, Session>>>; daily: Record<string, Daily>;
  results: { t: number; game: GameId; id: string; score: number; right?: number; of?: number }[]; best: number; run: number;
}
const load = (): FanState => ({ name: 'You', n: 0, ledger: {}, rounds: {}, hist: [], preds: {}, days: [], games: {}, daily: {}, results: [], best: 0, run: 0, ...Store.get<Partial<FanState>>('fan', {}) });

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());

export const Fan = {
  s: load(), saved: true,
  reload() { this.s = load(); notify(); },
  save() { this.saved = Store.set('fan', this.s); },
  get points() { return Object.values(this.s.ledger).reduce((a, b) => a + b, 0); },
  /** Returns the points actually added. key = the content (can pay once ever), rid = session + round (can be settled once). */
  award(key: string, pts: number, label: string, rid = key): number {
    if (rid in this.s.rounds) return this.s.rounds[rid];
    const paid = key in this.s.ledger ? 0 : pts;
    if (!(key in this.s.ledger)) this.s.ledger[key] = pts;
    this.s.rounds[rid] = paid; this.s.hist.unshift({ t: Date.now(), label, pts: paid, rid }); this.touch(); this.save();
    if (paid) toast(`+${paid} points: ${label}`); else if (pts) toast('Right. You already earned the points for this one');
    return paid;
  },
  done(key: string) { return key in this.s.ledger; },
  touch() { const d = today(); if (!this.s.days.includes(d)) this.s.days.push(d); },
  streak() { let n = 0; const d = new Date(), has = () => this.s.days.includes(iso(d)); if (!has()) d.setDate(d.getDate() - 1); while (has()) { n++; d.setDate(d.getDate() - 1); } return n; },
  level() { const p = this.points, i = LEVELS.filter(l => p >= l[0]).length - 1; return { i, name: LEVELS[i][1], from: LEVELS[i][0], to: LEVELS[i + 1]?.[0] }; },
  won(prefix: string) { return Object.entries(this.s.ledger).filter(([k, v]) => k.startsWith(prefix) && v > 0).length; }
};
/** Another tab changed the saved progress: use the newer copy instead of overwriting it. */
export const watchOtherTabs = () => addEventListener('storage', e => { if (e.key === 'tacticly.fan') Fan.reload(); });

/* Games always use the full dataset and the default model, so the sliders and the data-tier switch cannot change an answer. */
export const gameView = () => cached('gv', () => forTier(DATA, DATA.maxTier));
export const gameModel = () => cached('gm', () => scoreLeague(gameView(), DEFAULT_CFG));
export const G = (id: string) => { const m = gameModel().byId; return Object.hasOwn(m, id) ? m[id] : undefined; };
export const eligibleAll = () => POS_KEYS.flatMap(k => gameModel().ranks[k]);

let keyOf = { version: -1, key: '' };
/** Identifies the loaded dataset, so a saved game is never continued on different numbers. */
export function dsKey() {
  if (keyOf.version !== dataVersion()) keyOf = { version: dataVersion(), key: [DATA.meta.source, DATA.meta.seed ?? DATA.meta.season ?? '', DATA.teams.length, DATA.players.length, DATA.matches.reduce((s, m) => s + m.hxg * (m.md + 1), 0).toFixed(1), DATA.maxTier].join(':') };
  return keyOf.key;
}

export function settleForecast() {
  const f = Fan.s.preds.forecast;
  if (!f || f.settled || isDemo()) return;
  const m = gameModel(), s = POS_KEYS.flatMap(k => { const l = m.leaders[k]; return l ? [{ k, v: stability(m.ranks[k])[l.id].top1 }] : []; }).sort((a, b) => a.v - b.v);
  if (!s.length) return;
  f.settled = true; f.ans = s[0].k; Fan.save();
  Fan.award('pred:forecast', f.ans === f.pick ? 50 : 0, 'Official data forecast');
}
