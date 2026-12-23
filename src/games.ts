import type { Game } from './ui/kit';

/**
 * Which games players can open. Change it here only.
 * - `false`: open.
 * - `true`: locked. Its card on the hub shows a lock instead of Play, and any
 *   link to it (including invite links) goes back to the hub without loading it.
 * - A date and time with its time zone, e.g. '2026-12-24T17:00:00+04:00':
 *   locked until then, open from then on (no deploy needed at that moment).
 */
// Trace, Lineup, Bluff, Matchup and Sold open on Thursday 24 December 2026 at 5 PM Abu Dhabi time (UTC+4).
export const LOCKED: Record<Game, boolean | string> = {
  unmasked: false,
  trace: '2026-12-24T17:00:00+04:00',
  lineup: '2026-12-24T17:00:00+04:00',
  bluff: '2026-12-24T17:00:00+04:00',
  matchup: '2026-12-24T17:00:00+04:00',
  sold: '2026-12-24T17:00:00+04:00',
};

/** When a game unlocks (ms), or null if it's simply open or locked. */
export function unlocksAt(id: string): number | null {
  const v = (LOCKED as Record<string, boolean | string>)[id];
  return typeof v === 'string' ? Date.parse(v) : null;
}

/** True for a game id that exists and is locked right now. */
export function isLocked(id: string | null, now = Date.now()): boolean {
  if (!id || !(id in LOCKED)) return false;
  const v = (LOCKED as Record<string, boolean | string>)[id];
  return typeof v === 'string' ? now < Date.parse(v) : v === true;
}
