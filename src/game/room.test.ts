import { describe, expect, it } from 'vitest';
import {
  backToLobby,
  canStartPlaying,
  createRoom,
  joinGuest,
  playAgain,
  removeGuest,
  setConnected,
  setLimit,
  setLocked,
  startPicking,
  startPlaying,
  startReveal,
  submitPick,
  toggleCategory,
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

function playing(): Room {
  let r = startPicking(joined(), BOARD);
  r = setLocked(r, 'h', true);
  r = setLocked(r, 'g', true);
  return startPlaying(r);
}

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

describe('codes', () => {
  it('normalizes typed codes', () => {
    expect(normalizeCode(' ab-c d9e')).toBe('ABCD');
  });
});
