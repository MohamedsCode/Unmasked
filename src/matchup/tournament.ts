/**
 * A Matchup tournament: single elimination, two characters at a time.
 *
 * The whole bracket follows from two things: the entrants in seeded order and
 * the picks made so far (0 = left, 1 = right, one per match in play order).
 * Undo is removing the last pick, and saving is storing those two lists, so a
 * refresh or an undo across rounds always rebuilds the exact same bracket.
 */
import { getCategories } from '../categories/catalog.js';
import { characterKey } from '../categories/catalog.js';
import { popular } from '../categories/popular.js';
import type { Category } from '../categories/types.js';
import { allocate, type Rng } from '../game/board.js';
import { weightedDraw } from '../sold/pool.js';

export const SIZES = [8, 16, 32, 64] as const;
export type Size = (typeof SIZES)[number];
export const DEFAULT_SIZE: Size = 32;

export interface Tournament {
  size: Size;
  series: string[];
  /** What every pick is judged on: one of prompts, or the player's own. */
  prompt: string;
  /** Characters in bracket order: entrants 0 and 1 meet first, then 2 and 3… */
  entrants: string[];
  /** One pick per finished match, in order: 0 = left won, 1 = right won. */
  picks: number[];
  startedAt: number;
}

export interface Match {
  left: string;
  right: string;
  /** '' until it's played. */
  winner: string;
}

/** Characters the chosen series hold. */
export const poolSize = (series: readonly string[]) => getCategories(series).reduce((n, c) => n + c.characters.length, 0);
/** Sizes the chosen series can fill without repeating anyone. */
export const playable = (series: readonly string[]) => SIZES.filter((n) => n <= poolSize(series));
export const roundsOf = (size: number) => Math.log2(size);
export const matchesOf = (size: number) => size - 1;

/** How many of each series' most popular characters get a better chance to be drawn, and how much better. */
export const POPULAR_COUNT = 20;
export const POPULAR_WEIGHT = 1.3;

/** Each character in a series with its chance weight: the top 20 are 30% likelier. */
export function weights(cat: Category): { key: string; weight: number }[] {
  const top = new Set(popular(cat, POPULAR_COUNT));
  return cat.characters.map((c) => {
    const key = characterKey(cat, c);
    return { key, weight: top.has(key) ? POPULAR_WEIGHT : 1 };
  });
}

/** A new tournament: characters spread evenly over the series (favouring the popular ones), then shuffled into a bracket. */
export function create(series: string[], size: Size, prompt: string, now: number, rng: Rng = Math.random): Tournament {
  if (size > poolSize(series)) throw new Error('Not enough characters for that size.');
  const cats = getCategories(series);
  const counts = allocate(cats.map((c) => c.characters.length), size);
  const entrants = shuffle(cats.flatMap((c, i) => weightedDraw(weights(c), counts[i], rng)), rng);
  return { size, series: [...series], prompt, entrants, picks: [], startedAt: now };
}

/** Every round's matches as far as they're known. */
export function rounds(t: Tournament): Match[][] {
  const out: Match[][] = [];
  let field = t.entrants;
  let pick = 0;
  while (field.length > 1) {
    const round: Match[] = [];
    const next: string[] = [];
    for (let i = 0; i < field.length; i += 2) {
      const left = field[i] ?? '';
      const right = field[i + 1] ?? '';
      const p = left && right ? t.picks[pick] : undefined;
      if (left && right) pick++;
      const winner = p === undefined ? '' : p === 0 ? left : right;
      round.push({ left, right, winner });
      next.push(winner);
    }
    out.push(round);
    field = next;
  }
  return out;
}

export interface Position {
  /** 0-based round, match within the round, and how many matches the round has. */
  round: number;
  match: number;
  matches: number;
  left: string;
  right: string;
}

/** The match to play next, or null once there's a champion. */
export function current(t: Tournament): Position | null {
  if (t.picks.length >= matchesOf(t.size)) return null;
  let n = t.picks.length;
  const all = rounds(t);
  for (let r = 0; r < all.length; r++) {
    if (n < all[r].length) return { round: r, match: n, matches: all[r].length, left: all[r][n].left, right: all[r][n].right };
    n -= all[r].length;
  }
  return null;
}

export const champion = (t: Tournament) => rounds(t).at(-1)?.[0]?.winner ?? '';

export function pick(t: Tournament, side: 0 | 1): Tournament {
  if (!current(t)) return t;
  return { ...t, picks: [...t.picks, side] };
}

export const undo = (t: Tournament): Tournament => ({ ...t, picks: t.picks.slice(0, -1) });

/** Same entrants and bracket, picks cleared (e.g. for a new prompt). */
export const restart = (t: Tournament, prompt: string = t.prompt): Tournament => ({ ...t, prompt, picks: [] });

/** A round's name from how many matches it has. */
export function roundName(matches: number): string {
  if (matches === 1) return 'Final';
  if (matches === 2) return 'Semifinals';
  if (matches === 4) return 'Quarterfinals';
  return `Round of ${matches * 2}`;
}

/** The champion's road: who they beat in each round. */
export function road(t: Tournament): { round: number; beat: string }[] {
  const champ = champion(t);
  if (!champ) return [];
  return rounds(t).map((round, r) => {
    const m = round.find((x) => x.left === champ || x.right === champ)!;
    return { round: r, beat: m.left === champ ? m.right : m.left };
  });
}

/** The final four in finishing order: champion, runner-up, then the two semifinal losers. */
export function standings(t: Tournament): string[] {
  const all = rounds(t);
  if (!champion(t)) return [];
  const final = all.at(-1)![0];
  const runner = final.winner === final.left ? final.right : final.left;
  const semis = all.length > 1 ? all.at(-2)!.map((m) => (m.winner === m.left ? m.right : m.left)) : [];
  return [final.winner, runner, ...semis];
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
