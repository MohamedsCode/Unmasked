/**
 * Matchup prompts: what every pick in a tournament is judged on. One is used
 * for the whole tournament. Add one by appending to the list.
 */
import { cleanPrompt as clean, isCleanPrompt as isClean } from '../game/prompt';

export const prompts: readonly string[] = [
  'Best written',
  'Most iconic',
  'Most GOATed',
  'Biggest bum',
  'Most aura',
  'Best character design',
  'Most potential',
  'Strongest',
  'Biggest fraud',
];

/** The longest prompt a player can type. */
export const PROMPT_MAX = 32;

/** Typed text as a clean Matchup prompt (see src/game/prompt.ts). */
export const cleanPrompt = (raw: string) => clean(raw, PROMPT_MAX);

/** True if the text is already a clean, non-empty Matchup prompt. */
export const isCleanPrompt = (v: string) => isClean(v, PROMPT_MAX);
