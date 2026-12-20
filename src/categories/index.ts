import type { Category, Character } from './types';
import { bleach } from './bleach';
import { chainsawMan } from './chainsaw-man';
import { deadlock } from './deadlock';
import { demonSlayer } from './demon-slayer';
import { frieren } from './frieren';
import { hxh } from './hxh';
import { jjk } from './jjk';
import { marvel } from './marvel';
import { naruto } from './naruto';
import { onePiece } from './one-piece';
import { overwatch } from './overwatch';

/**
 * Every playable category. To add one, create a file like jjk.ts and list it here.
 * The first entry is the default for new lobbies.
 */
export const categories: Category[] = [jjk, chainsawMan, naruto, bleach, demonSlayer, onePiece, frieren, hxh, marvel, overwatch, deadlock];

/** Known categories among `ids`, in the canonical order above. */
export function getCategories(ids: readonly string[]): Category[] {
  return categories.filter((c) => ids.includes(c.id));
}

/** A character's id across all categories, e.g. "jjk:gojo". Sent over the wire. */
export const characterKey = (cat: Category, ch: Character) => `${cat.id}:${ch.id}`;

export interface BoardCharacter extends Character {
  key: string;
  category: Category;
}

const byKey = new Map<string, BoardCharacter>(
  categories.flatMap((cat) =>
    cat.characters.map((ch): [string, BoardCharacter] => [characterKey(cat, ch), { ...ch, key: characterKey(cat, ch), category: cat }]),
  ),
);

export const lookupCharacter = (key: string | null | undefined) => (key ? byKey.get(key) : undefined);

export type { Category, Character } from './types';
