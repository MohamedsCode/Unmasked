/**
 * What players bid based on. The host picks one, lets the game pick one at
 * random, or types their own. Groups are only for the lobby's dropdown.
 * Prompts are sent between players, so don't rename one in a release.
 */
import { cleanPrompt as clean, isCleanPrompt as isClean } from '../game/prompt';

export const PROMPT_GROUPS: readonly { name: string; prompts: readonly string[] }[] = [
  { name: 'Power and ability', prompts: ['Strength', 'Intelligence', 'Speed', 'Battle IQ', 'Abilities', 'Potential', 'Durability', 'Team fight'] },
  { name: 'Appearance and presence', prompts: ['Aura', 'Drip', 'Character design', 'Attractiveness', 'Most intimidating', 'Best transformations', 'Most iconic', 'Coolest characters'] },
  { name: 'Writing and personality', prompts: ['Best written', 'Best backstories', 'Character development', 'Most likeable', 'Funniest', 'Most loyal', 'Best personalities', 'GOAT'] },
  { name: 'Fraudulent activities', prompts: ['Biggest frauds', 'Biggest bums', 'Most overrated', 'Most glazed', 'Biggest egos', 'Most annoying', 'Most wasted potential', 'Biggest menaces'] },
  {
    name: 'Scenarios',
    prompts: [
      'Survive a zombie apocalypse', 'Pull off a bank robbery', 'Win a football tournament', 'Escape a maximum-security prison',
      'Protect the president', 'Build a criminal organization', 'Survive on a deserted island', 'Start a successful business',
      'Win a roast battle', 'Take over the world', 'Build the worst possible family', 'Win a school fight without powers',
    ],
  },
];

export const PROMPTS: readonly string[] = PROMPT_GROUPS.flatMap((g) => g.prompts);

export const DEFAULT_PROMPT = 'Aura';

/** The longest custom prompt. */
export const CUSTOM_MAX = 100;

/** Typed text as a clean custom prompt (see src/game/prompt.ts). */
export const cleanCustom = (raw: string) => clean(raw, CUSTOM_MAX);

/** True if the text is already a clean, non-empty custom prompt. */
export const isCustom = (v: string) => isClean(v, CUSTOM_MAX);
