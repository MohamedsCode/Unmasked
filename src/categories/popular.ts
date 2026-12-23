/**
 * The 30 most popular characters in each series. Most series' lists are
 * already in popularity order, so their first 30 are used. Overwatch and
 * Deadlock list every hero alphabetically, so they have a hand-picked top 30
 * (the most recognisable heroes). Bluff deals only these; Sold gives the top 25
 * a 50% better chance to come up, and Matchup gives the top 20 a 30% better
 * chance.
 */
import { characterKey } from './catalog.js';
import type { Category } from './types.js';

export const POOL_SIZE = 30;

/** Series whose lists aren't in popularity order: their top 30 by hand. */
const PICKED: Record<string, string[]> = {
  overwatch: [
    'tracer', 'mercy', 'genji', 'dva', 'reinhardt', 'widowmaker', 'soldier76', 'reaper', 'ana', 'kiriko',
    'lucio', 'hanzo', 'mei', 'winston', 'junkrat', 'roadhog', 'moira', 'cassidy', 'pharah', 'sombra',
    'zarya', 'zenyatta', 'doomfist', 'ashe', 'symmetra', 'torbjorn', 'bastion', 'brigitte', 'baptiste', 'sigma',
  ],
  deadlock: [
    'haze', 'ladygeist', 'abrams', 'seven', 'infernus', 'wraith', 'lash', 'mokrill', 'pocket', 'paradox',
    'kelvin', 'dynamo', 'ivy', 'bebop', 'mcginnis', 'vindicta', 'greytalon', 'yamato', 'warden', 'viscous',
    'shiv', 'mirage', 'calico', 'holliday', 'sinclair', 'vyper', 'doorman', 'billy', 'drifter', 'victor',
  ],
};

/** A series' most popular characters (30 unless asked for fewer), as character keys, most popular first. */
export function popular(cat: Category, count = POOL_SIZE): string[] {
  const ids = (PICKED[cat.id] ?? cat.characters.slice(0, POOL_SIZE).map((c) => c.id)).slice(0, count);
  return ids.map((id) => characterKey(cat, cat.characters.find((c) => c.id === id)!));
}

