import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HashRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.tsx';
import { POS_KEYS, type Dataset, type Tier } from '../src/engine/index.ts';
import { cur, DATA, resetModel, S, setDataset, update } from '../src/model/store.ts';
import { demo } from './data.ts';

let problems: string[];
beforeEach(() => {
  localStorage.clear(); problems = [];
  vi.spyOn(console, 'error').mockImplementation((...a) => { problems.push(a.map(String).join(' ').slice(0, 400)); });
  vi.spyOn(console, 'warn').mockImplementation((...a) => { problems.push(a.map(String).join(' ').slice(0, 400)); });
  vi.stubGlobal('scrollTo', () => {}); Element.prototype.scrollIntoView = () => {};
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); update(resetModel); });

const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => structuredClone(body) }) as Response;
async function open(hash: string, ds: Dataset = demo(), tier: Tier | null = null) {
  vi.stubGlobal('fetch', async () => answer(ds));
  location.hash = hash;
  const { container } = render(<HashRouter><App /></HashRouter>);
  await screen.findByRole('navigation', { name: 'Main' });
  if (tier) act(() => update(() => { S.tier = tier; }));
  return container.querySelector('main')!;
}
function healthy(main: Element) {
  const text = main.textContent ?? '';
  expect(text).not.toMatch(/could not be drawn|undefined|NaN|\[object Object\]|Infinity/);
  expect(text.length).toBeGreaterThan(150);
  expect(problems).toEqual([]);
}

setDataset(demo());
const leaders = POS_KEYS.map(k => cur().leaders[k]!.id), fw = cur().ranks.FW.slice(0, 3).map(r => r.id), zero = DATA.players.find(p => !p.minutes)!.id, always = DATA.players.find(p => p.participation?.segment?.adj === null)!.id;
const PAGES = ['/', ...POS_KEYS.map(k => `/rankings/${k}`), ...[...leaders, zero, always].map(id => `/player/${id}`), '/compare', `/compare/${fw.join()}`, '/discover', '/clubs', '/clubs/ZAM', '/lab', '/method', '/fan', '/fan/daily', '/fan/guess', '/fan/higher-lower', '/fan/quiz', '/fan/predict', '/fan/xi'];

describe('every page draws without errors', () => {
  for (const tier of ['A', 'B', 'C'] as const) it.each(PAGES)(`tier ${tier}: %s`, async hash => healthy(await open('#' + hash, demo(), tier === 'A' ? null : tier)));
  it('analyst mode', async () => { S.analyst = true; S.method = 'tech'; try { for (const p of ['/', `/player/${leaders[5]}`, '/method', '/lab']) { healthy(await open('#' + p)); cleanup(); } } finally { S.analyst = false; S.method = 'simple'; } });
  it('every club', async () => { for (const t of DATA.teams) { healthy(await open(`#/clubs/${t.id}`)); cleanup(); } }, 60_000);
  it('a dataset with two clubs', async () => {
    const ds = demo(), keep = new Set(['ZAM', 'AHL']);
    ds.teams = ds.teams.filter(t => keep.has(t.id)); ds.players = ds.players.filter(p => keep.has(p.teamId)); ds.matches = []; ds.playerMatches = {}; ds.shots = [];
    for (const p of PAGES) { const main = await open('#' + p, structuredClone(ds)); expect([p, main.textContent]).not.toEqual([p, expect.stringMatching(/could not be drawn|undefined|NaN/)]); expect([p, problems]).toEqual([p, []]); cleanup(); }
  }, 60_000);
  it('an unknown address, player or club says so', async () => { for (const p of ['/nothing', '/player/nobody', '/player/constructor', '/clubs/XXX', '/fan/nothing', '/rankings/XX']) { const main = await open('#' + p); expect([p, main.textContent]).not.toEqual([p, expect.stringMatching(/could not be drawn/)]); cleanup(); } });
});

describe('settings that leave gaps', () => {
  it('a player with no score under the current settings gets an explanation, and it recovers', async () => {
    const id = DATA.players.find(p => p.name === 'Mohamed Bassam')!.id, main = await open(`#/player/${id}`);
    act(() => update(() => { S.cfg.w = { ips: 0, tcs: 0, ris: 100 }; S.cfg.ris = { participation: 100, gap: 0, standout: 0 }; }));
    healthy(main); expect(main.textContent).toMatch(/No score under these settings/);
    expect(screen.getByRole('note').textContent).toMatch(/Resampling ranges still use the default rules/);
    act(() => update(resetModel)); healthy(main); expect(main.textContent).toMatch(/Score anatomy/);
  });
  it('an ever-present player is told why there is no adjusted figure', async () => {
    const main = await open(`#/player/${always}`);
    expect(main.textContent).toMatch(/No adjusted figure/); expect(main.textContent).not.toMatch(/the adjusted figure is the one used/);
  });
  it('a fellow starter is not denied', async () => {
    const r = Object.values(cur().byId).find(x => x.eligible && x.gap == null && DATA.players.some(p => p.id !== x.id && p.teamId === x.p.teamId && p.position === x.pos && p.minutes >= 90))!;
    const main = await open(`#/player/${r.id}`);
    expect(main.textContent).toMatch(/fellow starter/); expect(main.textContent).not.toMatch(/No same-role team-mate/);
  });
});

describe('loading', () => {
  it('says in the footer of every page that the statistics are synthetic', async () => { for (const p of PAGES) { await open('#' + p); expect(screen.getByRole('contentinfo').textContent).toMatch(/synthetic statistics/); cleanup(); } }, 60_000);
  it('falls back to the bundled data and says so when the API is down', async () => {
    vi.stubGlobal('fetch', async (url: string) => url.includes('/api/') ? answer({}, false) : answer(demo()));
    location.hash = '#/'; render(<HashRouter><App /></HashRouter>);
    expect((await screen.findByRole('note')).textContent).toMatch(/Backup data/);
  });
  it('falls back when the API sends an invalid dataset', async () => {
    vi.stubGlobal('fetch', async (url: string) => answer(url.includes('/api/') ? { teams: [], players: [] } : demo()));
    location.hash = '#/'; render(<HashRouter><App /></HashRouter>);
    expect((await screen.findByRole('note')).textContent).toMatch(/Backup data/);
  });
  it('offers a retry when both fail', async () => {
    vi.stubGlobal('fetch', async () => answer({}, false));
    location.hash = '#/'; render(<HashRouter><App /></HashRouter>);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    vi.stubGlobal('fetch', async () => answer(demo()));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeTruthy();
  });
});
