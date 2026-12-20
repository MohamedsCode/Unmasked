import { describe, expect, it } from 'vitest';
import {
  actOnHint,
  backToLobby,
  canStartPlaying,
  createRoom,
  joinGuest,
  playAgain,
  removeGuest,
  setConnected,
  setLimit,
  setLocked,
  setWinner,
  startPicking,
  startPlaying,
  startReveal,
  submitPick,
  toggleCategory,
  unlockHint,
  type Room,
} from './room';
import { normalizeCode } from './protocol';

const BOARD = ['jjk:gojo', 'jjk:sukuna', 'jjk:panda'];
const base = () => createRoom('ABCD', 'h', 'Host', ['jjk']);

function joined(): Room {
  const r = joinGuest(base(), 'g', 'Guest');
  if (!r.ok) throw new Error('join failed');
  return r.room;
}

function playing(roll?: number): Room {
  let r = startPicking(joined(), BOARD);
  r = setLocked(r, 'h', true);
  r = setLocked(r, 'g', true);
  return startPlaying(r, roll);
}

it('reserves half of rounds for no hint', () => {
  expect(playing(0.5).hint).toBeUndefined();
  expect(playing(0.999).hint).toBeUndefined();
});

it.each([[0, 'h', 'g'], [0.25, 'g', 'h']] as const)('limits the hint and response for roll %s', (roll, owner, opponent) => {
  const scheduled = playing(roll);
  if (scheduled.hint?.status !== 'scheduled') throw new Error('Expected scheduled hint');
  const deadline = scheduled.hint.availableAt;
  expect(unlockHint(scheduled, deadline - 1)).toBe(scheduled);
  expect(actOnHint(scheduled, owner, 'use')).toBe(scheduled);
  const room = unlockHint(scheduled, deadline);
  expect(room.hint?.owner).toBe(owner);
  expect(actOnHint(room, opponent, 'use')).toBe(room);
  const pending = actOnHint(room, owner, 'use');
  expect(actOnHint(pending, owner, 'expose')).toBe(pending);
  expect(actOnHint(pending, owner, 'use')).toBe(pending);
  const forgiven = actOnHint(pending, opponent, 'forgive');
  expect(forgiven.hint).toBeUndefined();
  expect(submitPick(forgiven, owner, BOARD[0])).toBe(forgiven);
  const exposed = actOnHint(pending, opponent, 'expose');
  expect(submitPick(exposed, opponent, BOARD[1])).toBe(exposed);
  const result = submitPick(exposed, owner, BOARD[0]);
  expect(result.reveal).toEqual({ [owner]: BOARD[0] });
  expect(result.phase).toBe('playing');
  expect(playAgain(startReveal(result), BOARD).hint).toBeUndefined();
});

describe('joining', () => {
  it('seats a guest', () => {
    expect(joined().guest).toMatchObject({ id: 'g', name: 'Guest', connected: true });
  });

  it('lets the same guest rejoin after a refresh, keeping their lock', () => {
    let r = setLocked(startPicking(joined(), BOARD), 'g', true);
    r = setConnected(r, 'g', false);
    const res = joinGuest(r, 'g', 'Guest');
    expect(res.ok && res.room.guest).toMatchObject({ connected: true, locked: true });
  });

  it('rejects a third person while the guest is connected', () => {
    expect(joinGuest(joined(), 'x', 'Other')).toEqual({ ok: false, reason: 'full' });
  });

  it('lets someone take a disconnected seat', () => {
    const res = joinGuest(setConnected(joined(), 'g', false), 'x', 'Other');
    expect(res.ok && res.room.guest?.id).toBe('x');
  });

  it('resets to lobby when the guest leaves', () => {
    const r = removeGuest(playing());
    expect(r.phase).toBe('lobby');
    expect(r.guest).toBeNull();
    expect(r.host.locked).toBe(false);
  });
});

describe('phases', () => {
  it('cannot start without a connected guest', () => {
    expect(startPicking(base(), BOARD).phase).toBe('lobby');
    expect(startPicking(setConnected(joined(), 'g', false), BOARD).phase).toBe('lobby');
  });

  it('needs both players locked to start playing', () => {
    let r = startPicking(joined(), BOARD);
    r = setLocked(r, 'h', true);
    expect(canStartPlaying(r)).toBe(false);
    expect(startPlaying(r).phase).toBe('picking');
    r = setLocked(r, 'g', true);
    expect(startPlaying(r).phase).toBe('playing');
  });

  it('ignores lock changes outside picking', () => {
    expect(setLocked(playing(), 'h', false).host.locked).toBe(true);
  });

  it('collects picks only during reveal', () => {
    expect(submitPick(playing(), 'h', 'gojo').reveal).toEqual({});
    let r = startReveal(playing());
    r = submitPick(r, 'h', 'gojo');
    r = submitPick(r, 'g', 'sukuna');
    r = submitPick(r, 'stranger', 'panda');
    expect(r.reveal).toEqual({ h: 'gojo', g: 'sukuna' });
  });

  it('play again returns to picking with a new round', () => {
    const r = playAgain(submitPick(startReveal(playing()), 'h', 'gojo'), ['jjk:yuta']);
    expect(r).toMatchObject({ phase: 'picking', round: 2, reveal: {}, board: ['jjk:yuta'] });
    expect(r.host.locked).toBe(false);
    expect(r.guest?.locked).toBe(false);
  });
});

describe('back to lobby', () => {
  it('cancels picking before or after locking and preserves the lobby and score', () => {
    const lobby = { ...setLimit(joined(), 20), score: { h: 2, g: 1 } };
    const picking = startPicking(lobby, BOARD);
    const locked = setLocked(setLocked(picking, 'h', true), 'g', true);
    for (const room of [picking, locked]) {
      const returned = backToLobby(room);
      expect(returned).toEqual({ ...lobby, round: lobby.round + 1 });
      expect(canStartPlaying(startPicking(returned, BOARD))).toBe(false);
    }
  });

  it('returns to lobby with a fresh round so the category can change', () => {
    const r = backToLobby(startReveal(playing()));
    expect(r).toMatchObject({ phase: 'lobby', round: 2, reveal: {}, board: [] });
    expect(r.host.locked).toBe(false);
    expect(backToLobby(playing()).phase).toBe('playing');
  });
});

describe('lobby settings', () => {
  it('toggles categories but never removes the last one', () => {
    let r = toggleCategory(base(), 'naruto');
    expect(r.categoryIds).toEqual(['jjk', 'naruto']);
    r = toggleCategory(toggleCategory(r, 'jjk'), 'naruto');
    expect(r.categoryIds).toEqual(['naruto']);
  });

  it('starts every lobby at 50 characters', () => {
    expect(base().limit).toBe(50);
    expect(toggleCategory(base(), 'naruto').limit).toBe(50);
  });

  it('stores the board size and the drawn board', () => {
    const r = setLimit(joined(), 20);
    expect(r.limit).toBe(20);
    expect(startPicking(r, BOARD).board).toEqual(BOARD);
    expect(startPicking(r, []).phase).toBe('lobby');
  });

  it('locks settings once the game starts', () => {
    const r = startPicking(joined(), BOARD);
    expect(toggleCategory(r, 'naruto').categoryIds).toEqual(['jjk']);
    expect(setLimit(r, 5).limit).toBe(50);
  });
});

describe('score', () => {
  const revealed = () => startReveal(playing());

  it('gives the marked player a point, and moves or clears it on a second tap', () => {
    let r = setWinner(revealed(), 'g');
    expect(r).toMatchObject({ winner: 'g', score: { g: 1 } });
    r = setWinner(r, 'h');
    expect(r).toMatchObject({ winner: 'h', score: { g: 0, h: 1 } });
    r = setWinner(r, 'h');
    expect(r).toMatchObject({ winner: null, score: { g: 0, h: 0 } });
  });

  it('only counts during the reveal, and only for players in the room', () => {
    expect(setWinner(playing(), 'h').score).toEqual({});
    expect(setWinner(revealed(), 'stranger').score).toEqual({});
  });

  it('carries the score into the next round but not the round winner', () => {
    const r = playAgain(setWinner(revealed(), 'h'), BOARD);
    expect(r).toMatchObject({ winner: null, score: { h: 1 } });
    expect(backToLobby(setWinner(startReveal(startPlaying(setLocked(setLocked(r, 'h', true), 'g', true))), 'g')).score).toEqual({ h: 1, g: 1 });
  });

  it('starts over when someone new takes the seat or the guest leaves', () => {
    const scored = setWinner(revealed(), 'g');
    expect(removeGuest(scored).score).toEqual({});
    const res = joinGuest(setConnected(scored, 'g', false), 'x', 'New');
    expect(res.ok && res.room.score).toEqual({});
    const back = joinGuest(setConnected(scored, 'g', false), 'g', 'Guest');
    expect(back.ok && back.room.score).toEqual({ g: 1 });
  });
});

describe('codes', () => {
  it('normalizes typed codes', () => {
    expect(normalizeCode(' ab-c d9e')).toBe('ABCD');
  });
});
