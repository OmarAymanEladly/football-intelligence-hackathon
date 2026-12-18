/* Which picture belongs to whom. The manifest lists every image that exists, so a missing one is never requested.
   Order of preference: a path in the data (player.photo, team.logo), then the same id, then the same name at the same club. */
import type { Row, Team } from '../engine/index.ts';
import manifest from './media.json';

const { clubs, players } = manifest as unknown as { clubs: Record<string, string>; players: Record<string, [name: string, club: string, file?: string]> };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(sc|fc)\b/g, '').replace(/\b(el|al)[\s-]+/g, 'el').replace(/[^a-z0-9]/g, '');

const clubByName = new Map(Object.entries(clubs).map(([id, n]) => [norm(n), id]));
const byName = new Map<string, string | null>();
for (const [id, [name, club]] of Object.entries(players)) { const k = norm(name) + '|' + club; byName.set(k, byName.has(k) ? null : id); } // two players share a name at two clubs

/* the folders and file names are those of app/player pictures and app/team logos */
const url = (...path: string[]) => `${import.meta.env.BASE_URL}media/${path.map(encodeURIComponent).join('/')}.webp`;
export const playerPhoto = (id: string) => { const [name, club, file] = players[id]; return url('players', clubs[club], file ?? name); };
const clubKey = (t: Team) => clubs[t.id] && norm(clubs[t.id]) === norm(t.name) ? t.id : clubByName.get(norm(t.name));

export const logoOf = (t: Team) => { const k = t.logo || clubKey(t); return t.logo || (k ? url('clubs', clubs[k]) : null); };
export const photoOf = (r: Pick<Row, 'p' | 't' | 'id'>) => {
  if (r.p.photo) return r.p.photo;
  const own = Object.hasOwn(players, r.id) && norm(players[r.id][0]) === norm(r.p.name) ? r.id : byName.get(norm(r.p.name) + '|' + clubKey(r.t));
  return own ? playerPhoto(own) : null;
};
export const photoCount = Object.keys(players).length;
export const clubCount = Object.keys(clubs).length;

const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16), f = (v: number) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  return .2126 * f(n >> 16) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255);
};
const isHex = (h: string) => /^#[0-9a-f]{6}$/i.test(h);
export const onCol = (h: string) => isHex(h) && lum(h) > .4 ? '#111A33' : '#FFFFFF';
/** Text colour for a drawn crest: the second club colour, unless it disappears on the first. */
export const crestInk = (a: string, b: string) => isHex(a) && isHex(b) && Math.abs(lum(a) - lum(b)) < .08 ? onCol(a) : b;
export const initials = (n: string) => {
  const w = n.split(/[\s-]+/).filter(x => !/^(el|al|abou|abdel|ben)$/i.test(x));
  return ((w[0]?.[0] || n[0] || '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
};
