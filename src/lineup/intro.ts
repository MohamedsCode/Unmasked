/**
 * The word reveal before each round, in milliseconds from its start. Every
 * screen plays it on the host's clock, from `started - INTRO_MS`, so players
 * see it together. Change a step here; intro.test.ts checks the steps still
 * fit inside INTRO_MS and in order.
 */
export const INTRO = {
  /** The previous screen (lobby or last reveal) fades out. */
  fadeOut: 600,
  /** "You will be ordering based on:" rises in. */
  lead: { at: 600, duration: 400 },
  /** The word rolls through other words, slowing down, and lands on the real one. */
  roll: { at: 900, duration: 3000, steps: 18, maxStep: 160, land: 420 },
  /** The word glides into the header's place and size. */
  glide: { at: 4400, duration: 600 },
  /** The bar, the track and the cards (or, for guessers, the Judge's head start) come in. */
  board: { at: 4700, step: 40 },
} as const;

/** Text shown above the rolling word. */
export const INTRO_LEAD = 'You will be ordering based on:';
