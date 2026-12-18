import { useSyncExternalStore } from 'react';

let text = '', on = false, timer: ReturnType<typeof setTimeout> | undefined, snap = { text, on };
const listeners = new Set<() => void>();
const push = () => { snap = { text, on }; listeners.forEach(f => f()); };
export function toast(t: string) {
  text = t; on = true; push(); clearTimeout(timer);
  timer = setTimeout(() => { on = false; push(); }, 2600);
}
export const useToast = () => useSyncExternalStore(f => { listeners.add(f); return () => { listeners.delete(f); }; }, () => snap);
