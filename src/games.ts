import type { Game } from './ui/kit';

/**
 * Which games players can open. Set a game to `true` to lock it: its card on
 * the hub shows a lock instead of Play, and any link to it (including invite
 * links) goes back to the hub without loading the game. Change it here only.
 */
export const LOCKED: Record<Game, boolean> = {
  unmasked: false,
  trace: false,
  lineup: false,
  bluff: false,
  matchup: false,
  sold: false,
};

/** True for a game id that exists and is locked. */
export const isLocked = (id: string | null): boolean => !!id && (LOCKED as Record<string, boolean>)[id] === true;
