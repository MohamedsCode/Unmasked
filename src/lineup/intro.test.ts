import { describe, expect, it } from 'vitest';
import { INTRO } from './intro';
import { INTRO_MS } from './rules';

describe('Lineup intro timeline', () => {
  it('fades the previous screen out within a second', () => {
    expect(INTRO.fadeOut).toBeLessThanOrEqual(1000);
  });

  it('rolls the word for 3 seconds and holds it before the glide', () => {
    expect(INTRO.roll.duration).toBe(3000);
    expect(INTRO.roll.at).toBeGreaterThanOrEqual(INTRO.lead.at);
    expect(INTRO.roll.at + INTRO.roll.duration + INTRO.roll.land).toBeLessThanOrEqual(INTRO.glide.at);
  });

  it('finishes the glide and brings the board in before the clock starts', () => {
    expect(INTRO.glide.at + INTRO.glide.duration).toBeLessThanOrEqual(INTRO_MS);
    expect(INTRO.board.at).toBeGreaterThan(INTRO.glide.at);
    expect(INTRO.board.at).toBeLessThan(INTRO_MS);
  });
});
