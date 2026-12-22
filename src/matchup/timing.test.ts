import { describe, expect, it } from 'vitest';
import { CHAMPION, PICK, ROLL, ROUND_INTRO } from './timing';

describe('Matchup timings', () => {
  it('keeps a pick within 450ms', () => {
    expect(PICK.out + PICK.in).toBeLessThanOrEqual(PICK.total);
    expect(PICK.total).toBeLessThanOrEqual(450);
  });

  it('lands the prompt roll within 1.7 seconds', () => {
    expect(ROLL.lead + ROLL.duration + ROLL.land).toBeLessThanOrEqual(1_700);
  });

  it('builds up to the final and keeps the celebration short', () => {
    const order = [32, 16, 8, 4, 2, 1].map((m) => ROUND_INTRO[m]);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1]);
    expect(CHAMPION).toBeLessThanOrEqual(2_000);
  });
});
