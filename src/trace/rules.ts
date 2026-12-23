import { z } from 'zod';
import { categories, getCategories, characterKey } from '../categories/catalog.js';
import { buildBoard } from '../game/board.js';
import { playerName } from '../game/name.js';

const direction = z.enum(['Similar to', 'Different from']);
const key = z.string().min(1).max(180);
export const requestSchema = z.strictObject({
  code: z.string().regex(/^[A-Z]{4}$/), token: z.uuidv4(),
  action: z.enum(['create','join','sync','leave','giver','size','category','start','lock','clue','guess','lobby']),
  name: playerName.optional(), value: key.optional(), direction: direction.optional(),
  round: z.int().nonnegative().optional(), turn: z.int().nonnegative().optional(),
});
export type Command = z.infer<typeof requestSchema>;
type Player = { id: string; name: string; token: string; seen: number; score: number; misses: string[] };
type Clue = { key: string; direction: z.infer<typeof direction> };
export interface Room {
  code: string;
  phase: 'lobby'|'pick'|'clue'|'guess'|'result';
  players: Player[];
  giver: string;
  series: string[];
  size: number;
  board: string[];
  answer: string;
  clues: Clue[];
  winner: string;
  round: number;
}

export class RuleError extends Error {}
function check(ok: unknown, message = 'That action is no longer available.'): asserts ok {
  if (!ok) throw new RuleError(message);
}
function seat(cmd: Command, seen: number): Player {
  check(cmd.name, 'Enter your name.');
  return { id: crypto.randomUUID(), token: cmd.token, name: cmd.name, seen, score: 0, misses: [] };
}
export function create(cmd: Command, now: number): Room {
  const host = seat(cmd, now);
  return { code: cmd.code, players: [host], phase: 'lobby', giver: host.id,
    series: [categories[0].id], size: 24, board: [], answer: '', clues: [], winner: '', round: 0 };
}
export function pool(series: string[]) {
  return getCategories(series).flatMap(c => c.characters.map(ch => characterKey(c, ch)));
}
function reset(r: Room) {
  r.phase = 'lobby';
  r.clues = [];
  r.answer = r.winner = '';
  r.board = [];
  r.players.forEach(p => p.misses = []);
}
function advance(r: Room) {
  if (r.phase === 'guess' && r.players.every(p => p.id === r.giver || p.misses.length === r.clues.length))
    r.phase = 'clue';
}
function remove(r: Room, p: Player) {
  r.players.splice(r.players.indexOf(p), 1);
  const lostGiver = p.id === r.giver;
  if (lostGiver) r.giver = r.players[0]?.id ?? '';
  if (r.players.length < 2 || (lostGiver && r.phase !== 'result') || p.id === r.winner) reset(r);
  else advance(r);
}
export function expire(r: Room, now: number) {
  for (const p of [...r.players]) if (now - p.seen >= 30_000) remove(r, p);
}
export function apply(r: Room, cmd: Command, now: number) {
  const { action, token, value = '' } = cmd;
  const me = r.players.find(p => p.token === token);
  if (action === 'join' && !me) {
    check(r.players.length < 5, 'Room full · 5/5');
    check(r.phase === 'lobby', 'Round in progress. Join after the round.');
    const p = seat(cmd, now);
    check(!r.players.some(x => x.name.toLowerCase() === p.name.toLowerCase()), 'That name is taken. Try another.');
    r.players.push(p);
    return;
  }
  check(me, 'Seat expired. Join again.');
  if (now - me.seen >= 4000 || action !== 'sync') me.seen = now;
  if (action === 'sync' || action === 'join' || action === 'create') return;
  if (action === 'leave') return remove(r, me);
  check(cmd.round === r.round);
  if (action === 'lobby') {
    check(me === r.players[0] && r.phase !== 'lobby');
    return reset(r);
  }
  if (r.phase === 'lobby' || r.phase === 'result') {
    check(me === r.players[0]);
    if (action === 'giver') {
      check(r.players.some(p => p.id === value));
      r.giver = value;
      return;
    }
    if (action === 'start') {
      check(r.players.length >= 2 && r.players.every(p => now - p.seen < 10000), 'Waiting for players.');
      reset(r);
      r.board = buildBoard(getCategories(r.series), Math.min(r.size, pool(r.series).length - 1));
      r.round++;
      r.phase = 'pick';
      return;
    }
    check(r.phase === 'lobby');
    if (action === 'category') {
      check(categories.some(c => c.id === value));
      if (r.series.includes(value)) {
        check(r.series.length > 1, 'Keep at least one series.');
        r.series = r.series.filter(s => s !== value);
      } else r.series.push(value);
      return;
    }
    check(action === 'size' && Number.isInteger(+value) && +value >= 2 && +value <= pool(categories.map(c => c.id)).length);
    r.size = +value;
    return;
  }
  check(cmd.turn === r.clues.length);
  if (action === 'lock') {
    check(r.phase === 'pick' && me.id === r.giver && r.board.includes(value));
    r.answer = value;
    r.phase = 'clue';
    return;
  }
  if (action === 'clue') {
    check(r.phase === 'clue' && me.id === r.giver && cmd.direction);
    check(value !== r.answer && pool(r.series).includes(value) && !r.clues.some(c => c.key === value));
    r.clues.push({ key: value, direction: cmd.direction });
    r.phase = 'guess';
    return;
  }
  check(action === 'guess' && r.phase === 'guess' && me.id !== r.giver);
  check(r.board.includes(value) && me.misses.length < r.clues.length && !me.misses.includes(value));
  resolveGuess(r, me.id, value === r.answer ? value : '', value);
}

// A remote referee only announces the seat that missed. The host keeps a
// placeholder for that turn, never the character from the private guess.
export function resolveGuess(r: Room, id: string, revealed: string, miss = '') {
  const me = r.players.find(p => p.id === id);
  check(me && r.phase === 'guess' && id !== r.giver && me.misses.length < r.clues.length);
  if (revealed) {
    check(r.board.includes(revealed));
    r.answer = revealed;
    r.winner = me.id;
    me.score++;
    r.phase = 'result';
    r.giver = r.players[(r.players.findIndex(p => p.id === r.giver) + 1) % r.players.length].id;
  } else {
    me.misses.push(miss);
    advance(r);
  }
}

// Local UI projection. The network protocol has a separate public projection.
export function view(r: Room, token: string, now: number) {
  const me = r.players.find(p => p.token === token)!;
  const { code, phase, giver, series, size, board, clues, winner, round } = r;
  // Copies, not the room's own arrays: the host's UI compares each view with the last one.
  return { code, phase, giver, series: [...series], size, board: [...board], clues: [...clues], winner, round, me: me.id,
    answer: phase === 'result' || giver === me.id ? r.answer : '',
    misses: [...me.misses],
    players: r.players.map(p => ({ id: p.id, name: p.name, score: p.score,
      away: now - p.seen >= 10000, missed: clues.length > 0 && p.misses.length === clues.length })),
  };
}
export type View = ReturnType<typeof view>;
