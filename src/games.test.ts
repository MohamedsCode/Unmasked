import { describe, expect, it } from 'vitest';
import { isLocked, LOCKED, unlocksAt } from './games';

describe('game locks', () => {
  const opens = Date.parse('2026-12-24T13:00:00Z');

  it('opens the timed games on Thursday 24 December at 5 PM Abu Dhabi time', () => {
    for (const g of ['trace', 'lineup', 'bluff', 'matchup', 'sold']) {
      expect(unlocksAt(g)).toBe(opens);
      expect(isLocked(g, opens - 1)).toBe(true);
      expect(isLocked(g, opens)).toBe(false);
    }
  });

  it('keeps Unmasked open and ignores unknown games', () => {
    expect(LOCKED.unmasked).toBe(false);
    expect(isLocked('unmasked', 0)).toBe(false);
    expect(isLocked('poker')).toBe(false);
    expect(isLocked(null)).toBe(false);
    expect(unlocksAt('unmasked')).toBeNull();
  });
});
