/**
 * Matchup saves after every pick, so a refresh or coming back later picks up
 * exactly where it left off. Everything loaded is checked before it's used.
 */
import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';
import { isCleanPrompt, prompts } from './prompts';
import { SIZES, type Size, type Tournament } from './tournament';

const GAME = 'matchup:game:v2';
const PREFS = 'matchup:prefs:v1';

export const RANDOM = -1;
export const CUSTOM = -2;

const seriesId = z.string().refine((s) => categories.some((c) => c.id === s));
const size = z.number().refine((n): n is Size => (SIZES as readonly number[]).includes(n));
const tournament = z.object({
  size, series: z.array(seriesId).min(1), prompt: z.string().refine(isCleanPrompt),
  entrants: z.array(z.string().refine((k) => !!lookupCharacter(k))), picks: z.array(z.union([z.literal(0), z.literal(1)])),
  startedAt: z.number(),
}).refine((t) => t.entrants.length === t.size && new Set(t.entrants).size === t.size && t.picks.length < t.size);
/** prompt: RANDOM, CUSTOM (the player's own, in `custom`) or an index into prompts. */
const prefs = z.object({
  series: z.array(seriesId).min(1), size, prompt: z.int().min(CUSTOM).max(prompts.length - 1),
  custom: z.string().refine((v) => v === '' || isCleanPrompt(v)).default(''),
});

export interface Prefs { series: string[]; size: Size; prompt: number; custom: string }

export function loadGame(): Tournament | null {
  try {
    return tournament.parse(JSON.parse(localStorage.getItem(GAME) ?? 'null')) as Tournament;
  } catch {
    return null;
  }
}

export const saveGame = (t: Tournament | null) => (t ? localStorage.setItem(GAME, JSON.stringify(t)) : localStorage.removeItem(GAME));

export function loadPrefs(fallback: Prefs): Prefs {
  try {
    return prefs.parse(JSON.parse(localStorage.getItem(PREFS) ?? 'null')) as Prefs;
  } catch {
    return fallback;
  }
}

export const savePrefs = (p: Prefs) => localStorage.setItem(PREFS, JSON.stringify(p));
