import { describe, expect, it } from 'vitest';
import * as next from '../src/engine/index.ts';
// @ts-expect-error plain JavaScript, copied from the prototype
import * as old from './reference/original-engine.js';
import { demo } from './data.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const custom = { w: { ips: 17, tcs: 53, ris: 30 }, ris: { participation: 0, gap: 70, standout: 30 }, shareWeight: 25, k: 0, elig: { mode: 'minutes', value: 700 }, drop: 'interceptions' };
const CONFIGS: [string, any][] = [true, false].flatMap(padj => [
  [`default, padj ${padj}`, { ...next.DEFAULT_CFG, padj }], [`custom, padj ${padj}`, { ...next.DEFAULT_CFG, padj, ...custom }]] as [string, any][]);

/** A seeded set of broken values: missing, null, negative, text, zero. */
function damage(ds: any) {
  let s = 7; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647;
  for (const p of ds.players) {
    for (const k of Object.keys(p.stats)) { const r = rnd(); if (r < .05) delete p.stats[k]; else if (r < .1) p.stats[k] = null; else if (r < .13) p.stats[k] = -3; else if (r < .15) p.stats[k] = '7'; else if (r < .17) p.stats[k] = 0; }
    if (rnd() < .1) p.minutes = 0;
    if (rnd() < .05) p.participation = null;
  }
  for (const t of ds.teams) { if (rnd() < .3) delete t.possession; if (rnd() < .2) delete t.totals; }
  return ds;
}

/** One flat list of every number the engine produces, with the old adjusted-in-place value lined up to the new one. */
function flatten(L: any, isNew: boolean) {
  const out: Record<string, unknown> = {};
  for (const k of next.POS_KEYS) { out[`order ${k}`] = L.ranks[k].map((r: any) => r.id).join(); out[`leader ${k}`] = L.leaders[k]?.id ?? null; }
  for (const [id, r] of Object.entries<any>(L.byId)) {
    for (const k of ['eligible', 'ips', 'tcs', 'ris', 'cpis', 'ipsRaw', 'tcsRaw', 'risRaw', 'trad', 'rank', 'rankTrad', 'gain', 'gap', 'percentile', 'shareScore', 'rateScore', 'risCoverage']) out[`${id} ${k}`] = r[k] ?? null;
    out[`${id} cover`] = r.cover.map((x: any) => x.id).join();
    for (const g of ['metrics', 'shares', 'rates', 'parts']) for (const [k, c] of Object.entries<any>(r[g])) { out[`${id} ${g} ${k}`] = (isNew && g === 'metrics' ? next.scoredValue(c) : c.v) ?? null; out[`${id} ${g} ${k} pct`] = c.pct ?? null; }
  }
  return out;
}

describe('the TypeScript engine gives the same results as the original', () => {
  for (const [data, make] of [['demo data', demo], ['damaged data', () => damage(demo())]] as const) {
    const a = old.Adapter.normalise(make()), b = next.normalise(make());
    it(`reads ${data} the same way`, () => { expect(b.errors).toEqual(a.errors); expect(b.warnings).toEqual(a.warnings); expect(b.ds!.players.length).toBe(a.ds.players.length); });
    for (const tier of ['A', 'B', 'C'] as const) it.each(CONFIGS)(`${data}, tier ${tier}, %s`, (_, cfg) => {
      const x = old.scoreLeague(old.Adapter.forTier(a.ds, tier), cfg), y = next.scoreLeague(next.forTier(b.ds!, tier), cfg), left = flatten(x, false), right = flatten(y, true);
      expect(Object.keys(left).length).toBeGreaterThan(20_000);
      expect(Object.keys(right)).toEqual(Object.keys(left));
      expect(Object.keys(left).filter(k => !Object.is(left[k], right[k])).map(k => [k, left[k], right[k]])).toEqual([]);
      for (const k of next.POS_KEYS) expect(next.stability(y.ranks[k])).toEqual(old.stability(x.ranks[k]));
    });
  }
});

describe('possession adjustment', () => {
  const ds = next.normalise(demo()).ds!, on = next.scoreLeague(next.forTier(ds, 'A'), next.DEFAULT_CFG), off = next.scoreLeague(next.forTier(ds, 'A'), { ...next.DEFAULT_CFG, padj: false });
  it('is on by default', () => expect(next.DEFAULT_CFG.padj).toBe(true));
  it('never replaces the raw figure', () => {
    let adjusted = 0;
    for (const id of Object.keys(on.byId)) for (const k of Object.keys(on.byId[id].metrics)) { const a = on.byId[id].metrics[k], b = off.byId[id].metrics[k]; expect(a.v).toBe(b.v); expect(b.adj).toBeNull(); if (a.adj !== null) { adjusted++; expect(next.PADJ.has(k)).toBe(true); } }
    expect(adjusted).toBeGreaterThan(1000);
  });
});
