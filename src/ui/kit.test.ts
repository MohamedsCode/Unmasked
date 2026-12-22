/**
 * Enforces docs/UI.md: shared parts are built only by kit.ts, game stylesheets
 * don't restyle them, and accent colors are written only as tokens.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('./', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, dir), 'utf8');
const files = (ext: string) => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => [f, read(f)]));
const scripts = files('.ts');
const sheets = files('.css');
const base = read('../styles.css');

/** Classes only kit.ts may write into markup. */
const KIT_CLASSES = [
  'lobby', 'lobby-header', 'lobby-info', 'lobby-setup', 'lobby-heading', 'lobby-invite', 'lobby-code',
  'lobby-seats', 'lobby-players', 'lobby-empty', 'lobby-controls', 'lobby-leave', 'bar', 'bar-mark',
  'bar-leave', 'category-picker', 'category-group', 'toggle', 'toggle-poster', 'check', 'range',
  'limit-head', 'limit-value', 'select-field', 'segmented', 'segment', 'seat-avatar', 'seat-info', 'seat-status',
];

/** Shared parts a game stylesheet may not restyle. */
const SHARED = /\.(lobby[\w-]*|bar(-mark|-leave|-code|-round|-players)?|panel|toggle[\w-]*|range|limit-[\w-]+|seat-[\w-]+|check|category-[\w-]+|select-field|btn-primary|wordmark)(?![\w-])/;

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Every accent hex defined anywhere, with the rule that defines it. */
function accents(): string[] {
  const all = [base, ...Object.values(sheets)].map(strip).join('\n');
  return [...all.matchAll(/--accent(?:-hi|-lo)?:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1].toLowerCase());
}

describe('UI rules (docs/UI.md)', () => {
  it('builds shared parts only in kit.ts', () => {
    for (const [file, source] of Object.entries(scripts)) {
      if (file === 'kit.ts' || file.endsWith('.test.ts')) continue;
      for (const [, list] of source.matchAll(/class="([^"$]*)/g)) {
        const used = list.split(/\s+/).filter((c) => KIT_CLASSES.includes(c));
        expect(used, `${file} hand-writes ${used.join(', ')}; use src/ui/kit.ts`).toEqual([]);
      }
    }
  });

  it('keeps game stylesheets off shared parts', () => {
    expect(Object.keys(sheets)).toContain('trace.css');
    for (const [file, css] of Object.entries(sheets)) {
      const selectors = strip(css).replace(/\{[^{}]*\}/g, '\n').split('\n').filter((l) => l.trim() && !l.trim().startsWith('@'));
      const bad = selectors.filter((s) => SHARED.test(s));
      expect(bad, `${file} restyles shared parts; change src/styles.css instead`).toEqual([]);
    }
  });

  it('writes accent colors only as tokens', () => {
    const hexes = accents();
    expect(hexes).toContain('#82ddbe');
    for (const [file, css] of [['styles.css', base] as const, ...Object.entries(sheets)]) {
      const body = strip(css).replace(/--(accent|accent-hi|accent-lo|ink):[^;]*;/g, '').toLowerCase();
      for (const hex of hexes) {
        const [r, g, b] = rgb(hex);
        expect(body.includes(hex), `${file} hardcodes ${hex}; use var(--accent)`).toBe(false);
        expect(new RegExp(`rgba?\\(\\s*${r},\\s*${g},\\s*${b}\\b`).test(body), `${file} hardcodes rgb of ${hex}; use color-mix with var(--accent)`).toBe(false);
      }
    }
  });
});
