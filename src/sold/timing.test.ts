import { describe, expect, it } from 'vitest';
import { FLIP_MS, INTRO_MS, MAX_PLAYERS, MIN_PLAYERS, revealMs, VERDICT_MS } from './rules';
import { INTRO, LOT, REVEAL } from './timing';

describe('Sold timings fit their phases', () => {
  it('the intro', () => {
    expect(INTRO.fadeOut).toBeLessThan(INTRO.lead);
    const roll = INTRO.lead + INTRO.roll.lead + INTRO.roll.duration + INTRO.roll.land;
    expect(roll).toBeLessThan(INTRO.budget);
    expect(INTRO.budget + INTRO.count).toBeLessThanOrEqual(INTRO.out);
    expect(INTRO.out).toBeLessThan(INTRO_MS);
  });

  it('the flip, before bids open', () => {
    expect(LOT.flip + LOT.flipMs).toBeLessThanOrEqual(LOT.controls);
    expect(LOT.controls).toBeLessThanOrEqual(FLIP_MS);
  });

  it('the bid reveal: about 2 to 3 seconds, with time for the card to fly', () => {
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
      const flips = REVEAL.lead + (n - 1) * REVEAL.step + REVEAL.flipMs;
      expect(flips).toBeLessThan(REVEAL.lead + n * REVEAL.step + REVEAL.highlight);
      expect(revealMs(n)).toBeGreaterThanOrEqual(1_800);
      expect(revealMs(n)).toBeLessThanOrEqual(3_000);
    }
    expect(REVEAL.flyAfter + REVEAL.fly).toBeLessThanOrEqual(VERDICT_MS);
  });
});
