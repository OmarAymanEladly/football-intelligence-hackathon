import { beforeEach, describe, expect, it } from 'vitest';
import { Fan, G, today } from '../src/fan/progress.ts';
import { QUIZ } from '../src/fan/quiz.ts';
import * as play from '../src/fan/sessions.ts';
import { DEFAULT_CFG } from '../src/engine/index.ts';
import { resetModel, S, setDataset } from '../src/model/store.ts';
import { demo } from './data.ts';

beforeEach(() => { localStorage.clear(); setDataset(demo()); resetModel(); Fan.reload(); });
const sum = () => Fan.s.hist.reduce((s, h) => s + h.pts, 0);

describe('games', () => {
  it('guess: right answers pay once, and a second answer is ignored', () => {
    const s = play.session('guess')!, g = s.rounds[0];
    play.clue(s); play.guess(s, g.ans); expect(g.paid).toBe(20); expect(Fan.points).toBe(20);
    play.guess(s, g.opts.find(o => o !== g.ans)!); expect(g.out).toBe(g.ans); expect(Fan.points).toBe(20); expect(sum()).toBe(20);
  });
  it('higher or lower: 15 fresh pairs, scored from the stored numbers', () => {
    const s = play.session('higher-lower')!; expect(new Set(s.rounds.map(r => r.key)).size).toBe(15);
    for (let i = 0; i < 15; i++) { const r = s.rounds[s.i]; expect(r.va).not.toBe(r.vb); play.call(s, r.vb > r.va ? 'higher' : 'lower'); play.nextRound(s); }
    expect(s.done).toBe(true); expect(s.score).toBe(75); expect(Fan.points).toBe(75); expect(Fan.s.results).toHaveLength(1);
  });
  it('quiz: a repeat game cannot earn the same points again', () => {
    for (let n = 0; n < 2; n++) { const s = play.session('quiz')!; QUIZ.forEach((q, i) => { play.goTo(s, i); play.answer(s, q.a); }); expect(s.done).toBe(true); expect(s.score).toBe(n ? 0 : 120); play.restart('quiz'); }
    expect(Fan.points).toBe(120);
  });
  it('replay: the winner has the strictly highest index of those shown', () => {
    const s = play.session('predict')!; expect(s.rounds).toHaveLength(8);
    for (const r of s.rounds) { const w = r.opts.find(o => o.id === r.win)!; for (const o of r.opts) if (o !== w) expect(o.ix).toBeLessThan(w.ix); }
    play.tentative(s, s.rounds[0].win); play.lock(s); expect(s.score).toBe(50);
  });
  it('Impact XI: the model team follows the rules, and submitting it pays 70', () => {
    const b = play.xiBench()!, per: Record<string, number> = {}; expect(b.c).toBeLessThanOrEqual(play.XI_BUDGET);
    for (const r of b.t) per[r.p.teamId] = (per[r.p.teamId] ?? 0) + 1;
    expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(2); expect(new Set(b.t.map(r => r.id)).size).toBe(11);
    const s = play.session('xi')!, left = [...b.t];
    play.XI.forEach(([p], i) => { play.xiSlot(s, i); const at = left.findIndex(r => r.pos === p); play.xiPick(s, left.splice(at, 1)[0].id); });
    play.xiSubmit(s); play.xiSubmit(s); expect(s.done).toBe(true); expect(Fan.points).toBe(70);
  });
  it('daily: one answer a day, and it stays the same after a reload', () => {
    const q = play.daily()!, copy = JSON.stringify(q); Fan.reload(); expect(JSON.stringify(play.daily())).toBe(copy);
    const again = play.daily()!; play.answerDaily(again, again.ans); play.answerDaily(again, again.opts.find(o => o !== again.ans)!);
    expect(Fan.points).toBe(25); expect(Fan.s.daily[today()].pick).toBe(again.ans);
  });
});

describe('sessions', () => {
  it('survive a reload unchanged, whatever the model sliders say', () => {
    const before = JSON.stringify(play.session('higher-lower')), id = play.session('guess')!.rounds[0].ans, score = G(id)!.cpis;
    S.cfg = { ...DEFAULT_CFG, w: { ips: 100, tcs: 0, ris: 0 }, elig: { mode: 'share', value: 80 } }; S.tier = 'C'; Fan.reload();
    expect(JSON.stringify(play.session('higher-lower'))).toBe(before); expect(G(id)!.cpis).toBe(score);
  });
  it('do not continue on a different dataset', () => {
    const old = play.session('quiz')!.id, ds = demo(); ds.matches[0].hxg += 1; setDataset(ds);
    expect(play.session('quiz')!.id).not.toBe(old);
    play.session('predict'); const thin = demo(); thin.matches[0].hxg += 1; thin.matches = [...thin.matches]; thin.playerMatches = {}; thin.players.forEach(p => { p.participation = null; }); setDataset(thin);
    expect(play.session('predict')).toBeNull();
  });
});
