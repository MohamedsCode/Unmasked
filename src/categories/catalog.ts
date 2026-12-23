import type { Category, Character } from './types.js';
import { aot } from './aot.js';
import { baki } from './baki.js';
import { kenganAshura } from './kengan-ashura.js';
import { bleach } from './bleach.js';
import { chainsawMan } from './chainsaw-man.js';
import { deadlock } from './deadlock.js';
import { demonSlayer } from './demon-slayer.js';
import { frieren } from './frieren.js';
import { hxh } from './hxh.js';
import { jjk } from './jjk.js';
import { marvel } from './marvel.js';
import { naruto } from './naruto.js';
import { onePiece } from './one-piece.js';
import { overwatch } from './overwatch.js';

/** Lobby display order. Register each category in one group. */
export const categoryGroups = {
  Anime: [jjk, chainsawMan, bleach, frieren, hxh, aot],
  Games: [overwatch, deadlock],
  Slop: [marvel, onePiece, demonSlayer, naruto, baki, kenganAshura],
};

/** Preserve the board's allocation order and the first category as the lobby default. */
export const categories: Category[] = [
  jjk, chainsawMan, naruto, bleach, demonSlayer, onePiece, frieren, hxh, marvel, overwatch, deadlock, aot, baki, kenganAshura,
];

/** Known categories among `ids`, in the canonical order above. */
export function getCategories(ids: readonly string[]): Category[] {
  return categories.filter((c) => ids.includes(c.id));
}

/** A character's id across all categories, e.g. "jjk:gojo". Sent over the wire. */
export const characterKey = (cat: Category, ch: Character) => `${cat.id}:${ch.id}`;
