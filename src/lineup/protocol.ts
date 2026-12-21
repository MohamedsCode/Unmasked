import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';
import { playerName } from '../game/name';
import { prompts } from './prompts';
import { AWAY_MS, MAX_CARDS, MAX_PLAYERS, MIN_CARDS, type Room } from './rules';

const id = z.uuidv4();
const key = z.string().max(180).refine((k) => !!lookupCharacter(k));
const counter = z.int().nonnegative();
const time = z.number().nonnegative();
const seat = z.strictObject({
  id, name: playerName, wins: counter, playing: z.boolean(), ready: z.boolean(), away: z.boolean(),
  /** Whether this player's lineup has reached the host. */
  submitted: z.boolean(),
  score: counter.max(MAX_CARDS),
  /** Only filled in once the round is revealed. */
  order: z.array(key).max(MAX_CARDS),
});
const state = z.strictObject({
  code: z.string().regex(/^[A-Z]{4}$/), phase: z.enum(['lobby', 'rank', 'collect', 'reveal']),
  players: z.array(seat).min(1).max(MAX_PLAYERS), judge: id, next: id, round: counter,
  series: z.array(z.string().refine((s) => categories.some((c) => c.id === s))).min(1).max(categories.length),
  count: z.int().min(MIN_CARDS).max(MAX_CARDS), cards: z.array(key).max(MAX_CARDS),
  prompt: z.int().min(0).max(prompts.length - 1), used: z.array(z.int().min(0).max(prompts.length - 1)).max(prompts.length),
  started: time, collecting: time, revealAt: time, winners: z.array(id).max(MAX_PLAYERS), notice: z.string().max(120),
  /** The host's clock when this was sent, so everyone counts down and flips in step. */
  now: time,
}).refine((s) => {
  const ids = new Set(s.players.map((p) => p.id));
  return ids.size === s.players.length && ids.has(s.judge) && ids.has(s.next) &&
    new Set(s.cards).size === s.cards.length && s.winners.every((w) => ids.has(w)) &&
    (s.phase === 'reveal' || s.players.every((p) => !p.order.length));
});
export type Snapshot = z.infer<typeof state>;

export const wire = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), name: playerName, resume: z.boolean() }),
  z.strictObject({ type: z.literal('state'), room: state }),
  z.strictObject({ type: z.literal('transfer'), room: state }),
  z.strictObject({ type: z.literal('error'), message: z.string().max(120) }),
  z.strictObject({ type: z.literal('ping'), now: time.optional() }),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('ready'), round: counter, ready: z.boolean() }),
  z.strictObject({ type: z.literal('order'), round: counter, order: z.array(key).max(MAX_CARDS) }),
]);
export type Packet = z.infer<typeof wire>;

export const playerPeer = (player: string) => 'lineup-seat-' + player;
export const hostPeer = (code: string) => 'lineup-room-' + code.toLowerCase();

/** What crosses the network. Lineups stay with the host until the reveal. */
export function snapshot(r: Room, now: number): Snapshot {
  const { code, phase, judge, next, round, series, count, cards, prompt, used, started, collecting, revealAt, winners, notice } = r;
  return {
    code, phase, judge, next, round, series, count, cards, prompt, used, started, collecting, revealAt, winners, notice, now,
    players: r.players.map((p) => ({
      id: p.id, name: p.name, wins: p.wins, playing: p.playing, ready: p.ready, score: p.score,
      away: now - p.seen >= AWAY_MS, submitted: p.order.length > 0,
      order: phase === 'reveal' ? p.order : [],
    })),
  };
}

export function restore(s: Snapshot, now: number): Room {
  const { now: _, players, ...rest } = s;
  return {
    ...rest,
    players: players.map((p) => ({
      id: p.id, name: p.name, wins: p.wins, playing: p.playing, ready: p.ready, score: p.score,
      seen: now - (p.away ? AWAY_MS : 0), order: p.order,
    })),
  };
}
