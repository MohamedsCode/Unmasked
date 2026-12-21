import { describe, expect, it } from 'vitest';
import { cleanName, cleanTyping, hasDisallowed, isCleanName, NAME_MAX, playerName } from './name';

describe('player names', () => {
  it('keeps ordinary names as they are', () => {
    for (const name of ['Mo', 'Sara K', 'player_1', 'Jean-Luc', 'محمد', 'Zoë', '小明', 'A2']) {
      expect(cleanName(name)).toBe(name);
      expect(playerName.safeParse(name).success).toBe(true);
    }
  });

  it('strips anything that could be markup, script, SQL or a command', () => {
    const attacks: Record<string, string> = {
      '<script>alert(1)</script>': 'scriptalert1script',
      '<img src=x onerror=alert(1)>': 'img srcx onerroralert1',
      "Robert'); DROP TABLE users;--": 'Robert DROP TABLE',
      '" OR 1=1 --': 'OR 11 --',
      '$(rm -rf /)': 'rm -rf',
      '`whoami`': 'whoami',
      'a && b | c; d': 'a b c d',
      '{{constructor}}': 'constructor',
      '../../etc/passwd': 'etcpasswd',
      '%3Cscript%3E': '3Cscript3E',
    };
    for (const [raw, clean] of Object.entries(attacks)) {
      expect(cleanName(raw)).toBe(clean.slice(0, NAME_MAX).trimEnd());
      expect(playerName.safeParse(raw).success).toBe(false);
      expect(hasDisallowed(raw)).toBe(true);
    }
  });

  it('drops invisible, control and direction characters and combining marks', () => {
    expect(cleanName('Mo\u200Bhamed')).toBe('Mohamed');   // zero-width space
    expect(cleanName('ab\u202Ecd')).toBe('abcd');          // right-to-left override
    expect(cleanName('a\u0000b\u001Fc')).toBe('abc');      // control characters
    expect(cleanName('Z\u0335\u0336a')).toBe('Za');        // stacked marks
    expect(cleanName('😀Sam🔥')).toBe('Sam');
  });

  it('normalises styled letters and whitespace', () => {
    expect(cleanName('ＭＯ')).toBe('MO');                  // full-width
    expect(cleanName('  a \t\n  b  ')).toBe('a b');
    expect(cleanName('__-name')).toBe('name');
    expect(cleanName('---')).toBe('');
  });

  it('allows at most 16 characters, counted as characters', () => {
    expect(NAME_MAX).toBe(16);
    expect(cleanName('abcdefghijklmnopqrstuvwxyz')).toBe('abcdefghijklmnop');
    expect(playerName.safeParse('a'.repeat(16)).success).toBe(true);
    expect(playerName.safeParse('a'.repeat(17)).success).toBe(false);
    expect([...cleanName('𝐀'.repeat(20))].length).toBe(16);  // letters outside the basic plane
    expect(cleanName('fifteen chars x y')).toBe('fifteen chars x');
  });

  it('accepts only names that are already clean', () => {
    for (const bad of ['', ' ', '-', 'a ', ' a', 'a  b', 'a<b', '__']) expect(isCleanName(bad)).toBe(false);
    expect(playerName.safeParse(123).success).toBe(false);
  });

  it('keeps one trailing space while typing so a second word can follow', () => {
    expect(cleanTyping('Sara ')).toBe('Sara ');
    expect(cleanTyping('Sara  ')).toBe('Sara ');
    expect(cleanTyping('a'.repeat(16) + ' ')).toBe('a'.repeat(16));
    expect(cleanTyping('<b> ')).toBe('b ');
  });
});
