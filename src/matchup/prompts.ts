/**
 * Matchup prompts: what every pick in a tournament is judged on. One is used
 * for the whole tournament. Add one by appending to the list.
 */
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

const DISALLOWED = /[^\p{L}\p{N} '’?!&,.-]/gu;
const HAS_TEXT = /[\p{L}\p{N}]/u;

/**
 * Turn typed or pasted text into a clean custom prompt (possibly empty):
 * letters and digits in any language, spaces and a little punctuation
 * (' ? ! & , . -), nothing else, at most PROMPT_MAX characters.
 */
export function cleanPrompt(raw: string): string {
  const text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .replace(DISALLOWED, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '');
  return [...text].slice(0, PROMPT_MAX).join('');
}

/** True if the text is already a clean, non-empty prompt. */
export const isCleanPrompt = (v: string) => HAS_TEXT.test(v) && cleanPrompt(v).trim() === v;
