import { describe, expect, it } from 'vitest';
import { INTRO, REVEAL } from './timing';
import { INTRO_MS, REVEAL_MS } from './rules';

describe('Bluff timings', () => {
  it('fit the intro inside INTRO_MS', () => {
    expect(INTRO.line).toBeGreaterThan(INTRO.mark);
    expect(INTRO.out).toBeLessThan(INTRO_MS);
  });

  it('land the reveal and show Got it inside REVEAL_MS', () => {
    expect(REVEAL.roll.at + REVEAL.roll.duration).toBeLessThanOrEqual(REVEAL.land);
    expect(REVEAL.text).toBeGreaterThan(REVEAL.land);
    expect(REVEAL.button).toBeLessThanOrEqual(REVEAL_MS);
  });
});
