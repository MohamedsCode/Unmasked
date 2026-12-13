import type { Category } from '../categories';
import { characterKey } from '../categories';

export type Rng = () => number;

/**
 * Split `total` slots as evenly as possible across categories of the given
 * sizes. A category smaller than its share gives the slack to the others; a
 * remainder of one slot each goes to the earliest categories that have room.
 */
export function allocate(sizes: number[], total: number): number[] {
  const counts = sizes.map(() => 0);
  let remaining = Math.min(total, sizes.reduce((a, b) => a + b, 0));
  let open = sizes.map((_, i) => i);

  while (remaining > 0 && open.length) {
    const share = Math.floor(remaining / open.length);
    if (share === 0) {
      // Fewer slots than open categories: one each to the first few.
      for (const i of open.slice(0, remaining)) counts[i]++;
      break;
    }
    for (const i of open) {
      const take = Math.min(share, sizes[i] - counts[i]);
      counts[i] += take;
      remaining -= take;
    }
    open = open.filter((i) => counts[i] < sizes[i]);
  }
  return counts;
}

/**
 * Build a board: a random selection of characters from the chosen categories,
 * `limit` in total (null = everyone). Characters are returned as keys, grouped
 * by category and kept in each category's own order so the grid is easy to scan.
 */
export function buildBoard(cats: Category[], limit: number | null, rng: Rng = Math.random): string[] {
  const sizes = cats.map((c) => c.characters.length);
  const total = sizes.reduce((a, b) => a + b, 0);
  const counts = allocate(sizes, limit ?? total);
  return cats.flatMap((cat, i) => {
    const chosen = new Set(shuffle(cat.characters, rng).slice(0, counts[i]));
    return cat.characters.filter((c) => chosen.has(c)).map((c) => characterKey(cat, c));
  });
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
