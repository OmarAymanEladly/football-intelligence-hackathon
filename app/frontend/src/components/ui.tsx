import { useEffect, useId, useRef, useState, type CSSProperties, type InputHTMLAttributes, type KeyboardEvent as KeyEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { clamp, num, POS, POS_KEYS, type Maybe, type Pos, type Row, type Team } from '../engine/index.ts';
import { classify, clsDef, CLS } from '../model/classify.ts';
import type { Point } from '../model/explain.ts';
import { crestInk, initials, logoOf, onCol, photoOf } from '../model/media.ts';
import { useDialog, useStrip } from './screen.ts';
import { evidence, type Check } from '../model/players.ts';
import { DATA, type ClassId } from '../model/store.ts';

/** Inline styles that include CSS custom properties. */
export const css = (o: Record<string, string | number | undefined>) => o as CSSProperties;

export const Un = ({ children }: { children: ReactNode }) => <div className="un">{children}</div>;
export const Bar = ({ v, c, tip }: { v: Maybe<number>; c: string; tip?: string }) =>
  <div className="bar" style={css({ '--c': c })} data-tip={tip}>{num(v) && v > 0 ? <i style={{ width: `${clamp(v, 0, 100)}%` }} /> : null}</div>;
export const Legend = ({ items }: { items: [color: string, text: string][] }) =>
  <div className="leg">{items.map(([c, t]) => <span key={t}><i style={css({ '--c': c })} />{t}</span>)}</div>;

/* ---- pictures: the initials or drawn crest are used whenever an image is missing or fails to load ---- */
export function Crest({ t, size = 26 }: { t: Team; size?: number }) {
  const logo = logoOf(t), [failed, setFailed] = useState<string | null>(null);
  if (logo && failed !== logo) return <img className="crest" src={logo} width={size} height={size} alt="" loading="lazy" style={{ objectFit: 'contain' }} onError={() => setFailed(logo)} />;
  const [a = '#97A2C4', b = '#142044'] = t.colors, code = (t.code || t.id).slice(0, 3).toUpperCase(), long = code.length > 2;
  return <svg className="crest" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
    <path fill={a} stroke="var(--badge)" strokeWidth="1.5" d="M20 1.5 36.5 6v15.5c0 8.5-7 14-16.5 17.5C10.5 35.5 3.5 30 3.5 21.5V6Z" />
    <path d="M3.5 27.5h33c-2.3 5.3-8.5 8.8-16.5 11.5-8-2.7-14.2-6.2-16.5-11.5Z" fill={b} />
    <text x="20" y={long ? 22 : 23} textAnchor="middle" style={{ font: `700 ${long ? 14 : 17}px var(--disp)`, fill: crestInk(a, b) }}>{code}</text>
  </svg>;
}
export function Avatar({ r, size = 38, nobadge }: { r: Pick<Row, 'p' | 't' | 'id'>; size?: number; nobadge?: boolean }) {
  const photo = photoOf(r), c = r.t.colors[0] || '#33415F', [failed, setFailed] = useState<string | null>(null), [loaded, setLoaded] = useState<string | null>(null), show = photo && failed !== photo;
  return <span className="av" style={css({ '--s': `${size}px` })}>
    <span className="ph" style={{ background: c, color: onCol(c) }} aria-hidden="true">{show && loaded === photo ? null : initials(r.p.name)}
      {show ? <img src={photo} alt="" loading="lazy" onLoad={() => setLoaded(photo)} onError={() => setFailed(photo)} /> : null}</span>
    {nobadge ? null : <span className="bd"><Crest t={r.t} size={Math.max(15, Math.round(size * .36))} /></span>}
  </span>;
}
export const Who = ({ r, size = 40, pos }: { r: Row; size?: number; pos?: boolean }) =>
  <Link className="who" to={`/player/${r.id}`}><Avatar r={r} size={size} /><span style={{ minWidth: 0 }}><b>{r.p.name}</b><small>{r.t.name}{pos ? `, ${POS[r.pos].one}` : ''}</small></span></Link>;

/* ---- evidence and classification ---- */
export function Evi({ r }: { r: Row }) {
  const e = evidence(r);
  return <span className="evi" data-tip={e.checks.map(c => (c.ok ? '✓ ' : '✕ ') + c.t).join('\n')} tabIndex={0}>
    {[0, 1, 2, 3, 4].map(i => <i key={i} className={i < e.n ? 'f' : ''} />)}<span style={{ marginLeft: 5 }}>{e.level}</span></span>;
}
export const CheckList = ({ checks, asks }: { checks: Check[]; asks?: boolean }) => <>{checks.map(x =>
  <div key={x.t} className="row" style={{ padding: '4px 0', alignItems: 'flex-start', fontSize: 14 }}>
    <b className={x.ok ? 'up' : 'down'} style={{ width: 18, flex: 'none' }} aria-label={x.ok ? 'met' : 'not met'}>{x.ok ? '✓' : '✕'}</b>
    <span>{x.t}{x.need ? <span className="small dim"> ({asks ? 'asks for ' : ''}{x.need})</span> : null}</span></div>)}</>;
export function WhyClass({ r }: { r: Row }) {
  const k = classify(r);
  return <><p className="small">{r.p.name} is classed as <b>{k.n.toLowerCase()}</b>. Rule: {clsDef(k.id)}.</p><div style={{ marginTop: 8 }}><CheckList checks={k.checks} /></div></>;
}
export const Dot = ({ k }: { k: ClassId }) => <i className="dot" style={k === 'insufficient' ? { background: 'transparent', border: '2px dashed var(--ink3)' } : { background: CLS[k].c }} />;
export const EvList = ({ points }: { points: Point[] }) => <ul>{points.map(p => <li key={p.k} className="ev" style={css({ '--c': p.c })}><span>{p.t}</span></li>)}</ul>;
export const LimList = ({ items }: { items: string[] }) =>
  <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 9 }}>{items.map(t => <li key={t} className="ev l"><span>{t}</span></li>)}</ul>;

/* ---- controls ---- */
/** A panel over the page: a sheet from the bottom on phones, a centred box on larger screens. */
export function Modal({ title, close, children, foot }: { title: string; close: () => void; children: ReactNode; foot?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), id = useId();
  useDialog(box, close, '.mhd h2');
  return createPortal(<div className="modal"><div className="scrim" onClick={close} />
    <div className="sheet" ref={box} role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className="mhd"><h2 id={id} tabIndex={-1}>{title}</h2><button className="ic" aria-label="Close" onClick={close}>✕</button></div>
      <div className="mbody">{children}</div>{foot ? <div className="mft">{foot}</div> : null}</div></div>, document.body);
}

export function Seg<T extends string>({ items, value, onPick, label, style }: { items: [id: T, text: string, tip?: string][]; value: T; onPick: (id: T) => void; label?: string; style?: CSSProperties }) {
  const strip = useStrip<HTMLDivElement>();
  return <div className="seg strip" ref={strip} role="group" aria-label={label} style={style}>{items.map(([id, text, tip]) =>
    <button key={id} type="button" aria-pressed={id === value} data-tip={tip} onClick={() => onPick(id)}>{text}</button>)}</div>;
}
/** The same control when each choice is a page of its own. */
export function SegNav({ label, children }: { label: string; children: ReactNode }) {
  const strip = useStrip<HTMLElement>();
  return <nav className="seg strip" ref={strip} aria-label={label}>{children}</nav>;
}
const ROLES = POS_KEYS.map(k => [k, POS[k].name] as [Pos, string]);
export const PosSeg = ({ value, onPick }: { value: Pos; onPick: (p: Pos) => void }) => <Seg label="Position" items={ROLES} value={value} onPick={onPick} />;
export const PosSegAll = ({ value, onPick }: { value: Pos | ''; onPick: (p: Pos | '') => void }) => <Seg<Pos | ''> label="Position" items={[['', 'All roles'], ...ROLES]} value={value} onPick={onPick} />;
export const ClubSelect = ({ id, value, onPick }: { id: string; value: string; onPick: (v: string) => void }) =>
  <select id={id} value={value} onChange={e => onPick(e.target.value)}><option value="">All clubs</option>
    {[...DATA.teams].sort((a, b) => a.name.localeCompare(b.name)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>;

type RangeProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { value: number; min: number; max: number; color?: string; onValue: (v: number) => void };
/** A slider that moves at once and tells the model at most once per frame. */
export function Range({ value, color, onValue, style, ...rest }: RangeProps) {
  const [local, setLocal] = useState(value), frame = useRef(0);
  useEffect(() => setLocal(value), [value]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return <input type="range" {...rest} value={local} style={{ ...style, ...css({ '--f': `${100 * (local - rest.min) / (rest.max - rest.min)}%`, ...(color ? { '--c': color } : {}) }) }}
    onChange={e => { const v = +e.target.value; setLocal(v); cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => onValue(v)); }} />;
}
/** A labelled slider with its current value on the right. */
export const Slider = ({ id, label, out, ...rest }: RangeProps & { id: string; label: string; out: ReactNode }) =>
  <div className="sl"><div><label htmlFor={id}>{label}</label><b>{out}</b></div><Range id={id} {...rest} /></div>;

/** One measure: label, bar, value. Phones put the bar on its own line unless `tight`; `wide` leaves room for long labels. */
export const Mb = ({ label, children, r, sub, tip, style, tight, wide }: { label: ReactNode; children: ReactNode; r: ReactNode; sub?: ReactNode; tip?: string; style?: CSSProperties; tight?: boolean; wide?: boolean }) =>
  <div className={`mb ${tight ? 'tight' : ''} ${wide ? 'wide' : ''}`} data-tip={tip} style={style}><span>{label}</span>{children}<span className="r">{r}{sub != null && sub !== '' ? <small>{sub}</small> : null}</span></div>;

/** A player drop-down that shows each player's photo, rank and club crest, with a search box. */
export function PlayerPick({ label, value, options, disabled, onPick, placeholder = 'Choose a player' }: { label: string; value: Row | null; options: Row[]; disabled?: (r: Row) => boolean; onPick: (id: string) => void; placeholder?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [at, setAt] = useState(0), id = useId();
  const wrap = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null), search = useRef<HTMLInputElement>(null);
  const norm = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = options.filter(r => !q || norm(`${r.p.name} ${r.t.name}`).includes(norm(q))), ok = (r?: Row) => !!r && !disabled?.(r);
  const close = (refocus = true) => { setOpen(false); setQ(''); if (refocus) btn.current?.focus(); };
  const pick = (r?: Row) => { if (!ok(r)) return; onPick(r!.id); close(); };
  useEffect(() => {
    if (!open) return;
    setAt(Math.max(0, options.findIndex(r => r === value)));
    // a touch screen opens its keyboard when the search box takes focus, so there the list takes focus instead
    (matchMedia('(pointer: fine)').matches ? search.current : list.current)?.focus();
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) close(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' }); }, [at, open]);
  const key = (e: KeyEvent) => {
    const step = (d: number) => { let i = at; do i += d; while (i >= 0 && i < shown.length && !ok(shown[i])); if (i >= 0 && i < shown.length) setAt(i); };
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(shown[at]); } else if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') close(false);
  };
  return <div className="pp" ref={wrap}>
    <button ref={btn} type="button" className="pp-btn" aria-haspopup="listbox" aria-expanded={open} aria-label={value ? `${label}: ${value.p.name}` : label} onClick={() => open ? close() : setOpen(true)}>
      {value ? <><Avatar r={value} size={30} nobadge /><span className="pp-txt"><b>{value.p.name}</b><small>{value.t.name}</small></span><Crest t={value.t} size={22} /></> : <span className="pp-txt"><b className="muted">{placeholder}</b></span>}
      <svg className="pp-chev" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg></button>
    {open ? <div className="pp-pop" onKeyDown={key}>
      <input ref={search} type="search" className="pp-q" placeholder="Search player or club" aria-label="Search players" aria-controls={id} value={q} onChange={e => { setQ(e.target.value); setAt(0); }} />
      <ul ref={list} id={id} role="listbox" aria-label={label} tabIndex={-1} aria-activedescendant={shown[at] ? `${id}-${shown[at].id}` : undefined}>
        {shown.length ? shown.map((r, i) => <li key={r.id} id={`${id}-${r.id}`} data-i={i} role="option" aria-selected={r === value} aria-disabled={!ok(r) || undefined} className={i === at ? 'at' : undefined} onPointerEnter={() => ok(r) && setAt(i)} onClick={() => pick(r)}>
          <span className="pp-rk">{r.rank ?? '–'}</span><Avatar r={r} size={34} nobadge /><span className="pp-txt"><b>{r.p.name}</b><small>{r.t.name}{r === value ? ' · selected' : !ok(r) ? ' · already in the comparison' : ''}</small></span><Crest t={r.t} size={22} /></li>) : <li className="pp-none">No player matches “{q}”</li>}
      </ul></div> : null}
  </div>;
}
