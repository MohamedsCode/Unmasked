import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';
import { playerName } from '../game/name';
import { apply, pool, resolveGuess, type Room, type Command } from './rules';

const id = z.uuidv4();
const max = categories.reduce((n, c) => n + c.characters.length, 0);
const key = z.string().max(180).refine(k => !!lookupCharacter(k));
const direction = z.enum(['Similar to', 'Different from']);
const counter = z.int().nonnegative();
const stamp = { round: counter, turn: counter };
const seat = z.strictObject({
  id, name: playerName, score: counter, away: z.boolean(), count: counter.max(max),
});
const state = z.strictObject({
  code: z.string().regex(/^[A-Z]{4}$/), phase: z.enum(['lobby','pick','clue','guess','result']),
  players: z.array(seat).min(1).max(5), giver: id, round: counter,
  board: z.array(key).max(max), size: z.int().min(2).max(max),
  series: z.array(z.string().refine(s => categories.some(c => c.id === s))).min(1).max(categories.length),
  clues: z.array(z.strictObject({ key, direction })).max(max),
  answer: z.union([key,z.literal('')]), winner: z.union([id,z.literal('')]),
}).refine(s => {
  const ids = new Set(s.players.map(p => p.id));
  return ids.size === s.players.length && ids.has(s.giver) &&
    s.players.every(p => p.count <= s.clues.length) &&
    new Set(s.board).size === s.board.length &&
    (s.phase === 'lobby' || s.board.length >= 2) &&
    (s.phase === 'result' ? ids.has(s.winner) && s.board.includes(s.answer) : !s.answer && !s.winner);
});

export const wire = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), name: playerName, resume: z.boolean() }),
  z.strictObject({ type: z.literal('state'), room: state }),
  z.strictObject({ type: z.literal('error'), message: z.string().max(120) }),
  z.strictObject({ type: z.literal('ping') }),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('transfer'), room: state }),
  z.strictObject({ type: z.literal('guess'), ...stamp, value: key }),
  z.strictObject({ type: z.literal('locked'), ...stamp }),
  z.strictObject({ type: z.literal('clue'), ...stamp, value: key, direction }),
  z.strictObject({ type: z.literal('verdict'), ...stamp, player: id, reveal: z.union([key,z.literal('')]) }),
]);
export type Packet = z.infer<typeof wire>;
export type Decision = Extract<Packet,{type:'locked'|'clue'|'verdict'}>;
export type Move = Pick<Command,'action'|'value'|'direction'>;
export const playerPeer = (player: string) => 'trace-seat-' + player;
export const hostPeer = (code: string) => 'trace-room-' + code.toLowerCase();

// Only this allowlist crosses the lobby channel. Before reveal, even the
// competing host has no secret character or other players' submitted keys.
export function snapshot(room: Room, now: number): z.infer<typeof state> {
  const { code, phase, round, giver, board, clues, series, size, winner } = room;
  return { code, phase, round, giver, board, clues, series, size, winner,
    answer: phase === 'result' ? room.answer : '',
    players: room.players.map(p => ({ id: p.id, name: p.name, score: p.score,
      count: p.misses.length, away: now - p.seen >= 10000 })),
  };
}

// Seat identity comes from the PeerJS connection, never a field in a guess.
export function restore(s: z.infer<typeof state>, now: number): Room {
  return { ...s, players: s.players.map(p => ({
    id: p.id, token: p.id, name: p.name, score: p.score,
    seen: now - (p.away ? 10000 : 0), misses: Array<string>(p.count).fill(''),
  })) };
}

export function accept(room: Room, sender: string, msg: Decision) {
  if (sender !== room.giver || msg.round !== room.round || msg.turn !== room.clues.length) return false;
  if (msg.type === 'locked') {
    if (room.phase !== 'pick') return false;
    room.phase = 'clue';
  } else if (msg.type === 'clue') {
    if (room.phase !== 'clue' || !pool(room.series).includes(msg.value)) return false;
    apply(room, { code: room.code, token: sender, action: 'clue', direction: msg.direction,
      value: msg.value, round: msg.round, turn: msg.turn }, Date.now());
  } else {
    if (room.phase !== 'guess') return false;
    resolveGuess(room, msg.player, msg.reveal);
  }
  return true;
}

// Runs only on the clue giver. Reserve each seat and the winner synchronously
// before sending a verdict, including while the lobby connection is catching up.
export class Referee {
  secret = '';
  decisions: Decision[] = [];
  wrong: Record<string, string[]> = {};

  decide(r: Room, player: string, guess: Extract<Packet,{type:'guess'}>) {
    const { round, turn, value } = guess;
    const seat = r.players.find(p => p.id === player);
    if (!this.secret || r.phase !== 'guess' || round !== r.round || turn !== r.clues.length ||
        !seat || seat.id === r.giver || seat.misses.length >= turn || !r.board.includes(value) ||
        this.wrong[player]?.includes(value) ||
        this.decisions.some(d => d.type === 'verdict' && (d.player === player || d.reveal))) return;
    const reveal = this.secret === value ? value : '';
    if (!reveal) (this.wrong[player] ??= []).push(value);
    const result: Decision = { type: 'verdict', player, round, turn, reveal };
    this.decisions.push(result);
    return result;
  }

  acknowledge(r: Room) {
    this.decisions = this.decisions.filter(d => {
      if (d.round !== r.round || d.turn !== r.clues.length) return false;
      if (d.type === 'locked') return r.phase === 'pick';
      if (d.type === 'clue') return r.phase === 'clue';
      const p = r.players.find(p => p.id === d.player);
      return r.phase === 'guess' && !!p && p.misses.length < d.turn;
    });
  }
}
