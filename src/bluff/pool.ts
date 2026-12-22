/**
 * The characters Bluff deals from: the 30 most popular in each series. Most
 * series' lists are already in popularity order, so their first 30 are used.
 * Overwatch and Deadlock list every hero alphabetically, so they have a
 * hand-picked top 30 (the most recognisable heroes). The other games keep
 * their full lists.
 */
import { categories, characterKey } from '../categories/catalog.js';
import type { Category } from '../categories/types.js';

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

/** A series' Bluff characters, as character keys. */
export function poolOf(cat: Category): string[] {
  const ids = PICKED[cat.id] ?? cat.characters.slice(0, POOL_SIZE).map((c) => c.id);
  return ids.map((id) => characterKey(cat, cat.characters.find((c) => c.id === id)!));
}

/** Every Bluff character in the chosen series. */
export const poolFor = (series: readonly string[]) =>
  categories.filter((c) => series.includes(c.id)).flatMap(poolOf);
