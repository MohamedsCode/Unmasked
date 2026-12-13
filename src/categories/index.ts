import type { Category } from './types';
import { chainsawMan } from './chainsaw-man';
import { deadlock } from './deadlock';
import { jjk } from './jjk';
import { naruto } from './naruto';
import { overwatch } from './overwatch';

/**
 * Every playable category. To add one, create a file like jjk.ts and list it here.
 * The first entry is the default for new lobbies.
 */
export const categories: Category[] = [jjk, chainsawMan, naruto, overwatch, deadlock];

export function getCategory(id: string): Category {
  return categories.find((c) => c.id === id) ?? categories[0];
}

export type { Category, Character } from './types';
