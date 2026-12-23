/**
 * The characters a game of Sold auctions, drawn once when it starts and kept
 * by the host until each one comes up.
 *
 * Slots are split as evenly as possible across the chosen series (extra slots
 * go to random series). Within a series, the 25 most popular characters are
 * 50% more likely to come up (POPULAR_WEIGHT), without being guaranteed.
 * Players never see the weighting.
 */
import { getCategories } from '../categories/catalog.js';
import { popular } from '../categories/popular.js';
import { characterKey } from '../categories/catalog.js';
import type { Category } from '../categories/types.js';
import { allocate, type Rng } from '../game/board.js';

export const POPULAR_COUNT = 25;
export const POPULAR_WEIGHT = 1.5;
export const NORMAL_WEIGHT = 1;

/** Each character in a series with its chance weight. */
export function weights(cat: Category): { key: string; weight: number }[] {
  const top = new Set(popular(cat, POPULAR_COUNT));
  return cat.characters.map((c) => {
    const key = characterKey(cat, c);
    return { key, weight: top.has(key) ? POPULAR_WEIGHT : NORMAL_WEIGHT };
  });
}

/** Draw `n` different characters, each pick weighted. */
export function weightedDraw(items: { key: string; weight: number }[], n: number, rng: Rng): string[] {
  const left = [...items];
  const out: string[] = [];
  while (out.length < n && left.length) {
    let roll = rng() * left.reduce((sum, x) => sum + x.weight, 0);
    let i = 0;
    while (i < left.length - 1 && roll >= left[i].weight) roll -= left[i++].weight;
    out.push(left[i].key);
    left.splice(i, 1);
  }
  return out;
}

/**
 * The auction order: `total` characters from the chosen series, shuffled.
 * `skip` leaves out characters already used (e.g. when a new host rebuilds
 * the rest of a game).
 */
export function draw(series: readonly string[], total: number, rng: Rng = Math.random, skip: readonly string[] = []): string[] {
  const cats = shuffle(getCategories(series), rng);
  const pools = cats.map((c) => weights(c).filter((x) => !skip.includes(x.key)));
  const counts = allocate(pools.map((p) => p.length), total);
  return shuffle(cats.flatMap((_, i) => weightedDraw(pools[i], counts[i], rng)), rng);
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
