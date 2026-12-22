/**
 * Sold's animation timings, in milliseconds from the start of each phase.
 * Every screen runs them on the host's clock, so players see them together.
 * timing.test.ts checks they fit inside the phase lengths in rules.ts.
 */
import { BID_STEP_MS, FINAL_MS, FLIP_MS, HIGHLIGHT_MS, INTRO_MS, REVEAL_LEAD_MS } from './rules';

/** The intro: the lobby fades, "Bid based on" and the prompt, then everyone's budget. */
export const INTRO = {
  /** The lobby fades out first (this is already part of the intro's time). */
  fadeOut: 600,
  /** "Bid based on". */
  lead: 650,
  /** The prompt rolls (random) or lands. */
  roll: { lead: 50, duration: 800, steps: 9, land: 300 },
  /** The coin and the budget counting up. */
  budget: 1_950,
  count: 900,
  /** By now the budget has landed; the first auction takes over at INTRO_MS. */
  out: INTRO_MS - 300,
} as const;

/** Each auction's start: the card comes in face down and flips. */
export const LOT = {
  /** The last auction's "Final auction" line shows this long first. */
  final: FINAL_MS,
  back: 120,
  flip: 300,
  flipMs: 320,
  /** The name and series under the card. */
  text: 560,
  /** The bid controls come on. */
  controls: FLIP_MS - 150,
} as const;

/** The bid reveal. */
export const REVEAL = {
  lead: REVEAL_LEAD_MS,
  step: BID_STEP_MS,
  /** Each bid card's flip. */
  flipMs: 220,
  /** The top bid lights up after the last flip. */
  highlight: HIGHLIGHT_MS,
  /** The card flies to its new owner, this long after "Sold". */
  fly: 450,
  flyAfter: 420,
} as const;

/** Players' balances count down (or up) this fast. */
export const COUNT = 450;

/** What an unsold character gets. One is picked at random. */
export const UNSOLD = [
  'Nobody wanted this one.',
  'Back to the streets.',
  'Zero demand.',
  'Couldn’t even get one Bingus Coin.',
  'The market has spoken.',
  'Unsold and unemployed.',
] as const;
