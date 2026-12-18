import { useId, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { combine, mean, METRICS, num, POS, PROCESSES, type Pos, type Row, type Scored, type Weights } from '../engine/index.ts';
import { adjNote, fmt, mval, ord, pc } from '../model/format.ts';
import { ini, sur } from '../model/players.ts';
import { useWidth } from './screen.ts';
import { Avatar, css } from './ui.tsx';
import { initials, photoOf } from '../model/media.ts';
import { base, cached, cohort, cur, interval, normW, P, PRESETS, S, stateKey, type PresetId } from '../model/store.ts';

export const COLS = ['var(--p1)', 'var(--p2)', 'var(--p3)'];
const polar = (cx: number, cy: number, r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
const arc = (r: number, a0: number, a1: number) => {
  const [x0, y0] = polar(50, 50, r, a0), [x1, y1] = polar(50, 50, r, a1);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};
const onKey = (f: () => void) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } };

/** Impact Fingerprint: petals = role metrics (percentile), inner ring = team process shares, outer ring = team-relative evidence. */
export function Rosette({ r, size = 40, full }: { r: Row; size?: number; full?: boolean }) {
  const keys = Object.keys(POS[r.pos].ips), n = keys.length, big = full || size > 60, R = big ? 33 : 40;
  const tip = (t: string) => full ? { 'data-tip': t, tabIndex: 0 } : {};
  const ring = (items: { id: string; p: number | null; t: string }[], rad: number, col: string, w: number) => items.map((x, i) => {
    const g = .09, a0 = 2 * Math.PI * i / items.length + g, a1 = 2 * Math.PI * (i + 1) / items.length - g;
    return <g key={x.id} fill="none" stroke={col} strokeWidth={w}><path d={arc(rad, a0, a1)} strokeOpacity=".22" />
      {num(x.p) ? <path d={arc(rad, a0, a0 + (a1 - a0) * Math.max(.03, x.p / 100))} {...tip(x.t)} /> : null}</g>;
  });
  return <svg className="ros" width={size} height={size} viewBox="0 0 100 100" {...(full ? { role: 'img', 'aria-label': `Impact fingerprint of ${r.p.name}` } : { 'aria-hidden': true })}>
    {keys.map((k, i) => {
      const a = 360 * i / n, cell = r.metrics[k], m = cell.pct, L = num(m) ? 9 + (R - 9) * m / 100 : 14, w = L * Math.tan(Math.PI / n) * .82;
      return <path key={k} transform={`rotate(${a.toFixed(1)} 50 50)`} d={`M50 50C${50 - w} ${50 - L * .45} ${50 - w * .75} ${50 - L * .85} 50 ${50 - L}C${50 + w * .75} ${50 - L * .85} ${50 + w} ${50 - L * .45} 50 50Z`}
        {...(num(m) ? { fill: 'var(--ips)', fillOpacity: (.45 + .55 * m / 100).toFixed(2) } : { fill: 'none', stroke: 'var(--ink3)', strokeDasharray: '2 2' })}
        {...tip(`${METRICS[k].label}: ${mval(k, cell.v)}${num(cell.adj) ? `\n${adjNote(k, cell)}` : ''}${num(m) ? `\nPercentile ${Math.round(m)}` : '\nNot available'}`)} />;
    })}
    {big ? ring(Object.keys(POS[r.pos].tcs).map(k => ({ id: k, p: r.shares[k].pct, t: `${PROCESSES[k].label}: ${pc(r.shares[k].v)} of the team\nPercentile ${fmt(r.shares[k].pct)}` })), 38.5, 'var(--tcs)', 4.5) : null}
    {ring(([['participation', 'Adjusted participation'], ['gap', 'Replacement gap'], ['standout', 'Margin over own squad']] as const).map(([k, t]) => ({ id: k, p: r.parts[k].pct, t: `${t}\nPercentile ${fmt(r.parts[k].pct)}` })), 45, 'var(--ris)', big ? 4.5 : 6)}
    <circle cx="50" cy="50" r={size > 60 ? 3.4 : 5} fill="var(--ink)" />
  </svg>;
}

const SHORT: [string, string][] = [['Expected goals (xG)', 'xG'], ['Expected assists (xA)', 'xA'], ['Successful dribbles', 'Dribbles'], ['Errors leading to shots', 'Few errors'], ['Possession lost', 'Ball security'], ['Progressive', 'Prog.'], ['Touches in the box', 'Box touches']];
const short = (s: string) => SHORT.reduce((t, [a, b]) => t.replace(a, b), s);

/** Breaks a long label at the space nearest to its middle. */
const twoLines = (s: string) => {
  if (s.length < 11 || !s.includes(' ')) return [s];
  const at = [...s.matchAll(/ /g)].map(m => m.index).sort((a, b) => Math.abs(a - s.length / 2) - Math.abs(b - s.length / 2))[0];
  return [s.slice(0, at), s.slice(at + 1)];
};

export function Radar({ list, keys }: { list: { r: Row; c: string }[]; keys: string[] }) {
  const [ref, W] = useWidth(440), slim = W < 440, R = slim ? Math.min(122, W / 2 - 74) : 122, H = slim ? 2 * R + 86 : 370, cx = W / 2, cy = slim ? R + 42 : 182, n = keys.length, at = (i: number, f: number) => polar(cx, cy, R * f, 2 * Math.PI * i / n);
  const pts = (f: (k: string, i: number) => number) => keys.map((k, i) => at(i, f(k, i)).map(v => v.toFixed(1)).join()).join(' ');
  return <svg className="ch" ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Radar chart of positional percentiles">
    {[25, 50, 75, 100].map(g => <polygon key={g} className="gl" points={pts(() => g / 100)} />)}
    {keys.map((k, i) => {
      const [x, y] = at(i, 1), [tx, ty] = polar(cx, cy, R + (slim ? 11 : 16), 2 * Math.PI * i / n), lines = slim ? twoLines(short(METRICS[k].label)) : [short(METRICS[k].label)];
      return <g key={k}><line className="gl" x1={cx} y1={cy} x2={x} y2={y} /><text textAnchor={Math.abs(tx - cx) < 12 ? 'middle' : tx > cx ? 'start' : 'end'}>{lines.map((t, j) =>
        <tspan key={t} x={tx} y={ty + 4 + 13 * (j - (lines.length - 1) * (1 - (ty - cy) / R) / 2)}>{t}</tspan>)}</text></g>;
    })}
    {list.map(({ c, r }) => <g key={r.id}><polygon points={pts(k => (r.metrics[k].pct ?? 0) / 100)} fill={c} fillOpacity=".1" stroke={c} strokeWidth="2" strokeLinejoin="round" />
      {keys.map((k, i) => {
        const m = r.metrics[k], [x, y] = at(i, (m.pct ?? 0) / 100);
        return <circle key={k} cx={x} cy={y} r="4.5" fill={num(m.pct) ? c : 'none'} stroke="var(--panel)" strokeWidth="1.5"
          data-tip={`${r.p.name}\n${METRICS[k].label}: ${mval(k, m.v)}${num(m.adj) ? `\n${adjNote(k, m)}` : ''}${num(m.pct) ? `\nPercentile ${Math.round(m.pct)}` : '\nNot available'}`} />;
      })}</g>)}
  </svg>;
}

/** Individual against team-relative scatter with quadrants. */
export function Scatter({ rows, sel, onPick }: { rows: Row[]; sel: string | null; onPick: (id: string) => void }) {
  const [ref, W] = useWidth(760), slim = W < 500, H = slim ? Math.round(W * 1.15) : W * 560 / 760, m = slim ? { l: 38, r: 4, t: 8, b: 42 } : { l: 46, r: 14, t: 14, b: 44 }, x = (v: number) => m.l + (W - m.l - m.r) * v / 100, y = (v: number) => H - m.b - (H - m.t - m.b) * v / 100;
  const lab = rows.find(r => r.id === sel);
  const nearest = (e: MouseEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[role=button]')) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse()), far = (r: Row) => Math.hypot(x(r.ips!) - p.x, y(r.ris!) - p.y);
    const [hit] = [...rows].sort((a, b) => far(a) - far(b));
    if (hit && far(hit) < 24) onPick(hit.id);
  };
  return <svg className="ch" ref={ref} onClick={nearest} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Scatter plot of individual performance against team-relative impact">
    {[0, 25, 50, 75, 100].map(g => <g key={g}><line className="gl" x1={x(g)} x2={x(g)} y1={y(0)} y2={y(100)} /><line className="gl" x1={x(0)} x2={x(100)} y1={y(g)} y2={y(g)} />
      <text x={x(g)} y={H - m.b + 18} textAnchor="middle">{g}</text><text x={m.l - 8} y={y(g) + 4} textAnchor="end">{g}</text></g>)}
    <rect x={x(0)} y={y(100)} width={x(50) - x(0)} height={y(50) - y(100)} fill="var(--ris)" fillOpacity=".09" />
    <line className="ref" x1={x(50)} x2={x(50)} y1={y(0)} y2={y(100)} /><line className="ref" x1={x(0)} x2={x(100)} y1={y(50)} y2={y(50)} />
    {([['Hidden gems', 1.5, 96, 'start'], ['Essential stars', 98.5, 96, 'end'], [slim ? 'Lower impact' : 'Lower estimated impact', 1.5, 2, 'start'], ['Strong individuals', 98.5, 2, 'end']] as const).map(([t, a, b, an]) =>
      <text key={t} className="hi" x={x(a)} y={y(b)} textAnchor={an} style={{ font: `600 ${slim ? 14 : 16}px var(--disp)` }}>{t}</text>)}
    <text x={x(50)} y={H - 5} textAnchor="middle">Individual performance (IPS), 50 = {slim ? 'average' : 'positional average'}</text>
    <text transform={`translate(12 ${y(50)}) rotate(-90)`} textAnchor="middle">Team-relative impact (RIS)</text>
    {[...rows].sort((a, b) => +(a.id === sel) - +(b.id === sel)).map(r => {
      const on = r.id === sel, gem = r.ips! < 50 && r.ris! >= 50, pick = () => onPick(r.id);
      return <circle key={r.id} tabIndex={0} role="button" aria-label={`${r.p.name}, ${r.t.name}`} aria-pressed={on} onClick={pick} onKeyDown={onKey(pick)} cx={x(r.ips!).toFixed(1)} cy={y(r.ris!).toFixed(1)} r={on ? (slim ? 8 : 10) : slim ? 4 + 2.5 * (r.availableShare ?? 0) / 100 : 6 + 3 * (r.availableShare ?? 0) / 100}
        fill={on ? 'var(--accent)' : gem ? 'var(--ris)' : 'var(--p0)'} stroke="var(--panel)" strokeWidth={slim ? 1 : 2} style={{ cursor: 'pointer' }} data-tip={`${r.p.name}, ${r.t.name}\n${POS[r.pos].one}\nIPS ${fmt(r.ips)} · RIS ${fmt(r.ris)} · Impact ${fmt(r.cpis, 1)}`} />;
    })}
    {lab ? <text className="hi" x={x(lab.ips!) + (lab.ips! > 75 ? -14 : 14)} y={y(lab.ris!) + 5} textAnchor={lab.ips! > 75 ? 'end' : 'start'} style={{ paintOrder: 'stroke', stroke: 'var(--panel)', strokeWidth: 4 }}>{sur(lab.p)}</text> : null}
  </svg>;
}

type RankKey = 'rank' | 'rankTrad';
export interface SlopeData { all: number; from: RankKey; to: RankKey; a: string; b: string; left: { r: Row; f: number }[]; right: Row[]; rise?: Row; riseFrom?: number; lead?: Row }
/** Rank movement between two lists for the top ten of the second one. */
export function slopeData(pos: Pos, from: RankKey = 'rankTrad', to: RankKey = 'rank', a = 'Conventional statistics', b = 'Contextual impact', src: Scored = cur(), dst: Scored = cur(), n = 10): SlopeData {
  const all = dst.ranks[pos], right = [...all].sort((p, q) => p[to]! - q[to]!).slice(0, n);
  const left = right.flatMap(r => { const f = src.byId[r.id]?.[from]; return f ? [{ r, f }] : []; }).sort((p, q) => p.f - q.f);
  const top = [...left].sort((p, q) => (q.f - q.r[to]!) - (p.f - p.r[to]!))[0];
  return { all: all.length, from, to, a, b, left, right, rise: top?.r, riseFrom: top?.f, lead: right[0] };
}
export function Slope({ d, compact }: { d: SlopeData; compact?: boolean }) {
  const go = useNavigate(), [ref, w] = useWidth(720), slim = w < (compact ? 380 : 560), rh = slim ? 36 : 31, xs = slim ? w / 2 - 28 : 270, xe = slim ? w / 2 + 28 : 450, gap = slim ? 9 : 12;
  const H = d.right.length * rh + 34, ry = (id: string) => 44 + d.right.findIndex(r => r.id === id) * rh, name = (r: Row) => { const s = ini(r.p); return slim && s.length > 16 ? s.slice(0, 15) + '…' : s; };
  return <svg className="ch" ref={ref} viewBox={slim ? `0 0 ${w} ${H}` : compact ? `135 0 545 ${H}` : `0 0 720 ${H}`} role="group" aria-label="Rank movement">
    {slim ? <><text x="0" y="14">{d.a}</text><text x={w} y="14" textAnchor="end">{d.b}</text></> : <><text x={xs - 12} y="14" textAnchor="end">{d.a}</text><text x={xe + 12} y="14">{d.b}</text></>}
    {d.left.map(({ r, f }, i) => {
      const lead = r.id === d.lead?.id, rise = r.id === d.rise?.id, hi = lead || rise, col = lead ? 'var(--accent)' : rise ? 'var(--ris)' : 'var(--p0)', ly = 44 + i * rh, y = ry(r.id), open = () => void go(`/player/${r.id}`);
      return <g key={r.id} className="go" tabIndex={0} role="link" aria-label={`${r.p.name}, ${r.t.name}: ${ord(f)} to ${ord(r[d.to])}`} onClick={open} onKeyDown={onKey(open)} data-tip={`${r.p.name}, ${r.t.name}\n${ord(f)} → ${ord(r[d.to])} of ${d.all}`}>
        {slim ? <rect x="0" y={ly - rh / 2} width={w} height={rh} fill="transparent" /> : null}
        <path d={`M${xs} ${ly}C${(xs + xe) / 2} ${ly} ${(xs + xe) / 2} ${y} ${xe} ${y}`} fill="none" stroke={col} strokeWidth={hi ? 3 : 2} strokeOpacity={hi ? 1 : .6} />
        <circle cx={xs} cy={ly} r="4.5" fill={col} /><circle cx={xe} cy={y} r="4.5" fill={col} />
        <text className={hi ? 'hi' : ''} x={xs - gap} y={ly + 4} textAnchor="end" style={{ fontSize: 13.5 }}>{name(r)}  {f}</text>
        <text className={hi ? 'hi' : ''} x={xe + gap} y={y + 4} style={{ fontSize: 13.5 }}>{r[d.to]}  {name(r)}{slim ? '' : `, ${r.t.name}`}</text></g>;
    })}
  </svg>;
}

/* ---- Weight map: which player leads at every possible mix of the three weights ---- */
const TRI = { W: 520, H: 480, A: [260, 46], B: [40, 427], C: [480, 427] } as const; // A = RIS, B = IPS, C = TCS
const triPoint = (r: number, i: number): [number, number] => [TRI.A[0] * r + TRI.B[0] * i + TRI.C[0] * (1 - r - i), TRI.A[1] * r + TRI.B[1] * i + TRI.C[1] * (1 - r - i)];
const xy = ([x, y]: [number, number]): string => `${x.toFixed(1)},${y.toFixed(1)}`;
const N_MAP = 32;
type Pt = [number, number];
export interface WeightMapData {
  cells: { points: string; m: [number, number]; id: string; lead: number; second: string | null }[];
  borders: string; top: { r: Row; c: string; p: number }[]; rest: number; at: (w: Weights) => string | null;
}
/** Leader at every mix. The border between two players is where their weighted scores are equal, so it is found exactly on each edge of the grid. */
export const weightMap = (pos: Pos): WeightMapData => cached('wm' + stateKey() + pos, () => {
  const co = cohort(pos), N = N_MAP, wOf = (r: number, i: number) => ({ ris: r, ips: i, tcs: 1 - r - i });
  const rank = (w: Weights) => { let a: Row | null = null, av = -Infinity, b: Row | null = null, bv = -Infinity; for (const r of co) { const x = combine(r, w) ?? -Infinity; if (x > av) { b = a; bv = av; a = r; av = x; } else if (x > bv) { b = r; bv = x; } } return { a, av, b, bv }; };
  const V: Record<string, { w: Weights; p: Pt; r: ReturnType<typeof rank> }> = {};
  for (let a = 0; a <= N; a++) for (let b = 0; a + b <= N; b++) { const w = wOf(a / N, b / N); V[a + ',' + b] = { w, p: triPoint(a / N, b / N), r: rank(w) }; }
  const cells: WeightMapData['cells'] = [], area: Record<string, number> = {}, borders: string[] = [];
  const shoelace = (q: Pt[]) => Math.abs(q.reduce((s, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]; return s + x * v - u * y; }, 0)) / 2;
  const cross = (P1: typeof V[string], P2: typeof V[string], A: Row, B: Row): Pt => {
    const d1 = (combine(A, P1.w) ?? 0) - (combine(B, P1.w) ?? 0), d2 = (combine(A, P2.w) ?? 0) - (combine(B, P2.w) ?? 0), u = d1 / (d1 - d2), t = Number.isFinite(u) ? Math.min(1, Math.max(0, u)) : .5;
    return [P1.p[0] + (P2.p[0] - P1.p[0]) * t, P1.p[1] + (P2.p[1] - P1.p[1]) * t];
  };
  const add = (q: Pt[], vs: typeof V[string][]) => {
    const r = vs[0].r, id = r.a!.id, m = vs.map(v => v.w), lead = mean(vs.map(v => v.r.av - v.r.bv));
    area[id] = (area[id] || 0) + shoelace(q);
    cells.push({ points: q.map(xy).join(' '), m: [mean(m.map(w => w.ris)), mean(m.map(w => w.ips))], id, lead: Number.isFinite(lead) ? lead : 99, second: r.b?.id ?? null });
  };
  const seg = (a: Pt, b: Pt) => borders.push(`M${xy(a)}L${xy(b)}`);
  for (let a = 0; a < N; a++) for (let b = 0; a + b < N; b++) for (const up of [true, false]) {
    if (!up && a + b >= N - 1) continue;
    const t = (up ? [[a, b], [a + 1, b], [a, b + 1]] : [[a + 1, b], [a, b + 1], [a + 1, b + 1]]).map(([p, q]) => V[p + ',' + q]), ids = t.map(v => v.r.a!.id);
    if (ids[0] === ids[1] && ids[1] === ids[2]) { add(t.map(v => v.p), t); continue; }
    const odd = ids.findIndex((x, i) => ids[(i + 1) % 3] === ids[(i + 2) % 3] && x !== ids[(i + 1) % 3]);
    if (odd >= 0) {
      const L = t[odd], [P, Q] = [t[(odd + 1) % 3], t[(odd + 2) % 3]], A = P.r.a!, B = L.r.a!, x1 = cross(P, L, A, B), x2 = cross(Q, L, A, B);
      add([L.p, x2, x1], [L]); add([P.p, Q.p, x2, x1], [P, Q]); seg(x1, x2); continue;
    }
    const g: Pt = [mean(t.map(v => v.p[0])), mean(t.map(v => v.p[1]))];
    t.forEach((v, i) => { const n = t[(i + 1) % 3], pv = t[(i + 2) % 3], m1 = cross(v, n, v.r.a!, n.r.a!), m0 = cross(pv, v, pv.r.a!, v.r.a!); add([v.p, m1, g, m0], [v]); seg(g, m1); });
  }
  const whole = Object.values(area).reduce((s, x) => s + x, 0), bl = base().leaders[pos]?.id, order = Object.entries(area).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const ids = [...new Set([...(bl && area[bl] ? [bl] : []), ...order])].slice(0, 3), top = ids.map((id, i) => ({ r: P(id)!, c: COLS[i], p: 100 * area[id] / whole }));
  return { cells, borders: borders.join(''), top, rest: Math.max(0, 100 - top.reduce((s, x) => s + x.p, 0)), at: w => rank({ ris: w.ris / 100, ips: w.ips / 100, tcs: w.tcs / 100 }).a?.id ?? null };
});

const CORNERS = [['ris', TRI.A, 'Team-relative'], ['ips', TRI.B, 'Individual'], ['tcs', TRI.C, 'Contribution']] as const;
/** The map itself: regions shaded by how clearly their player leads, photos on the larger regions, presets as diamonds, the current mix as a ring. */
export function WeightMap({ d, onPick }: { d: WeightMapData; onPick: (w: Weights) => void }) {
  const uid = useId().replace(/:/g, ''), [ref, width] = useWidth(TRI.W), k = Math.min(2.2, TRI.W / width), f = (px: number) => px * k;
  const col = (id: string) => d.top.find(x => x.r.id === id)?.c ?? 'var(--p0)', w = normW(S.cfg.w), [px, py] = triPoint(w.ris / 100, w.ips / 100);
  const click = (e: MouseEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[role=button]')) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse()), { A, B, C } = TRI;
    const ris = (p.y - B[1]) / (A[1] - B[1]), tcs = (p.x - B[0] - (A[0] - B[0]) * ris) / (C[0] - B[0]), ips = 1 - ris - tcs;
    if (Math.min(ris, tcs, ips) < -.02) return;
    const q = (v: number) => Math.max(0, Math.round(v * 20) * 5), o = { ips: q(ips), tcs: q(tcs), ris: 0 };
    o.ris = Math.max(0, 100 - o.ips - o.tcs); onPick(o);
  };
  const grid = [.2, .4, .6, .8].flatMap(t => [[triPoint(t, 1 - t), triPoint(t, 0)], [triPoint(1 - t, t), triPoint(0, t)], [triPoint(1 - t, 0), triPoint(0, 1 - t)]]);
  const name = (id: string | null) => id ? P(id)?.p.name ?? '' : '';
  const marks: Pt[] = [[px, py], ...(Object.keys(PRESETS) as PresetId[]).map(id => { const p = normW(PRESETS[id].w); return triPoint(p.ris / 100, p.ips / 100); })];
  /** Where a player's photo goes: near the middle of their region, but clear of the diamonds and the ring. */
  const spot = (id: string): Pt | null => {
    const all = d.cells.filter(c => c.id === id).map(c => ({ c, at: triPoint(c.m[0], c.m[1]) }));
    if (!all.length) return null;
    const R = f(19), h = TRI.B[1] - TRI.A[1], inside = all.filter(({ c: { m } }) => m[0] * h >= R + f(26) && m[1] * h >= f(6) && (1 - m[0] - m[1]) * h >= f(6)), cs = inside;
    if (!cs.length) return null;
    const mid: Pt = [mean(cs.map(q => q.at[0])), mean(cs.map(q => q.at[1]))], gap = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    return cs.reduce((best, q) => { const label: Pt = [q.at[0], q.at[1] + R + f(12)], v = Math.min(3 * R, ...marks.flatMap(m => [gap(m, q.at), gap(m, label) + f(6)])) + Math.min(1, q.c.lead / 4) * R - .25 * gap(q.at, mid); return v > best.v ? { v, at: q.at } : best; }, { v: -Infinity, at: mid }).at;
  };
  return <svg className="ch wmap" id="tri" ref={ref} onClick={click} viewBox={`0 0 ${TRI.W} ${TRI.H}`} style={{ maxWidth: 540, cursor: 'crosshair', margin: 'auto' }} role="img" aria-label="Map of leaders by weight mix">
    <defs>{CORNERS.map(([a, p], i) => { const [b, q] = CORNERS[(i + 1) % 3]; return <linearGradient key={a} id={`${uid}${a}`} gradientUnits="userSpaceOnUse" x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]}><stop offset="0" stopColor={`var(--${a})`} /><stop offset="1" stopColor={`var(--${b})`} /></linearGradient>; })}
      {d.top.map((_, i) => <clipPath key={i} id={`${uid}c${i}`}><circle r={f(19)} /></clipPath>)}</defs>
    <g>{d.cells.map((c, i) => <polygon key={i} points={c.points} fill={col(c.id)} fillOpacity={(.34 + .66 * Math.min(1, c.lead / 7)).toFixed(2)} stroke={col(c.id)} strokeOpacity=".3" strokeWidth=".6" strokeLinejoin="round"
      data-tip={`Individual ${fmt(100 * c.m[1])}% · Contribution ${fmt(100 * (1 - c.m[0] - c.m[1]))}% · Team-relative ${fmt(100 * c.m[0])}%\nLeader: ${name(c.id)}${c.second ? `\n${c.lead < .05 ? 'Level with' : `${fmt(c.lead, 1)} points ahead of`} ${name(c.second)}` : ''}`} />)}</g>
    <g className="grid">{grid.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}</g>
    <path d={d.borders} fill="none" stroke="var(--panel)" strokeWidth={f(2.6)} strokeLinecap="round" pointerEvents="none" />
    {CORNERS.map(([a, p], i) => { const q = CORNERS[(i + 1) % 3][1]; return <line key={a} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={`url(#${uid}${a})`} strokeWidth="4" strokeLinecap="round" />; })}
    {d.top.map(({ r, c, p: share }, i) => {
      if (share < 6) return null;
      const at = spot(r.id);
      if (!at) return null;
      const [x, y] = at, photo = photoOf(r), R = f(19);
      return <g key={r.id} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} pointerEvents="none">
        <circle r={R + 3} fill="var(--panel)" /><circle r={R} fill={r.t.colors[0] || '#33415F'} />
        <text y={f(5)} textAnchor="middle" style={{ font: `700 ${f(13)}px var(--disp)`, fill: '#fff' }}>{initials(r.p.name)}</text>
        {photo ? <image href={photo} x={-R} y={-R} width={2 * R} height={2 * R} clipPath={`url(#${uid}c${i})`} preserveAspectRatio="xMidYMid slice" /> : null}
        <circle r={R + 1.5} fill="none" stroke={c} strokeWidth={f(2.5)} />
        <text className="hi" y={R + f(17)} textAnchor="middle" style={{ fontSize: f(13), paintOrder: 'stroke', stroke: 'var(--panel)', strokeWidth: f(4), strokeLinejoin: 'round' }}>{sur(r.p)}</text></g>;
    })}
    {(Object.keys(PRESETS) as PresetId[]).map(id => {
      const p = normW(PRESETS[id].w), [x, y] = triPoint(p.ris / 100, p.ips / 100), s = f(6), pick = () => onPick({ ...PRESETS[id].w });
      return <path key={id} className="preset" role="button" tabIndex={0} aria-label={`Try the ${PRESETS[id].name} mix`} onClick={pick} onKeyDown={onKey(pick)} d={`M${x} ${y - s}L${x + s} ${y}L${x} ${y + s}L${x - s} ${y}Z`}
        data-tip={`${PRESETS[id].name}: ${fmt(p.ips)} / ${fmt(p.tcs)} / ${fmt(p.ris)}\n${PRESETS[id].d}`} />;
    })}
    <g transform={`translate(${px.toFixed(1)} ${py.toFixed(1)})`} pointerEvents="none"><circle className="pulse" r={f(9)} fill="none" stroke="var(--ink)" strokeWidth="2" /><circle r={f(8)} fill="var(--ink)" stroke="var(--bg)" strokeWidth={f(3)} /></g>
    {CORNERS.map(([a, p, t], i) => <g key={a}><circle cx={p[0]} cy={p[1]} r={f(6)} fill={`var(--${a})`} stroke="var(--panel)" strokeWidth="2" />
      <text className="hi" x={p[0] + (i === 0 ? 0 : i === 1 ? -6 : 6)} y={i === 0 ? p[1] - f(14) : p[1] + f(26)} textAnchor={i === 0 ? 'middle' : i === 1 ? 'start' : 'end'} style={{ fontSize: f(12.5) }}>All {t.toLowerCase()}</text></g>)}
  </svg>;
}

/** Under the map: the current mix, and the leaders with their share of the map. */
export function WeightLegend({ d }: { d: WeightMapData }) {
  const w = normW(S.cfg.w), here = d.at(w);
  return <div className="wleg">
    <p className="small"><span className="muted">Current mix</span> <b style={{ color: 'var(--ips)' }}>IPS {fmt(w.ips)}</b> · <b style={{ color: 'var(--tcs)' }}>TCS {fmt(w.tcs)}</b> · <b style={{ color: 'var(--ris)' }}>RIS {fmt(w.ris)}</b>{here ? <> <span className="muted">· leader there</span> <b>{P(here)?.p.name}</b></> : null}</p>
    <div className="wcards">{d.top.map(({ r, c, p }) => <Link key={r.id} to={`/player/${r.id}`} className="wcard" style={css({ '--c': c })}><Avatar r={r} size={38} /><span><b>{r.p.name}</b><small>{r.t.name}</small><span className="bar"><i style={{ width: `${p}%` }} /></span></span><span className="num">{fmt(p)}%</span></Link>)}
      {d.rest > .5 ? <div className="wcard" style={css({ '--c': 'var(--p0)' })}><span /><span><b>Others</b><span className="bar"><i style={{ width: `${d.rest}%` }} /></span></span><span className="num">{fmt(d.rest)}%</span></div> : null}</div>
    <p className="note">Paler ground means a narrow lead: there, a small change of weights hands first place to someone else. Diamonds are the preset models; click one, or anywhere in the triangle, to try that mix.</p></div>;
}

/** Point estimate with its resampling interval. */
export function RangeBar({ r, c = 'var(--ink)' }: { r: Row; c?: string }) {
  const [ref, W] = useWidth(320), iv = interval(r), X = (v: number) => 4 + (W - 8) * v / 100, mid = W / 2;
  return <svg className="ch" ref={ref} viewBox={`0 0 ${W} 34`} role="img" aria-label={`Score ${fmt(r.cpis, 1)}${iv ? `, 80% of resampled seasons from ${fmt(iv.lo)} to ${fmt(iv.hi)}` : ''}`}
    data-tip={iv ? `Score ${fmt(r.cpis, 1)}\n80% of resampled seasons: ${fmt(iv.lo)} to ${fmt(iv.hi)}` : `Score ${fmt(r.cpis, 1)}\nNo resampling range at this data tier`}>
    <line className="gl" x1="4" x2={W - 4} y1="12" y2="12" /><line x1={mid} x2={mid} y1="5" y2="19" className="gl" />
    {iv ? <line x1={X(iv.lo)} x2={X(iv.hi)} y1="12" y2="12" stroke={c} strokeWidth="6" strokeOpacity=".4" strokeLinecap="round" /> : null}
    {num(r.cpis) ? <circle cx={X(r.cpis)} cy="12" r="6" fill={c} stroke="var(--panel)" strokeWidth="2" /> : null}
    <text x="4" y="32">0</text><text x={mid} y="32" textAnchor="middle">50 average</text><text x={W - 4} y="32" textAnchor="end">100</text></svg>;
}
/** Pitch markings; `upright` draws the pitch from goal to goal top to bottom, for phones. */
export const PitchLines = ({ upright }: { upright?: boolean }) => upright ? <svg className="up" viewBox="0 0 70 120" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="66" height="116" />
  <path d="M2 60H68M16 2V18H54V2M16 118V102H54V118M27 2V7.5H43V2M27 118V112.5H43V118" /><circle cx="35" cy="60" r="9" /><path d="M27.5 18A9 9 0 0 0 42.5 18M27.5 102A9 9 0 0 1 42.5 102" /></svg>
  : <svg className="flat" viewBox="0 0 105 70" preserveAspectRatio="none" aria-hidden="true"><rect x="2" y="2" width="101" height="66" />
  <path d="M52.5 2V68M2 16H18V54H2M103 16H87V54H103M2 27H7.5V43H2M103 27H97.5V43H103" /><circle cx="52.5" cy="35" r="9" /><path d="M18 28.5A9 9 0 0 1 18 41.5M87 28.5A9 9 0 0 0 87 41.5" /></svg>;

/** A panel with a heading, shown with an explanation when the dataset lacks the records it needs. */
export const Panel = ({ title, sub, children, note, style, body = 'body' }: { title?: ReactNode; sub?: ReactNode; children?: ReactNode; note?: ReactNode; style?: CSSProperties; body?: string }) =>
  <div className="panel" style={style}>{title ? <h3>{title}</h3> : null}{sub ? <p>{sub}</p> : null}{children != null ? <div className={body}>{children}</div> : null}{note ? <p className="note">{note}</p> : null}</div>;
