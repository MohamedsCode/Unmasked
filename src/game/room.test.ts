import { describe, expect, it } from 'vitest';
import {
  backToLobby,
  canStartPlaying,
  createRoom,
  joinGuest,
  playAgain,
  removeGuest,
  setConnected,
  setLocked,
  startPicking,
  startPlaying,
  startReveal,
  submitPick,
  type Room,
} from './room';
import { normalizeCode } from './protocol';

const base = () => createRoom('ABCD', 'h', 'Host', 'jjk');

function joined(): Room {
  const r = joinGuest(base(), 'g', 'Guest');
  if (!r.ok) throw new Error('join failed');
  return r.room;
}

function playing(): Room {
  let r = startPicking(joined());
  r = setLocked(r, 'h', true);
  r = setLocked(r, 'g', true);
  return startPlaying(r);
}

describe('joining', () => {
  it('seats a guest', () => {
    expect(joined().guest).toMatchObject({ id: 'g', name: 'Guest', connected: true });
  });

  it('lets the same guest rejoin after a refresh, keeping their lock', () => {
    let r = setLocked(startPicking(joined()), 'g', true);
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
    expect(startPicking(base()).phase).toBe('lobby');
    expect(startPicking(setConnected(joined(), 'g', false)).phase).toBe('lobby');
  });

  it('needs both players locked to start playing', () => {
    let r = startPicking(joined());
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
    const r = playAgain(submitPick(startReveal(playing()), 'h', 'gojo'));
    expect(r).toMatchObject({ phase: 'picking', round: 2, reveal: {} });
    expect(r.host.locked).toBe(false);
    expect(r.guest?.locked).toBe(false);
  });
});

describe('back to lobby', () => {
  it('returns to lobby with a fresh round so the category can change', () => {
    const r = backToLobby(startReveal(playing()));
    expect(r).toMatchObject({ phase: 'lobby', round: 2, reveal: {} });
    expect(r.host.locked).toBe(false);
    expect(backToLobby(playing()).phase).toBe('playing');
  });
});

describe('codes', () => {
  it('normalizes typed codes', () => {
    expect(normalizeCode(' ab-c d9e')).toBe('ABCD');
  });
});
