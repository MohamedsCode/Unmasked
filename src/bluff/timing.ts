/**
 * Bluff's animation timings, in milliseconds from the start of each phase.
 * Every screen runs them on the host's clock, so players see them together.
 * timing.test.ts checks they fit inside the phase lengths in rules.ts.
 */
import { COUNTDOWN_MS, INTRO_MS, ORDER_STEP_MS, REVEAL_MS, SHUFFLE_MS, TALLY_LEAD_MS, TALLY_PAUSE_MS, TALLY_STEP_MS } from './rules';

/** "One of you is bluffing." */
export const INTRO = {
  /** The previous screen fades out. */
  fadeOut: 400,
  /** The mark and the line come in. */
  mark: 450,
  line: 900,
  /** Everything fades before the reveal. */
  out: INTRO_MS - 450,
} as const;

/**
 * The private reveal. Both versions (the roulette and the impostor's card) use
 * the same steps and the same "Got it" moment, so a glance at someone's screen,
 * or how long they take, gives nothing away.
 */
export const REVEAL = {
  /** The title ("The character is…" / "You are"). */
  title: 150,
  /** The roulette rolls, or the face-down card builds tension. */
  roll: { at: 500, duration: 2_900 },
  /** The card lands (or flips). */
  land: 3_400,
  /** The name and the line under it. */
  text: 3_550,
  /** "Got it" appears. */
  button: REVEAL_MS - 150,
} as const;

/** The turn order: names come in shuffled, settle into place, then the countdown. */
export const ORDER = {
  shuffle: SHUFFLE_MS,
  step: ORDER_STEP_MS,
  countdown: COUNTDOWN_MS,
} as const;

/** The vote reveal. */
export const TALLY = {
  lead: TALLY_LEAD_MS,
  step: TALLY_STEP_MS,
  pause: TALLY_PAUSE_MS,
} as const;

/** The intro line and the roles' wording, in one place. */
export const WORDS = {
  intro: 'One of you is bluffing.',
  role: 'the impostor',
  Role: 'The impostor',
} as const;
