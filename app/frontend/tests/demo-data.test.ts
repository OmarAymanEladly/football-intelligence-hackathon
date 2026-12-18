import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CFG, forTier, normalise, POS_KEYS, scoreLeague } from '../src/engine/index.ts';
import { logoOf, photoOf } from '../src/model/media.ts';
import media from '../src/model/media.json';
import { demo, demoText, path } from './data.ts';

const ds = demo(), team = new Map(ds.teams.map(t => [t.id, t]));
const file = (url: string) => path('../public/' + decodeURIComponent(url).replace(/^\/+/, ''));

describe('demo data', () => {
  it('has the 21 clubs and all 648 photographed players', () => { expect(ds.teams).toHaveLength(21); expect(ds.players).toHaveLength(648); expect(new Set(ds.players.map(p => p.id)).size).toBe(648); });
  it('is the same in the backend and in the copy that ships with the site', () => expect(readFileSync(path('../../backend/data/demo-dataset.json'), 'utf8')).toBe(demoText));
  it('is labelled synthetic', () => { expect(ds.meta.source).toBe('synthetic'); expect(ds.meta.notice).toMatch(/DEMO MODE/); });
  it('passes validation with no warnings', () => { const r = normalise(ds); expect(r.errors).toEqual([]); expect(r.warnings).toEqual([]); });
  it('ranks someone in every role', () => { const L = scoreLeague(forTier(normalise(ds).ds!, 'A'), DEFAULT_CFG); for (const k of POS_KEYS) expect(L.leaders[k]).toBeTruthy(); });
  it('has goals that add up between matches and clubs', () => {
    for (const t of ds.teams) { const own = ds.matches.reduce((s, m) => s + (m.home === t.id ? m.hg : m.away === t.id ? m.ag : 0), 0); expect([t.id, t.gf]).toEqual([t.id, own]); }
  });
  it('has player minutes that match their match records', () => {
    for (const p of ds.players) expect([p.id, (ds.playerMatches[p.id] ?? []).reduce((s, m) => s + m[1], 0)]).toEqual([p.id, p.minutes]);
  });
});

describe('a file that does not follow the contract is refused, not half shown', () => {
  it.each<[string, (d: any) => void]>([
    ['stats is text', d => { d.players[0].stats = 'x'; }], ['totals is a number', d => { d.teams[0].totals = 5; }], ['notice is a number', d => { d.meta.notice = 5; }],
    ['draws without scores', d => { d.players[0].bootstrap = { segment: { a: 1 } }; }], ['round is text', d => { d.matches[0].md = 'one'; }], ['a player is null', d => { d.players[0] = null; }]
  ])('%s', (_, damage) => { const d = demo(); damage(d); const r = normalise(d); expect(r.errors.length).toBeGreaterThan(0); expect(r.ds).toBeUndefined(); });
});

describe('pictures', () => {
  it('has a photo of the right person at the right club for every player', () => {
    for (const p of ds.players) {
      const url = photoOf({ id: p.id, p, t: team.get(p.teamId)! } as Parameters<typeof photoOf>[0]);
      expect([p.name, url && existsSync(file(url))]).toEqual([p.name, true]);
      const [folder, name] = decodeURIComponent(url!).split('/').slice(-2);
      expect(folder).toBe(team.get(p.teamId)!.name);
      expect([p.name, (media as any).players?.[p.id]?.[0] ?? p.name, name.endsWith('.webp')]).toEqual([p.name, p.name, true]);
    }
  });
  it('has a logo for every club', () => { for (const t of ds.teams) { const url = logoOf(t); expect([t.name, url && existsSync(file(url))]).toEqual([t.name, true]); } });
  it('ships no pictures that nobody uses', () => {
    const photos = readdirSync(path('../public/media/players'), { recursive: true }).filter(f => String(f).endsWith('.webp'));
    expect(photos).toHaveLength(648); expect(readdirSync(path('../public/media/clubs'))).toHaveLength(21);
  });
});
