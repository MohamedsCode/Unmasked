/**
 * Matchup's animation timings (ms). One place to tune them; timing.test.ts
 * checks they stay inside the targets: a pick never takes more than PICK.total,
 * the prompt roll lands within 1.7s, and round intros build up to the final.
 */
export const PICK = {
  /** The chosen card presses in and lights up while the other slides away. */
  out: 220,
  /** The next pair comes in from the sides. */
  in: 230,
  /** From the click to the next pair being playable. */
  total: 450,
} as const;

/** The prompt roll before the first match. */
export const ROLL = { lead: 150, duration: 1_200, steps: 12, land: 320 } as const;

/** The prompt gliding into place above the cards when you start. */
export const GLIDE = 550;

/** Round intros, by how many matches the round has. Each is skippable. */
export const ROUND_INTRO: Record<number, number> = { 32: 800, 16: 800, 8: 900, 4: 1_100, 2: 1_300, 1: 1_800 };

/** The champion reveal. */
export const CHAMPION = 2_000;

/** Picks after which the keyboard hint fades out. */
export const HINT_PICKS = 3;
