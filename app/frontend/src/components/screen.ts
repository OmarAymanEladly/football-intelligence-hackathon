/* Fits charts and scrolling rows to the space they have. */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Width of a chart in pixels, never above `max`. Drawing at this width keeps chart text readable on narrow screens. */
export function useWidth(max: number) {
  const [w, setW] = useState(max);
  const ref = useCallback((el: SVGSVGElement | null) => {
    if (!el) return;
    const measure = () => { const v = Math.round(el.getBoundingClientRect().width); if (v) setW(Math.min(max, Math.max(240, v))); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [max]);
  return [ref, w] as const;
}

/** Keyboard and scrolling rules for a modal panel: focus starts inside it and stays there, Escape closes it, the page behind does not scroll. */
export function useDialog(box: { current: HTMLElement | null }, close: () => void, start = '') {
  const done = useRef(close);
  done.current = close;
  useEffect(() => {
    const el = box.current!, items = () => [...el.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,select,textarea,[tabindex="0"]')];
    ((start && el.querySelector<HTMLElement>(start)) || items()[0])?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); done.current(); return; }
      if (e.key !== 'Tab') return;
      const all = items(), first = all[0], last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = scroll; };
  }, []);
}

/** A row that scrolls sideways when it does not fit: shows the selected item and fades the side that holds more. */
export function useStrip<T extends HTMLElement>() {
  const ref = useRef<T>(null), shown = useRef<Element | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const edges = () => {
      el.toggleAttribute('data-l', el.scrollLeft > 2);
      el.toggleAttribute('data-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    };
    const resized = () => { shown.current = null; reveal(el, shown); edges(); };
    el.addEventListener('scroll', edges, { passive: true });
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resized);
    o?.observe(el);
    edges();
    return () => { el.removeEventListener('scroll', edges); o?.disconnect(); };
  }, []);
  useEffect(() => { if (ref.current) reveal(ref.current, shown); });
  return ref;
}
function reveal(el: HTMLElement, shown: { current: Element | null }) {
  const on = el.querySelector('[aria-current],[aria-pressed=true]');
  if (!on || on === shown.current) return;
  shown.current = on;
  if (el.scrollWidth <= el.clientWidth) return;
  const a = el.getBoundingClientRect(), b = on.getBoundingClientRect();
  el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
}
