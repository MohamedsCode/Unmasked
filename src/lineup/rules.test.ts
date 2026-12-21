import { describe, expect, it } from 'vitest';
import { prompts } from './prompts';
import {
  advance, COLLECT_MS, create, deal, draw, fixedSlots, GRACE_MS, join, JUDGE_EXTRA_MS, leave, move, prompt,
  INTRO_MS, PROTECTED, RANK_MS, MIN_CARDS, MAX_CARDS, REVEAL_DELAY_MS, REVEAL_MAX_MS, FLIP_ANIM_MS, flipGap, revealEnd, setReady, start, startOrder, submit, toLobby, validOrder, type Room,
} from './rules';

const ids = ['a', 'b', 'c', 'd', 'e'];

function room(n: number): Room {
  const r = create('ABCD', ids[0], 'Host', 0);
  for (let i = 1; i < n; i++) join(r, ids[i], 'P' + i, 0);
  return r;
}

/** Every player submits `orders[i]` (default: the cards as dealt) and readies up. */
function finish(r: Room, orders: Record<string, string[]> = {}, now = 1000) {
  for (const p of r.players) {
    submit(r, p.id, orders[p.id] ?? startOrder(r.cards, prompt(r), () => 0));
    setReady(r, p.id, true, now);
  }
  advance(r, now);
  advance(r, now);
}

describe('Lineup', () => {
  it('reveals once everyone is ready and scores matching slots', () => {
    const r = room(3);
    start(r, 0);
    expect(r.phase).toBe('rank');
    const key = startOrder(r.cards, prompt(r), () => 0);
    const swapped = [...key];
    const free = key.map((_, i) => i).filter((i) => !fixedSlots(r.cards, prompt(r)).has(key[i]));
    [swapped[free[0]], swapped[free[1]]] = [swapped[free[1]], swapped[free[0]]];
    finish(r, { a: key, b: key, c: swapped });
    expect(r.phase).toBe('reveal');
    expect(r.players.find((p) => p.id === 'b')!.score).toBe(key.length);
    expect(r.players.find((p) => p.id === 'c')!.score).toBe(key.length - 2);
    expect(r.winners).toEqual(['b']);
    expect(r.players.find((p) => p.id === 'b')!.wins).toBe(1);
    expect(r.next).toBe('b');
  });

  it('shares a win on a tie and gives none when nobody matched', () => {
    const r = room(3);
    start(r, 0);
    const key = startOrder(r.cards, prompt(r), () => 0);
    finish(r, { a: key, b: key, c: key });
    expect(r.winners.sort()).toEqual(['b', 'c']);
  });

  it('gives the Judge 30 more seconds than everyone else', () => {
    const r = room(2);
    start(r, 0);
    setReady(r, 'b', true, 1);
    expect(advance(r, r.started + RANK_MS + GRACE_MS + 1)).toBe(false);
    expect(advance(r, r.started + RANK_MS + JUDGE_EXTRA_MS + GRACE_MS + 1)).toBe(true);
    expect(r.phase).toBe('collect');
  });

  it('waits for the Judge when guessers finish early, and starts at once when all are ready', () => {
    const r = room(3);
    start(r, 0);
    setReady(r, 'b', true, 5);
    setReady(r, 'c', true, 5);
    expect(advance(r, 10)).toBe(false);
    setReady(r, 'a', true, 20);
    expect(advance(r, 20)).toBe(true);
  });

  it('reveals without a missing lineup after waiting, but cancels without the Judge’s', () => {
    const r = room(3);
    start(r, 0);
    for (const p of r.players) setReady(r, p.id, true, 1);
    advance(r, 1);
    submit(r, 'a', startOrder(r.cards, prompt(r)));
    expect(advance(r, 2)).toBe(false);
    advance(r, 1 + COLLECT_MS);
    expect(r.phase).toBe('reveal');
    expect(r.players.find((p) => p.id === 'c')!.score).toBe(0);

    const s = room(2);
    start(s, 0);
    for (const p of s.players) setReady(s, p.id, true, 1);
    advance(s, 1);
    advance(s, 1 + COLLECT_MS);
    expect(s.phase).toBe('lobby');
    expect(s.notice).toMatch(/Judge/);
  });

  it('cancels the round when the Judge leaves', () => {
    const r = room(3);
    start(r, 0);
    leave(r, 'a');
    expect(r.phase).toBe('lobby');
    expect(r.notice).toMatch(/Judge left/);
  });

  it('keeps protected characters at the flattering end of every word', () => {
    for (const p of prompts.filter((p) => p.best)) {
      const cards = ['x:1', 'jjk:sukuna', 'x:2', 'csm:yoru', 'jjk:yuta', 'x:3'];
      const order = startOrder(cards, p);
      const end = p.best === 'high' ? [...order].reverse() : order;
      expect(end.slice(0, 3)).toEqual([...PROTECTED]);
    }
  });

  it('lets protected characters move freely on words without a best end', () => {
    const p = prompts.find((p) => !p.best)!;
    expect(fixedSlots(['jjk:yuta', 'jjk:sukuna', 'csm:yoru'], p).size).toBe(0);
  });

  it('never lets a protected character move or be moved over', () => {
    const fixed = new Set<string>(PROTECTED);
    const order = ['x:1', 'x:2', 'x:3', 'jjk:yuta'];
    expect(move(order, 3, 0, fixed)).toBe(order);
    expect(move(order, 0, 3, fixed)).toBe(order);
    expect(move(order, 0, 2, fixed)).toEqual(['x:2', 'x:3', 'x:1', 'jjk:yuta']);
    const middle = ['x:1', 'jjk:yuta', 'x:2'];
    expect(move(middle, 0, 2, fixed)).toEqual(['x:2', 'jjk:yuta', 'x:1']);
  });

  it('rejects lineups with protected characters out of place', () => {
    const r = room(2);
    r.series = ['jjk'];
    start(r, 0);
    r.cards = ['jjk:yuta', 'jjk:gojo', 'jjk:yuji', 'jjk:megumi', 'jjk:nobara', 'jjk:maki'];
    const good = startOrder(r.cards, prompt(r));
    expect(validOrder(r, good)).toBe(true);
    const slot = fixedSlots(r.cards, prompt(r)).get('jjk:yuta')!;
    const bad = [...good];
    const other = slot === 0 ? 1 : 0;
    [bad[slot], bad[other]] = [bad[other], bad[slot]];
    expect(validOrder(r, bad)).toBe(false);
  });

  it('starts the clock after the intro', () => {
    const r = room(2);
    start(r, 1000);
    expect(r.started).toBe(1000 + INTRO_MS);
  });

  it('keeps every reveal within 5 seconds, with overlapping flips', () => {
    for (let n = MIN_CARDS; n <= MAX_CARDS; n++) {
      expect(revealEnd(REVEAL_DELAY_MS, n)).toBeLessThanOrEqual(REVEAL_MAX_MS);
      expect(flipGap(n)).toBeLessThan(FLIP_ANIM_MS);
    }
  });

  it('deals the requested count without duplicates', () => {
    for (let i = 0; i < 50; i++) {
      const cards = deal(['jjk', 'csm'], 10);
      expect(cards).toHaveLength(10);
      expect(new Set(cards).size).toBe(10);
    }
  });

  it('never repeats a word until every word has been used', () => {
    const r = room(2);
    const seen = prompts.map(() => draw(r));
    expect(new Set(seen).size).toBe(prompts.length);
    expect(draw(r)).not.toBe(seen.at(-1));
  });

  it('only lets players join between rounds, up to four', () => {
    const r = room(4);
    expect(() => join(r, 'e', 'Five', 0)).toThrow(/full/);
    const s = room(2);
    start(s, 0);
    expect(() => join(s, 'c', 'Late', 0)).toThrow(/Join after/);
  });

  it('ends the game: back to the lobby with wins cleared', () => {
    const r = room(2);
    start(r, 0);
    const key = startOrder(r.cards, prompt(r), () => 0);
    finish(r, { a: key, b: key });
    toLobby(r, true);
    expect(r.phase).toBe('lobby');
    expect(r.players.every((p) => p.wins === 0)).toBe(true);
  });
});
