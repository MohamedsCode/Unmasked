/**
 * The characters Bluff deals from: the 30 most popular in each series (see
 * src/categories/popular.ts). The other games keep their full lists.
 */
import { categories } from '../categories/catalog.js';
import { popular } from '../categories/popular.js';
import type { Category } from '../categories/types.js';

export { POOL_SIZE } from '../categories/popular.js';

/** A series' Bluff characters, as character keys. */
export const poolOf = (cat: Category): string[] => popular(cat);

/** Every Bluff character in the chosen series. */
export const poolFor = (series: readonly string[]) =>
  categories.filter((c) => series.includes(c.id)).flatMap(poolOf);
