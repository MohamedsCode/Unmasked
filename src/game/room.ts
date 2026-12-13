/**
 * The room is owned by the host's browser. Every rule lives here as a pure
 * function so it can be tested without a network. Secret picks are NOT part of
 * the room until the reveal: each player keeps their own pick locally.
 */

export type Phase = 'lobby' | 'picking' | 'playing' | 'reveal';

export interface Player {
  id: string;
  name: string;
  locked: boolean;
  connected: boolean;
}

export interface Room {
  code: string;
  categoryId: string;
  phase: Phase;
  /** Bumped on every new round so clients can drop stale picks and boards. */
  round: number;
  host: Player;
  guest: Player | null;
  /** playerId -> characterId, filled in only during the reveal phase. */
  reveal: Record<string, string>;
}

const player = (id: string, name: string, connected: boolean): Player => ({
  id,
  name,
  locked: false,
  connected,
});

export function createRoom(code: string, hostId: string, hostName: string, categoryId: string): Room {
  return {
    code,
    categoryId,
    phase: 'lobby',
    round: 1,
    host: player(hostId, hostName, true),
    guest: null,
    reveal: {},
  };
}

export type JoinResult = { ok: true; room: Room } | { ok: false; reason: 'full' };

/**
 * A guest joins, or rejoins after a refresh (same id). A different person can
 * take the seat only while the current guest is disconnected.
 */
export function joinGuest(room: Room, id: string, name: string): JoinResult {
  const g = room.guest;
  if (g && g.id === id) {
    return { ok: true, room: { ...room, guest: { ...g, name, connected: true } } };
  }
  if (g && g.connected) return { ok: false, reason: 'full' };
  return { ok: true, room: { ...room, guest: player(id, name, true) } };
}

export function removeGuest(room: Room): Room {
  return { ...room, guest: null, phase: 'lobby', round: room.round + 1, reveal: {}, host: { ...room.host, locked: false } };
}

export function setConnected(room: Room, id: string, connected: boolean): Room {
  return mapPlayer(room, id, (p) => ({ ...p, connected }));
}

export function setCategory(room: Room, categoryId: string): Room {
  if (room.phase !== 'lobby') return room;
  return { ...room, categoryId };
}

export function setLocked(room: Room, id: string, locked: boolean): Room {
  if (room.phase !== 'picking') return room;
  return mapPlayer(room, id, (p) => ({ ...p, locked }));
}

export const canStartPicking = (room: Room) => room.phase === 'lobby' && !!room.guest?.connected;

export const canStartPlaying = (room: Room) =>
  room.phase === 'picking' && room.host.locked && !!room.guest?.locked;

export function startPicking(room: Room): Room {
  if (!canStartPicking(room)) return room;
  return { ...room, phase: 'picking' };
}

export function startPlaying(room: Room): Room {
  if (!canStartPlaying(room)) return room;
  return { ...room, phase: 'playing' };
}

export function startReveal(room: Room): Room {
  if (room.phase !== 'playing') return room;
  return { ...room, phase: 'reveal', reveal: {} };
}

export function submitPick(room: Room, id: string, characterId: string): Room {
  if (room.phase !== 'reveal') return room;
  if (id !== room.host.id && id !== room.guest?.id) return room;
  return { ...room, reveal: { ...room.reveal, [id]: characterId } };
}

export function playAgain(room: Room): Room {
  if (room.phase !== 'reveal') return room;
  const unlock = (p: Player): Player => ({ ...p, locked: false });
  return {
    ...room,
    phase: 'picking',
    round: room.round + 1,
    reveal: {},
    host: unlock(room.host),
    guest: room.guest && unlock(room.guest),
  };
}

/** After a reveal, return to the lobby (e.g. to switch category). */
export function backToLobby(room: Room): Room {
  if (room.phase !== 'reveal') return room;
  return { ...playAgain(room), phase: 'lobby' };
}

function mapPlayer(room: Room, id: string, fn: (p: Player) => Player): Room {
  if (room.host.id === id) return { ...room, host: fn(room.host) };
  if (room.guest?.id === id) return { ...room, guest: fn(room.guest) };
  return room;
}
