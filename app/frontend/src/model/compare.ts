import { P, S, update } from './store.ts';
import { toast } from './toast.ts';

/** Adds or removes a player. A comparison holds two or three ranked players in one role. */
export function toggleCompare(id: string) {
  const r = P(id);
  if (!r?.eligible) return toast('Only ranked players can be compared');
  if (S.cmp.includes(id)) return update(() => { S.cmp = S.cmp.filter(x => x !== id); });
  const same = S.cmp.filter(x => P(x)?.pos === r.pos);
  if (same.length >= 3) return toast('Three players at most. Remove one first');
  const restarted = same.length < S.cmp.length;
  update(() => { S.cmp = [...same, id]; });
  toast(restarted ? 'Comparison restarted: players must share a role' : S.cmp.length < 2 ? 'Added. Pick one or two more' : `${S.cmp.length} players ready to compare`);
}
export const inCompare = (id: string) => S.cmp.includes(id);
