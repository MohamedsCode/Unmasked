import { describe, expect, it } from 'vitest';
import { categories } from '../categories/catalog';
import { lookupCharacter } from '../categories';
import { POOL_SIZE, poolFor, poolOf } from './pool';
import {
  ACK_MAX_MS, advance, AWAY_MS, callVote, CHAT_MAX, create, endTurn, say, GUESS_MS, guess, INTRO_MS, join, leave, neededToVote, orderMs,
  POINTS, REVEAL_MS, setReady, speaker, start, tallyMs, TIEBREAK_MS, vote, acknowledge, type Room,
} from './rules';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];

function room(n: number): Room {
  const r = create('ABCD', ids[0], 'Host', 0);
  for (let i = 1; i < n; i++) join(r, ids[i], 'P' + i, 0);
  return r;
}

/** Start a round and play it to the vote, keeping every player's clock fresh. */
function toVote(r: Room) {
  let now = 1;
  const tick = (to: number) => { now = to; for (const p of r.players) p.seen = now; advance(r, now); };
  start(r, now);
  tick(INTRO_MS + 1);
  for (const p of r.players) acknowledge(r, p.id);
  tick(now + REVEAL_MS);
  tick(now + orderMs(r.order.length));
  expect(r.phase).toBe('clues');
  // Clues never run out on their own: they go round until most players are ready.
  tick(now + 10 * 60_000);
  expect(r.phase).toBe('clues');
  for (const p of r.players) setReady(r, p.id, true);
  tick(now + 1);
  expect(r.phase).toBe('vote');
  return { tick, now: () => now };
}

describe('Bluff pool', () => {
  it('has 30 real characters in every series', () => {
    for (const cat of categories) {
      const pool = poolOf(cat);
      expect(pool, cat.id).toHaveLength(POOL_SIZE);
      expect(new Set(pool).size).toBe(POOL_SIZE);
      for (const key of pool) expect(lookupCharacter(key), key).toBeDefined();
    }
  });
});

describe('Bluff', () => {
  it('needs 3 to 6 players', () => {
    expect(() => start(room(2), 0)).toThrow(/3 players/);
    expect(() => join(room(6), 'g', 'Seven', 0)).toThrow(/full/);
  });

  it('deals one Bluffer and a secret from the chosen series, and never repeats either too soon', () => {
    const r = room(4);
    r.series = ['jjk', 'csm'];
    const seen = new Set<string>();
    let lastBluffer = '';
    for (let i = 0; i < 60; i++) {
      start(r, 0);
      expect(poolFor(r.series)).toContain(r.secret);
      expect(seen.has(r.secret)).toBe(false);
      seen.add(r.secret);
      expect(r.bluffer).not.toBe(lastBluffer);
      lastBluffer = r.bluffer;
      r.phase = 'results';
    }
  });

  it('rotates who starts each clue round', () => {
    const r = room(3);
    start(r, 0);
    const firsts = [speaker(r, 0), speaker(r, 3), speaker(r, 6)];
    expect(new Set(firsts).size).toBe(3);
    // Everyone speaks once per round, however many rounds it takes.
    for (const t of [0, 3, 6, 9]) expect(new Set([t, t + 1, t + 2].map((x) => speaker(r, x))).size).toBe(3);
  });

  it('only lets the speaker (or the host) end a turn in text mode', () => {
    const r = room(3);
    r.settings.mode = 'text';
    const { tick } = { tick: (t: number) => { for (const p of r.players) p.seen = t; advance(r, t); } };
    start(r, 0);
    tick(INTRO_MS);
    for (const p of r.players) acknowledge(r, p.id);
    tick(INTRO_MS + REVEAL_MS);
    tick(INTRO_MS + REVEAL_MS + orderMs(3));
    const other = r.order.find((id) => id !== speaker(r) && id !== 'a')!;
    if (other) expect(() => endTurn(r, other, r.turn, 0)).toThrow(/your turn/);
  });

  it('moves on from the reveal after a while even if someone never presses Got it', () => {
    const r = room(3);
    start(r, 0);
    advance(r, INTRO_MS);
    for (const p of r.players) p.seen = INTRO_MS + REVEAL_MS + ACK_MAX_MS;
    advance(r, INTRO_MS + REVEAL_MS + ACK_MAX_MS);
    expect(r.phase).toBe('order');
  });

  it('starts the vote once a majority is ready', () => {
    for (const [n, needed] of [[3, 2], [4, 3], [5, 3], [6, 4]]) {
      const r = room(n);
      start(r, 0);
      expect(neededToVote(r)).toBe(needed);
      r.phase = 'clues';
      r.at = r.turnAt = 0;
      for (let i = 0; i < needed - 1; i++) setReady(r, r.players[i].id, true);
      advance(r, 1);
      expect(r.phase).toBe('clues');
      setReady(r, r.players[needed - 1].id, true);
      advance(r, 1);
      expect(r.phase).toBe('vote');
    }
  });

  it('lets the host start the vote early', () => {
    const r = room(3);
    start(r, 0);
    r.phase = 'clues';
    expect(() => callVote(r, 'b', 0)).toThrow();
    callVote(r, 'a', 0);
    expect(r.phase).toBe('vote');
  });

  it('catches the Bluffer, then a right guess steals the win', () => {
    const r = room(4);
    const { tick, now } = toVote(r);
    for (const p of r.players) vote(r, p.id, p.id === r.bluffer ? r.players.find((x) => x.id !== p.id)!.id : r.bluffer, 1);
    tick(now() + 1);
    expect(r.phase).toBe('tally');
    expect(r.accused).toBe(r.bluffer);
    tick(now() + tallyMs(4));
    expect(r.phase).toBe('guess');
    guess(r, r.bluffer, r.secret);
    expect(r.outcome).toBe('stole');
    expect(r.players.find((p) => p.id === r.bluffer)!.points).toBe(POINTS.steal);
  });

  it('gives the players the win when the caught Bluffer guesses wrong or runs out of time', () => {
    const r = room(3);
    const { tick, now } = toVote(r);
    for (const p of r.players) vote(r, p.id, p.id === r.bluffer ? r.players.find((x) => x.id !== p.id)!.id : r.bluffer, 1);
    tick(now() + 1);
    tick(now() + tallyMs(3));
    tick(now() + GUESS_MS);
    expect(r.outcome).toBe('missed');
    for (const p of r.players) expect(p.points).toBe(p.id === r.bluffer ? 0 : POINTS.win);
  });

  it('lets the Bluffer escape when an innocent player is voted out', () => {
    const r = room(4);
    const { tick, now } = toVote(r);
    const innocent = r.players.find((p) => p.id !== r.bluffer)!.id;
    for (const p of r.players) vote(r, p.id, p.id === innocent ? r.bluffer : innocent, 1);
    tick(now() + 1);
    tick(now() + tallyMs(4));
    expect(r.outcome).toBe('escaped');
    expect(r.players.find((p) => p.id === r.bluffer)!.points).toBe(POINTS.escape);
  });

  it('breaks a tie with a second vote, and a second tie lets the Bluffer go', () => {
    const r = room(4);
    const { tick, now } = toVote(r);
    const [w, x, y, z] = r.players.map((p) => p.id);
    vote(r, w, x, 1); vote(r, x, w, 1); vote(r, y, w, 1); vote(r, z, x, 1);
    tick(now() + 1);
    expect(r.accused).toBe('');
    expect(r.candidates.sort()).toEqual([w, x].sort());
    tick(now() + tallyMs(4));
    expect(r.phase).toBe('tiebreak');
    tick(now() + TIEBREAK_MS);
    expect(r.phase).toBe('vote');
    expect(() => vote(r, y, z, 2)).toThrow(/tied/);
    vote(r, w, x, 2); vote(r, x, w, 2); vote(r, y, w, 2); vote(r, z, x, 2);
    tick(now() + 1);
    tick(now() + tallyMs(4));
    expect(r.outcome).toBe('tied');
  });

  it('stops people voting for themselves or twice', () => {
    const r = room(3);
    toVote(r);
    expect(() => vote(r, 'a', 'a', 1)).toThrow(/yourself/);
    vote(r, 'a', 'b', 1);
    expect(() => vote(r, 'a', 'c', 1)).toThrow();
  });

  it('skips the turn of a player who is away', () => {
    const r = room(3);
    r.settings.mode = 'text';
    start(r, 0);
    r.phase = 'clues';
    r.turn = 0;
    r.turnAt = 0;
    const s = speaker(r);
    for (const p of r.players) p.seen = p.id === s ? 0 : AWAY_MS + 1;
    advance(r, AWAY_MS + 1);
    expect(r.turn).toBe(1);
  });

  it('runs no turns in voice mode: players keep the order out loud', () => {
    const r = room(3);
    r.settings.turnMs = 15_000;
    start(r, 0);
    r.phase = 'clues';
    for (const p of r.players) p.seen = 100_000;
    advance(r, 100_000);
    expect(r.turn).toBe(0);
    expect(() => endTurn(r, speaker(r), 0, 0)).toThrow();
    expect(() => say(r, 'a', 'm1', 'hi', 0)).toThrow();
  });

  it('text mode: the speaker\'s message is their clue and moves the turn on; others just chat', () => {
    const r = room(3);
    r.settings.mode = 'text';
    start(r, 0);
    r.phase = 'clues';
    const first = speaker(r);
    const other = r.order.find((id) => id !== first)!;
    say(r, other, 'm1', 'hmm', 0);
    expect(r.turn).toBe(0);
    say(r, first, 'm2', '  big   <b>sword</b>\u0000 ', 0);
    expect(r.turn).toBe(1);
    expect(r.chat.map((m) => [m.from, m.text, m.clue])).toEqual([[other, 'hmm', false], [first, 'big bsword/b', true]]);
    say(r, first, 'm2', 'again', 0);
    expect(r.chat).toHaveLength(2);
    expect(() => say(r, other, 'm3', '   ', 0)).toThrow();
    say(r, other, 'm4', 'x'.repeat(200), 0);
    expect(r.chat.at(-1)!.text).toHaveLength(CHAT_MAX);
    for (let i = 0; i < 100; i++) say(r, other, 'n' + i, 'hi', 0);
    expect(r.chat.length).toBeLessThanOrEqual(60);
    r.phase = 'vote';
    expect(() => say(r, other, 'm5', 'late', 0)).toThrow();
  });

  it('cancels the round with no points when a player leaves', () => {
    const r = room(4);
    start(r, 0);
    leave(r, 'c');
    expect(r.phase).toBe('lobby');
    expect(r.notice).toMatch(/left/);
    expect(r.players.every((p) => p.points === 0)).toBe(true);
  });
});
