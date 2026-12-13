import type { Category } from './types';
import { jjk } from './jjk';

/**
 * Every playable category. To add one, create a file like jjk.ts and list it here.
 * The first entry is the default for new lobbies.
 */
export const categories: Category[] = [jjk];

export function getCategory(id: string): Category {
  return categories.find((c) => c.id === id) ?? categories[0];
}

export type { Category, Character } from './types';
