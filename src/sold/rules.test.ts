import { describe, expect, it } from 'vitest';
import { categories, getCategories } from '../categories/catalog';
import { popular } from '../categories/popular';
import { draw, POPULAR_COUNT, POPULAR_WEIGHT, weightedDraw, weights } from './pool';
import { PROMPTS } from './prompts';
import { snapshot, restore, wire } from './protocol';
import * as R from './rules';

const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555', '66666666-6666-4666-8666-666666666666'];
const [A, B, C] = ids;

/** A repeatable random number generator. */
function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function game(players = 3, series = ['jjk', 'naruto', 'bleach']) {
  let now = 1_000;
  const r = R.create('ABCD', ids[0], 'P0', now);
  for (let i = 1; i < players; i++) R.join(r, ids[i], `P${i}`, now);
  r.series = series;
  R.start(r, now, seeded(7));
  const tick = (ms: number) => { now += ms; for (const p of r.players) p.seen = now; R.advance(r, now, seeded(3)); };
  tick(R.INTRO_MS);
  return { r, tick, at: () => now };
}

/** Everyone in `bids` locks in; the others pass by not bidding before the timer. */
function auction(g: ReturnType<typeof game>, bids: Record<string, number>) {
  g.tick(R.FLIP_MS + R.FINAL_MS);
  for (const [id, amount] of Object.entries(bids)) R.bid(g.r, id, amount, g.r.lot, g.r.phase === 'tie' ? 2 : 1);
  g.tick(g.r.settings.bidMs);
}

describe('setting up', () => {
  it('auctions four characters per player, with 1,000 coins each', () => {
    for (let n = 2; n <= 6; n++) {
      const { r } = game(n);
      expect(r.total).toBe(4 * n);
      expect(new Set(r.lots).size).toBe(r.lots.length);
      expect(r.players.every((p) => p.balance === 1000 && p.playing && !p.team.length)).toBe(true);
      expect(r.phase).toBe('bid');
    }
  });

  it('needs two players, and a custom prompt typed out', () => {
    const r = R.create('ABCD', A, 'Sam', 0);
    expect(() => R.start(r, 0)).toThrow(/at least 2/);
    R.join(r, B, 'Jo', 0);
    R.setSettings(r, { mode: 'custom' });
    expect(() => R.start(r, 0)).toThrow(/prompt/);
    R.setSettings(r, { custom: 'Survive 24 hours in Egypt with no money' });
    R.start(r, 0);
    expect(r.prompt).toBe('Survive 24 hours in Egypt with no money');
  });

  it('draws a random prompt from the presets', () => {
    const r = R.create('ABCD', A, 'Sam', 0);
    R.join(r, B, 'Jo', 0);
    R.setSettings(r, { mode: 'random' });
    R.start(r, 0, seeded(5));
    expect(PROMPTS).toContain(r.prompt);
  });

  it('refuses bad settings and joining mid-game', () => {
    const r = R.create('ABCD', A, 'Sam', 0);
    expect(() => R.setSettings(r, { bidMs: 10_000 })).toThrow();
    expect(() => R.setSettings(r, { prompt: 'Nope' })).toThrow();
    expect(() => R.setSettings(r, { custom: '<script>' })).toThrow();
    const g = game(2);
    expect(() => R.join(g.r, C, 'Late', g.at())).toThrow(/in progress/);
  });
});

describe('the pool', () => {
  it('splits evenly across series, with no repeats', () => {
    const lots = draw(['jjk', 'naruto', 'bleach'], 16, seeded(2));
    expect(lots).toHaveLength(16);
    expect(new Set(lots).size).toBe(16);
    const per = ['jjk', 'naruto', 'bleach'].map((s) => lots.filter((k) => k.startsWith(s + ':')).length).sort();
    expect(per).toEqual([5, 5, 6]);
  });

  it('gives the 25 most popular in a series a 1.5 weight', () => {
    const cat = getCategories(['jjk'])[0];
    const w = weights(cat);
    const top = new Set(popular(cat, POPULAR_COUNT));
    expect(POPULAR_WEIGHT).toBe(1.5);
    expect(top.size).toBe(25);
    for (const x of w) expect(x.weight).toBe(top.has(x.key) ? POPULAR_WEIGHT : 1);
  });

  it('weights draws (popular ones come up about 50% more often)', () => {
    const items = [{ key: 'pop', weight: 1.5 }, { key: 'other', weight: 1 }];
    const rng = seeded(9);
    let pop = 0;
    for (let i = 0; i < 20_000; i++) if (weightedDraw(items, 1, rng)[0] === 'pop') pop++;
    expect(pop / 20_000).toBeCloseTo(1.5 / 2.5, 1);
  });

  it('can leave out characters already shown', () => {
    const skip = draw(['csm'], 20, seeded(4));
    const rest = draw(['csm'], 10, seeded(5), skip);
    expect(rest.filter((k) => skip.includes(k))).toEqual([]);
    expect(categories.find((c) => c.id === 'csm')!.characters.length).toBe(30);
  });
});

describe('an auction', () => {
  it('sells to the highest bid, and only the winner pays', () => {
    const g = game(3);
    const key = g.r.lots[0];
    auction(g, { [A]: 300, [B]: 250, [C]: 0 });
    expect(g.r.phase).toBe('reveal');
    expect(g.r.result).toMatchObject({ winner: A, price: 300, bids: { [A]: 300, [B]: 250, [C]: 0 } });
    g.tick(R.revealMs(3));
    expect(g.r.players.map((p) => p.balance)).toEqual([700, 1000, 1000]);
    expect(g.r.players[0].team).toEqual([{ key, price: 300 }]);
    expect(g.r.history[0]).toMatchObject({ key, winner: A, price: 300 });
    expect(g.r.lot).toBe(1);
    expect(g.r.phase).toBe('bid');
  });

  it('leaves it unsold when everyone passes or runs out the clock', () => {
    const g = game(2);
    auction(g, { [A]: 0 });
    expect(g.r.result).toMatchObject({ winner: '', price: 0 });
    g.tick(R.revealMs(2));
    expect(g.r.history[0]).toMatchObject({ winner: '', price: 0 });
    expect(g.r.players.every((p) => p.balance === 1000)).toBe(true);
  });

  it('moves on as soon as everyone has locked in', () => {
    const g = game(2);
    g.tick(R.FLIP_MS + R.FINAL_MS);
    R.bid(g.r, A, 10, 0, 1);
    g.tick(1);
    expect(g.r.phase).toBe('bid');
    R.bid(g.r, B, 20, 0, 1);
    g.tick(1);
    expect(g.r.phase).toBe('reveal');
  });

  it('refuses bad bids', () => {
    const g = game(2);
    g.tick(R.FLIP_MS);
    expect(() => R.bid(g.r, A, -1, 0, 1)).toThrow();
    expect(() => R.bid(g.r, A, 1.5, 0, 1)).toThrow();
    expect(() => R.bid(g.r, A, 1001, 0, 1)).toThrow();
    expect(() => R.bid(g.r, A, 10, 1, 1)).toThrow();
    expect(() => R.bid(g.r, A, 10, 0, 2)).toThrow();
    R.bid(g.r, A, 10, 0, 1);
    expect(() => R.bid(g.r, A, 20, 0, 1)).toThrow(/already/);
  });
});

describe('ties', () => {
  it('goes to sudden death between the tied players, who can keep or raise', () => {
    const g = game(3);
    auction(g, { [A]: 300, [B]: 300, [C]: 100 });
    expect(g.r.result).toMatchObject({ tied: [A, B], winner: '' });
    g.tick(R.revealMs(3));
    expect(g.r.phase).toBe('tie');
    expect(() => R.bid(g.r, C, 400, g.r.lot, 2)).toThrow();
    expect(() => R.bid(g.r, A, 200, g.r.lot, 2)).toThrow(/raise/);
    R.bid(g.r, A, 315, g.r.lot, 2);
    g.tick(R.TIE_MS);
    // B didn't answer, so B's 300 stands.
    expect(g.r.result).toMatchObject({ stage: 2, bids: { [A]: 315, [B]: 300 }, winner: A, price: 315, first: { [A]: 300, [B]: 300, [C]: 100 } });
    g.tick(R.revealMs(2));
    expect(g.r.players.find((p) => p.id === A)!.balance).toBe(685);
    expect(g.r.history[0]).toMatchObject({ winner: A, price: 315, tie: { [A]: 315, [B]: 300 } });
  });

  it('flips a coin after a second tie', () => {
    const g = game(2);
    auction(g, { [A]: 300, [B]: 300 });
    g.tick(R.revealMs(2));
    auction(g, { [A]: 400, [B]: 400 });
    expect(g.r.result!.random).toBe(true);
    expect([A, B]).toContain(g.r.result!.winner);
    expect(g.r.result!.price).toBe(400);
  });

  it('flips straight away when nobody tied can raise', () => {
    const g = game(2);
    auction(g, { [A]: 1000, [B]: 1000 });
    expect(g.r.result).toMatchObject({ stage: 1, random: true });
    expect(g.r.result!.winner).not.toBe('');
  });
});

describe('running out', () => {
  it('skips players with no coins, and ends when nobody has any', () => {
    const g = game(2);
    auction(g, { [A]: 1000, [B]: 1 });
    g.tick(R.revealMs(2));
    expect(R.bidders(g.r).map((p) => p.id)).toEqual([B]);
    expect(() => R.bid(g.r, A, 0, g.r.lot, 1)).toThrow();
    auction(g, { [B]: 1000 });
    g.tick(R.revealMs(1));
    expect(g.r.phase).toBe('results');
    expect(g.r.lot).toBe(2);
  });

  it('ends after the last character', () => {
    const g = game(2);
    for (let i = 0; i < g.r.total; i++) {
      auction(g, { [A]: 0, [B]: 0 });
      g.tick(R.revealMs(2));
    }
    expect(g.r.phase).toBe('results');
    expect(g.r.history).toHaveLength(8);
  });
});

describe('leaving', () => {
  it('keeps the team of a player who leaves mid-game; they pass from then on', () => {
    const g = game(3);
    auction(g, { [A]: 10, [B]: 50, [C]: 0 });
    g.tick(R.revealMs(3));
    R.leave(g.r, B);
    expect(g.r.players.find((p) => p.id === B)).toMatchObject({ gone: true, team: [{ price: 50 }] });
    expect(R.bidders(g.r).map((p) => p.id)).toEqual([A, C]);
    R.toLobby(g.r);
    expect(g.r.players.map((p) => p.id)).toEqual([A, C]);
  });

  it('hands the room to the next player when the host leaves', () => {
    const g = game(3);
    expect(R.dropHost(g.r)).toBe(true);
    expect(g.r.players.map((p) => p.id)).toEqual([B, C, A]);
    expect(g.r.players[2].gone).toBe(true);
  });

  it('a new host redraws the rest of the order without repeats and restarts the auction', () => {
    const g = game(3);
    auction(g, { [A]: 10 });
    g.tick(R.revealMs(3));
    const s = snapshot(g.r, g.at());
    const next = restore(s, g.at());
    expect(next.lots).toEqual(g.r.lots.slice(0, 2));
    R.recover(next, g.at(), seeded(11));
    expect(next.lots).toHaveLength(next.total);
    expect(new Set(next.lots).size).toBe(next.total);
    expect(next.lots.slice(0, 2)).toEqual(g.r.lots.slice(0, 2));
    expect(next.phase).toBe('bid');
    expect(next.notice).toMatch(/starts over/);
  });
});

describe('secrecy', () => {
  it('sends no bid amounts while bidding, and no upcoming characters', () => {
    const g = game(3);
    g.tick(R.FLIP_MS + R.FINAL_MS);
    R.bid(g.r, A, 777, 0, 1);
    const s = snapshot(g.r, g.at());
    const text = JSON.stringify(s);
    expect(text).not.toContain('777');
    expect(s.players.find((p) => p.id === A)!.locked).toBe(true);
    expect(s.result).toBeNull();
    expect(s.key).toBe(g.r.lots[0]);
    for (const k of g.r.lots.slice(1)) expect(text).not.toContain(k);
    expect(wire.safeParse({ type: 'state', room: s }).success).toBe(true);
  });

  it('a pass and a bid look the same until the reveal', () => {
    const g = game(2);
    g.tick(R.FLIP_MS + R.FINAL_MS);
    R.bid(g.r, A, 0, 0, 1);
    R.bid(g.r, B, 500, 0, 1);
    const [a, b] = snapshot(g.r, g.at()).players;
    expect({ ...a, id: '', name: '' }).toEqual({ ...b, id: '', name: '' });
  });

  it('shows every bid at the reveal', () => {
    const g = game(2);
    auction(g, { [A]: 0, [B]: 500 });
    const s = snapshot(g.r, g.at());
    expect(s.result!.bids).toEqual({ [A]: 0, [B]: 500 });
    expect(wire.safeParse({ type: 'state', room: s }).success).toBe(true);
  });
});
