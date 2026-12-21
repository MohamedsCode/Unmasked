import { z } from 'zod';

/**
 * Player names, shared by every game. A name is plain text only: letters and
 * digits in any language, with single spaces, hyphens or underscores between
 * them. No quotes, brackets, slashes, symbols, emoji, combining marks, control
 * or invisible characters, so a name can never carry markup, script, SQL or a
 * shell command. At most NAME_MAX characters.
 */
export const NAME_MAX = 16;

const DISALLOWED = /[^\p{L}\p{N} _-]/gu;
const HAS_TEXT = /[\p{L}\p{N}]/u;

/** Turn typed or pasted text into a clean name (possibly empty). */
export function cleanName(raw: string): string {
  const text = raw
    .normalize('NFKC')          // full-width and styled letters become plain ones
    .replace(/\s+/gu, ' ')      // any whitespace becomes one plain space
    .replace(DISALLOWED, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[ _-]+/, '');    // a name starts with a letter or digit
  return [...text].slice(0, NAME_MAX).join('').trimEnd();
}

/**
 * Clean text while it is being typed: like cleanName, but a single trailing
 * space survives so the next word can follow it.
 */
export function cleanTyping(raw: string): string {
  const spaced = /\s$/u.test(raw);
  const name = cleanName(raw);
  return spaced && name && [...name].length < NAME_MAX ? name + ' ' : name;
}

/** True if the text holds characters a name can't have (they are dropped). */
export const hasDisallowed = (raw: string) => /[^\p{L}\p{N}\s_-]/u.test(raw.normalize('NFKC'));

/** True if the text is already a clean name. */
export const isCleanName = (v: string) => v.length > 0 && HAS_TEXT.test(v) && cleanName(v) === v;

/** Network, storage and form check: only an already clean name passes. */
export const playerName = z.string().max(NAME_MAX * 4).refine(isCleanName, 'Invalid name');
