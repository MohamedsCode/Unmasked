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
  /** Categories in play (at least one). */
  categoryIds: string[];
  /** Total characters on the board, spread evenly over the categories (capped at what they hold). null = all. */
  limit: number | null;
  /** Character keys ("jjk:gojo") on this round's board. Chosen by the host when picking starts. */
  board: string[];
  phase: Phase;
  /** Bumped on every new round so clients can drop stale picks and boards. */
  round: number;
  host: Player;
  guest: Player | null;
  /** playerId -> character key, filled in only during the reveal phase. */
  reveal: Record<string, string>;
  /** Rounds won per playerId, kept across rounds for as long as the same two people play. */
  score: Record<string, number>;
  /** Who guessed right this round (reveal phase only); null until someone marks it. */
  winner: string | null;
}

/** New lobbies start with this many characters, however many categories are on. */
export const DEFAULT_LIMIT = 50;

const player = (id: string, name: string, connected: boolean): Player => ({
  id,
  name,
  locked: false,
  connected,
});

export function createRoom(code: string, hostId: string, hostName: string, categoryIds: string[]): Room {
  return {
    code,
    categoryIds,
    limit: DEFAULT_LIMIT,
    board: [],
    phase: 'lobby',
    round: 1,
    host: player(hostId, hostName, true),
    guest: null,
    reveal: {},
    score: {},
    winner: null,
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
  // Someone new takes the seat: a new match, so the score starts over.
  return { ok: true, room: { ...room, guest: player(id, name, true), score: {}, winner: null } };
}

export function removeGuest(room: Room): Room {
  return {
    ...room,
    guest: null,
    phase: 'lobby',
    round: room.round + 1,
    board: [],
    reveal: {},
    score: {},
    winner: null,
    host: { ...room.host, locked: false },
  };
}

export function setConnected(room: Room, id: string, connected: boolean): Room {
  return mapPlayer(room, id, (p) => ({ ...p, connected }));
}

/** Turn a category on or off. The last remaining category cannot be turned off. */
export function toggleCategory(room: Room, categoryId: string): Room {
  if (room.phase !== 'lobby') return room;
  const on = room.categoryIds.includes(categoryId);
  if (on && room.categoryIds.length === 1) return room;
  const categoryIds = on ? room.categoryIds.filter((id) => id !== categoryId) : [...room.categoryIds, categoryId];
  return { ...room, categoryIds };
}

export function setLimit(room: Room, limit: number | null): Room {
  if (room.phase !== 'lobby') return room;
  return { ...room, limit: limit === null ? null : Math.max(1, Math.floor(limit)) };
}

export function setLocked(room: Room, id: string, locked: boolean): Room {
  if (room.phase !== 'picking') return room;
  return mapPlayer(room, id, (p) => ({ ...p, locked }));
}

export const canStartPicking = (room: Room) => room.phase === 'lobby' && !!room.guest?.connected;

export const canStartPlaying = (room: Room) =>
  room.phase === 'picking' && room.host.locked && !!room.guest?.locked;

export function startPicking(room: Room, board: string[]): Room {
  if (!canStartPicking(room) || board.length === 0) return room;
  return { ...room, phase: 'picking', board };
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

/** New round with a freshly drawn board. */
export function playAgain(room: Room, board: string[]): Room {
  if (room.phase !== 'reveal' || board.length === 0) return room;
  const unlock = (p: Player): Player => ({ ...p, locked: false });
  return {
    ...room,
    phase: 'picking',
    round: room.round + 1,
    board,
    reveal: {},
    winner: null,
    host: unlock(room.host),
    guest: room.guest && unlock(room.guest),
  };
}

/**
 * Mark who guessed right this round (+1 to their score). Marking the same
 * player again clears it; marking the other player moves the point over.
 */
export function setWinner(room: Room, playerId: string | null): Room {
  if (room.phase !== 'reveal') return room;
  if (playerId !== null && playerId !== room.host.id && playerId !== room.guest?.id) return room;
  const score = { ...room.score };
  if (room.winner) score[room.winner] = Math.max(0, (score[room.winner] ?? 0) - 1);
  const winner = playerId === room.winner ? null : playerId;
  if (winner) score[winner] = (score[winner] ?? 0) + 1;
  return { ...room, score, winner };
}

/** After a reveal, return to the lobby (e.g. to switch category). */
export function backToLobby(room: Room): Room {
  if (room.phase !== 'reveal') return room;
  return { ...playAgain(room, room.board), phase: 'lobby', board: [] };
}

function mapPlayer(room: Room, id: string, fn: (p: Player) => Player): Room {
  if (room.host.id === id) return { ...room, host: fn(room.host) };
  if (room.guest?.id === id) return { ...room, guest: fn(room.guest) };
  return room;
}
