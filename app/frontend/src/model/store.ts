/* Application state. One mutable object plus a revision number: every change calls notify(), and the whole page
   re-renders from the cached model. */
import { useSyncExternalStore } from 'react';
import {
  combine, DEFAULT_CFG, forTier, normalise, num, scoreLeague, stability,
  type Config, type Dataset, type Dim, type Draws, type Pos, type Report, type Row, type Scored, type Tier, type Weights
} from '../engine/index.ts';
import { Store } from './storage.ts';

export const BRAND = 'Tacticly';
/** 'auto' = appears only when the dataset itself contains the fields the picture needs. false = never. */
export const FEATURES = { fanZone: true, shotMap: 'auto', heatmap: 'auto', passNetwork: 'auto' } as const;

export type PresetId = 'default' | 'balanced' | 'individual' | 'dependency' | 'context';
export const PRESETS: Record<PresetId, { name: string; w: Weights; d: string }> = {
  default: { name: 'Tacticly default', w: { ips: 30, tcs: 30, ris: 40 }, d: 'Leans slightly towards team-relative evidence' },
  balanced: { name: 'Balanced', w: { ips: 1, tcs: 1, ris: 1 }, d: 'All three dimensions count equally' },
  individual: { name: 'Individual quality', w: { ips: 60, tcs: 20, ris: 20 }, d: 'Closest to a best-player ranking' },
  dependency: { name: 'Team dependency', w: { ips: 20, tcs: 60, ris: 20 }, d: 'Who carries the largest share of the work' },
  context: { name: 'Contextual impact', w: { ips: 20, tcs: 20, ris: 60 }, d: 'What changes around the player, and who could cover' }
};

export type ClassId = 'essential' | 'gem' | 'known' | 'strong' | 'lower' | 'insufficient';
export interface Thresholds { basis: 'pct' | 'score'; ips: number; ris: number; gain: number; min: number; ev: number }
/** Discovery thresholds. Starting points we chose, not official requirements; all of them are sliders on the Discovery page. */
export const DEFAULT_CLS: Thresholds = { basis: 'pct', ips: 75, ris: 75, gain: 3, min: 50, ev: 3 };

export type LensId = 'trad' | 'ips' | 'tcs' | 'cpis';
export type Origin = 'api' | 'backup' | 'file';
export interface LoadMessage { ok: boolean; title: string; lines: string[] }

const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const prefs = Store.get<{ theme?: string; analyst?: boolean }>('prefs', {});

export const S = {
  cfg: clone(DEFAULT_CFG), preset: 'default' as PresetId | null, tier: null as Tier | null,
  theme: (prefs.theme === 'light' ? 'light' : 'dark') as 'light' | 'dark', analyst: !!prefs.analyst,
  homePos: 'FW' as Pos, ctxPos: 'FW' as Pos,
  rk: { all: false, lens: 'cpis' as LensId, sort: 'cpis', dir: -1, club: '', q: '', min: 0, evidence: '', metric: '', mpct: 0 },
  cmp: [] as string[], cmpRaw: false, saved: Store.get<string[][]>('saved', []),
  disc: { pos: '' as Pos | '', club: '', cat: '' as ClassId | '', sel: null as string | null, table: false },
  cls: { ...DEFAULT_CLS },
  labPos: 'DM' as Pos, labOpen: false, method: (prefs.analyst ? 'tech' : 'simple') as 'simple' | 'tech', methodPos: 'DM' as Pos, worked: null as string | null,
  clubAudience: 'coach' as 'coach' | 'director' | 'scout', histAll: false,
  origin: 'api' as Origin, loadMsg: null as LoadMessage | null
};

/* ---- subscription ---- */
let revision = 0;
const listeners = new Set<() => void>();
export const notify = () => { revision++; listeners.forEach(f => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useStore = () => useSyncExternalStore(subscribe, () => revision);
export const update = (f: () => void) => { f(); notify(); };

/* ---- dataset ---- */
export let DATA: Dataset;
export let REPORT: Report;
let version = 0;
export const dataVersion = () => version;
/** Replaces the dataset only if it passes validation. */
export function setDataset(raw: unknown): Report {
  const r = normalise(raw);
  if (r.errors.length || !r.ds) return r;
  REPORT = r; DATA = r.ds; version++; memo.clear();
  S.tier = null; S.cmp = []; S.worked = null; S.disc.sel = null; S.disc.club = ''; S.rk.club = '';
  return r;
}

const memo = new Map<string, unknown>();
/** Oldest entries go first, so the league being shown is never recomputed halfway through a page. */
export function cached<T>(k: string, f: () => T): T {
  const key = version + '|' + k;
  if (memo.has(key)) { const v = memo.get(key) as T; memo.delete(key); memo.set(key, v); return v; }
  const v = f();
  memo.set(key, v);
  if (memo.size > 80) memo.delete(memo.keys().next().value!);
  return v;
}

const cfgKey = (c: Config) => JSON.stringify(c);
export const tier = (): Tier => S.tier && S.tier >= DATA.maxTier ? S.tier : DATA.maxTier;
export const view = () => cached('v' + tier(), () => forTier(DATA, tier()));
export const scoreWith = (cfg: Config): Scored => cached('s' + tier() + cfgKey(cfg), () => scoreLeague(view(), clone(cfg)));
export const cur = () => scoreWith(S.cfg);
export const base = () => scoreWith(DEFAULT_CFG);
export const P = (id: string): Row | undefined => Object.hasOwn(cur().byId, id) ? cur().byId[id] : undefined;
export const cohort = (pos: Pos) => cur().ranks[pos];
export const stab = (pos: Pos) => cached('st' + tier() + cfgKey(S.cfg) + pos, () => stability(cohort(pos)));
export const stateKey = () => tier() + cfgKey(S.cfg);
export const isCustom = () => cfgKey(S.cfg) !== cfgKey(DEFAULT_CFG);
/** Resampled scores come with the dataset and were made with the default rules. Only the dimension weights can be changed live. */
export const resamplingOutdated = () => cfgKey({ ...S.cfg, w: DEFAULT_CFG.w }) !== cfgKey(DEFAULT_CFG);
export const isDemo = () => DATA.meta.source !== 'official';
export const teamOf = (id: string) => DATA.teams.find(t => t.id === id);
export const normW = (w: Weights): Weights => { const s = w.ips + w.tcs + w.ris; return { ips: 100 * w.ips / s, tcs: 100 * w.tcs / s, ris: 100 * w.ris / s }; };

/* ---- uncertainty from resampled matches. Draws hold the three component scores, so weights stay live. ---- */
const drawCache = new WeakMap<Draws, { key: string; v: number[] }>();
export function drawsOf(r: Row, w: Weights = S.cfg.w): number[] | null {
  const d = r.p.draws;
  if (!d) return null;
  const key = JSON.stringify(w), hit = drawCache.get(d);
  if (hit?.key === key) return hit.v;
  const v = d.ips.map((x, i) => combine({ ips: x, tcs: d.tcs[i], ris: d.ris[i] }, w)).filter(num);
  drawCache.set(d, { key, v });
  return v;
}
export function interval(r: Row, w?: Weights) {
  const d = drawsOf(r, w);
  if (!d?.length) return null;
  const s = [...d].sort((a, b) => a - b), q = (f: number) => s[Math.round(f * (s.length - 1))];
  return { lo: q(.1), hi: q(.9) };
}
export const resampleFreq = (pos: Pos) => cached('f' + stateKey() + pos, () => {
  const c = cohort(pos).filter(r => drawsOf(r)?.length);
  if (!c.length) return null;
  const n = drawsOf(c[0])!.length, by: Record<string, { top1: number; top3: number } | undefined> = {};
  c.forEach(r => { by[r.id] = { top1: 0, top3: 0 }; });
  for (let i = 0; i < n; i++) {
    c.map(r => ({ id: r.id, v: drawsOf(r)![i] })).sort((a, b) => b.v - a.v).slice(0, 3)
      .forEach(({ id }, k) => { const o = by[id]!; if (!k) o.top1 += 100 / n; o.top3 += 100 / n; });
  }
  return { n, by };
});

/* ---- actions shared by several pages ---- */
export const savePrefs = () => Store.set('prefs', { theme: S.theme, analyst: S.analyst });
export function setPreset(id: PresetId) { S.cfg.w = { ...PRESETS[id].w }; S.preset = id; }
export function syncPreset() {
  const w = normW(S.cfg.w);
  S.preset = (Object.keys(PRESETS) as PresetId[]).find(k => { const p = normW(PRESETS[k].w); return (['ips', 'tcs', 'ris'] as Dim[]).every(d => Math.abs(p[d] - w[d]) < .6); }) || null;
}
export function resetModel() { S.cfg = clone(DEFAULT_CFG); S.preset = 'default'; }
