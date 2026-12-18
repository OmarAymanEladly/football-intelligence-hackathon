/* Everything around the page: navigation, search, tooltip and toast. */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';
import { clamp, POS, TIERS } from '../engine/index.ts';
import { Fan } from '../fan/progress.ts';
import { fmt } from '../model/format.ts';
import { matchesQuery } from '../model/players.ts';
import { BRAND, cur, DATA, FEATURES, isCustom, isDemo, normW, resamplingOutdated, resetModel, S, savePrefs, tier, update } from '../model/store.ts';
import { toast, useToast } from '../model/toast.ts';
import { useDialog, useStrip } from './screen.ts';
import { Avatar, Crest } from './ui.tsx';

const NAV: ([to: string, text: string] | null)[] = [['', 'Final Six'], ['rankings/DM', 'Rankings'], ['discover', 'Discovery'], ['compare', 'Compare'], ['clubs', 'Clubs'], null, ['lab', 'Model lab'], ['method', 'Method'], ...(FEATURES.fanZone ? [null, ['fan', 'Fan Zone'] as [string, string]] : [])];

/** Where the numbers come from and which settings are active. Sits in the footer of every page. */
function Status() {
  const w = normW(S.cfg.w);
  return <p className="status" role="note">
    <span>{isDemo() ? 'Demo data: real players and clubs, synthetic statistics.' : DATA.meta.label}</span>
    {S.origin === 'backup' ? <span><b>Backup data</b>: live data could not be loaded, so this is the copy that ships with the site.</span> : null}
    {isCustom() ? <span>Custom model, {fmt(w.ips)} / {fmt(w.tcs)} / {fmt(w.ris)}. <button className="link" onClick={() => { update(resetModel); toast('Default model restored'); }}>Restore default model</button></span> : null}
    {resamplingOutdated() ? <span>Resampling ranges still use the default rules.</span> : null}
    {tier() !== 'A' || DATA.maxTier !== 'A' ? <span>Data tier {tier()}: {TIERS[tier()].name.toLowerCase()}. {S.tier ? <button className="link" onClick={() => { update(() => { S.tier = null; }); toast('Full data restored'); }}>Restore full data</button> : null}</span> : null}
    <Link to="/method?at=data">Data status</Link></p>;
}

/** Players and clubs by name. `shortcut` lets the / key jump to it; only the header copy takes it. */
function Search({ id = 'q', shortcut }: { id?: string; shortcut?: boolean }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), go = useNavigate(), v = q.trim().toLowerCase();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (shortcut && e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) { e.preventDefault(); input.current?.focus(); }
      if (e.key === 'Escape') setOpen(false);
    };
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key); document.addEventListener('click', click);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('click', click); };
  }, []);
  const clubs = v ? DATA.teams.filter(t => t.name.toLowerCase().includes(v)).slice(0, 3) : [];
  const players = v ? Object.values(cur().byId).filter(r => matchesQuery(r, v)).sort((a, b) => (b.eligible ? b.cpis ?? 0 : 0) - (a.eligible ? a.cpis ?? 0 : 0)).slice(0, 6) : [];
  const first = clubs[0] ? `/clubs/${clubs[0].id}` : players[0] ? `/player/${players[0].id}` : null;
  const leave = () => { setQ(''); setOpen(false); input.current?.blur(); };
  return <div className="search" ref={box}><label className="sr" htmlFor={id}>Search players and clubs</label>
    <input type="search" id={id} ref={input} placeholder="Search" autoComplete="off" value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onKeyDown={e => { if (e.key === 'Enter' && first) { void go(first); leave(); } }} />
    {open && v ? <div className="drop" onClick={e => { if ((e.target as Element).closest('a')) leave(); }}>
      {clubs.map(t => <Link key={t.id} to={`/clubs/${t.id}`}><Crest t={t} size={26} /><span>{t.name}</span></Link>)}
      {players.map(r => <Link key={r.id} to={`/player/${r.id}`}><Avatar r={r} size={32} /><span>{r.p.name}<br /><small className="muted">{r.t.name}, {POS[r.pos].one}</small></span></Link>)}
      {first ? null : <p className="muted" style={{ padding: 8 }}>No player or club by that name.</p>}</div> : null}</div>;
}

const Logo = () => <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="9" fill="#0D2A1D" stroke="#2F5C45" /><path d="M20 1V39" stroke="#EAF6EE" strokeOpacity=".22" />
  <circle cx="20" cy="20" r="11.5" fill="none" stroke="#D4FF3A" strokeOpacity=".28" strokeWidth="1.2" /><circle cx="20" cy="20" r="7.2" fill="none" stroke="#D4FF3A" strokeOpacity=".6" strokeWidth="1.4" />
  <path d="M20 20L8.5 10.5M20 20L32 12M20 20L12 31.5M20 20L31 30" stroke="#EAF6EE" strokeOpacity=".75" strokeWidth="1.3" strokeLinecap="round" />
  <g fill="#EAF6EE"><circle cx="8.5" cy="10.5" r="2.5" /><circle cx="32" cy="12" r="2.5" /><circle cx="12" cy="31.5" r="2.5" /><circle cx="31" cy="30" r="2.5" /></g><circle cx="20" cy="20" r="4.4" fill="#D4FF3A" /></svg>;

const toggleAnalyst = () => { update(() => { S.analyst = !S.analyst; S.method = S.analyst ? 'tech' : 'simple'; savePrefs(); }); toast(S.analyst ? 'Analyst mode on: technical detail shown' : 'Analyst mode off'); };
const toggleTheme = () => update(() => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; savePrefs(); });

function useHere() {
  const at = useLocation().pathname.slice(1).split('/')[0];
  return (to: string) => to.split('/')[0] === at || (at === 'player' && to.startsWith('rank'));
}

export function Header() {
  const strip = useStrip<HTMLElement>(), isHere = useHere(), path = useLocation().pathname, [open, setOpen] = useState(false), opener = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  return <header className="top"><div className="wrap">
    <Link className="brand" to="/" aria-label={`${BRAND} home`}><Logo /><span className="bw"><b>{BRAND}</b><small>Team-relative impact</small></span></Link>
    <nav className="main strip" ref={strip} id="nav" aria-label="Main">{NAV.map((n, i) => n ? <Link key={n[0]} to={`/${n[0]}`} aria-current={isHere(n[0]) ? 'page' : undefined}>{n[1]}</Link> : <span key={i} className="gap" />)}</nav>
    <div className="tools"><Search shortcut />
      <button className="ic" id="an" aria-pressed={S.analyst} onClick={toggleAnalyst}>Analyst<span className="lbl"> mode</span></button>
      <button className="ic" id="th" aria-label="Switch colour theme" onClick={toggleTheme}>{S.theme === 'dark' ? 'Light' : 'Dark'}</button>
      {FEATURES.fanZone ? <Link className="ic" id="pts" to="/fan" style={{ textDecoration: 'none' }}>{Fan.points} pts</Link> : null}</div>
    <button className="ic menu" ref={opener} aria-label="Open menu" aria-expanded={open} aria-controls="drawer" onClick={() => setOpen(true)}><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 4.5H18M2 10H18M2 15.5H18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
  </div>{open ? createPortal(<Drawer close={() => { setOpen(false); opener.current?.focus(); }} isHere={isHere} />, document.body) : null}</header>;
}

/** The phone menu: search, every page, plus the settings that do not fit in a phone header. */
function Drawer({ close, isHere }: { close: () => void; isHere: (to: string) => boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useDialog(box, close, 'nav [aria-current]');
  return <div className="drawer" id="drawer"><div className="scrim" onClick={close} />
    <div className="sheet" ref={box} role="dialog" aria-modal="true" aria-label="Menu">
      <div className="row sb"><span className="brand"><Logo /><span className="bw"><b>{BRAND}</b><small>Team-relative impact</small></span></span><button className="ic" aria-label="Close menu" onClick={close}>✕</button></div>
      <Search id="mq" />
      <nav aria-label="Pages">{NAV.map((n, i) => n ? <Link key={n[0]} to={`/${n[0]}`} aria-current={isHere(n[0]) ? 'page' : undefined} onClick={close}>{n[1]}</Link> : <hr key={i} />)}</nav>
      <div className="set">
        <button className="ic" aria-pressed={S.analyst} onClick={toggleAnalyst}><span>Analyst mode</span><span>{S.analyst ? 'On' : 'Off'}</span></button>
        <button className="ic" onClick={toggleTheme}><span>Colour theme</span><span>{S.theme === 'dark' ? 'Dark' : 'Light'}</span></button>
        {FEATURES.fanZone ? <Link className="ic" to="/fan" onClick={close} style={{ textDecoration: 'none' }}><span>Fan Zone points</span><span>{Fan.points}</span></Link> : null}</div></div></div>;
}

export const Footer = () => <footer><div className="wrap"><Status /><span>{BRAND}: which players mattered most to their own teams. Prototype for the KoraStats × Koratech Football Intelligence Hackathon.</span><span>Estimates are associations, not proof of cause.</span></div></footer>;

/** One tooltip for the whole page: any element with data-tip gets it on hover or keyboard focus. */
export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null), path = useLocation();
  useEffect(() => { if (ref.current) ref.current.style.opacity = '0'; }, [path]);
  useEffect(() => {
    const tip = ref.current!, hide = () => { tip.style.opacity = '0'; };
    const find = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
    const show = (t: HTMLElement, x: number, y: number) => {
      tip.textContent = t.dataset.tip ?? ''; const b = tip.getBoundingClientRect();
      tip.style.left = clamp(x + 14, 8, innerWidth - b.width - 8) + 'px'; tip.style.top = (y + 18 + b.height > innerHeight ? y - b.height - 12 : y + 18) + 'px'; tip.style.opacity = '1';
    };
    const move = (e: PointerEvent) => { if (e.pointerType === 'touch') return; const t = find(e); if (t) show(t, e.clientX, e.clientY); else hide(); };
    const tap = (e: PointerEvent) => { if (e.pointerType !== 'touch') return; const t = find(e); if (t && !t.closest('a,button,[role=link]')) show(t, e.clientX, e.clientY); else hide(); };
    const focus = (e: FocusEvent) => { const t = find(e); if (t?.matches(':focus-visible')) { const b = t.getBoundingClientRect(); show(t, b.left + b.width / 2, b.bottom - 10); } };
    document.addEventListener('pointerup', tap); addEventListener('scroll', hide, { passive: true }); document.addEventListener('pointermove', move); document.addEventListener('focusin', focus); document.addEventListener('focusout', hide);
    return () => { document.removeEventListener('pointerup', tap); removeEventListener('scroll', hide); document.removeEventListener('pointermove', move); document.removeEventListener('focusin', focus); document.removeEventListener('focusout', hide); };
  }, []);
  return <div id="tip" role="tooltip" ref={ref} />;
}
export function Toast() { const t = useToast(); return <div id="toast" role="status" className={t.on ? 'on' : ''}>{t.text}</div>; }
