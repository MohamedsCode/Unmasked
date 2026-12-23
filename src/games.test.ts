import { describe, expect, it } from 'vitest';
import { isLocked, LOCKED } from './games';

describe('game locks', () => {
  it('locks only the games set to true', () => {
    for (const [game, locked] of Object.entries(LOCKED)) expect(isLocked(game)).toBe(locked);
  });

  it('ignores unknown games', () => {
    expect(isLocked('poker')).toBe(false);
    expect(isLocked(null)).toBe(false);
  });
});
