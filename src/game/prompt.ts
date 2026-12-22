/**
 * Prompts players type themselves (Matchup's own prompt, Sold's custom
 * prompt). Plain text only: letters and digits in any language, spaces and a
 * little punctuation (' ? ! & , . -), nothing else, so a prompt can never
 * carry markup or script. Each game passes its own length limit.
 */
const DISALLOWED = /[^\p{L}\p{N} '’?!&,.-]/gu;
const HAS_TEXT = /[\p{L}\p{N}]/u;

/** Turn typed or pasted text into a clean prompt (possibly empty), at most `max` characters. */
export function cleanPrompt(raw: string, max: number): string {
  const text = raw
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .replace(DISALLOWED, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[^\p{L}\p{N}]+/u, '');
  return [...text].slice(0, max).join('');
}

/** True if the text is already a clean, non-empty prompt of at most `max` characters. */
export const isCleanPrompt = (v: string, max: number) => HAS_TEXT.test(v) && cleanPrompt(v, max).trim() === v;
