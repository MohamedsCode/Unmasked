/**
 * What crosses the network in Sold. Everyone gets the public room state.
 * Bids stay secret: while bidding, the state only says who has locked in (a
 * pass looks the same as a bid), and the amounts appear together at the
 * reveal. The auction order never leaves the host; each character appears
 * only when its auction starts.
 */
import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';
import { playerName } from '../game/name';
import { PROMPTS, isCustom } from './prompts';
import { AWAY_MS, BID_TIMES, MAX_PLAYERS, PER_PLAYER, START_BALANCE, type Room } from './rules';

const id = z.uuidv4();
const key = z.string().max(180).refine((k) => !!lookupCharacter(k));
const counter = z.int().nonnegative();
const time = z.number().nonnegative();
const coins = z.int().min(0).max(START_BALANCE);
const seriesId = z.string().refine((s) => categories.some((c) => c.id === s));
const bids = z.record(id, coins);
const maxLots = MAX_PLAYERS * PER_PLAYER;

const purchase = z.strictObject({ key, price: coins });
const seat = z.strictObject({
  id, name: playerName, away: z.boolean(), playing: z.boolean(), gone: z.boolean(),
  balance: coins, team: z.array(purchase).max(maxLots), locked: z.boolean(),
});
const settings = z.strictObject({
  mode: z.enum(['pick', 'random', 'custom']),
  prompt: z.string().refine((p) => PROMPTS.includes(p)),
  custom: z.string().max(400).refine((c) => c === '' || isCustom(c)),
  bidMs: z.number().refine((n) => (BID_TIMES as readonly number[]).includes(n)),
});
const result = z.strictObject({
  stage: z.union([z.literal(1), z.literal(2)]), bids, first: bids, tied: z.array(id).max(MAX_PLAYERS),
  winner: z.union([id, z.literal('')]), price: coins, random: z.boolean(),
});
const lot = z.strictObject({ key, winner: z.union([id, z.literal('')]), price: coins, bids, tie: bids, random: z.boolean() });
const phase = z.enum(['lobby', 'intro', 'bid', 'tie', 'reveal', 'results']);
const state = z.strictObject({
  code: z.string().regex(/^[A-Z]{4}$/), phase, players: z.array(seat).min(1).max(MAX_PLAYERS),
  series: z.array(seriesId).min(1).max(categories.length), settings,
  prompt: z.string().max(400).refine((p) => p === '' || PROMPTS.includes(p) || isCustom(p)),
  round: counter, at: time, lot: counter, total: z.int().min(0).max(maxLots),
  /** The character up for auction (only while it's on screen). */
  key: z.union([key, z.literal('')]),
  result: result.nullable(), history: z.array(lot).max(maxLots), notice: z.string().max(120),
  /** The host's clock when this was sent, so timers and animations run in step. */
  now: time,
}).refine((s) => new Set(s.players.map((p) => p.id)).size === s.players.length);
export type Snapshot = z.infer<typeof state>;

export const wire = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), name: playerName, resume: z.boolean() }),
  z.strictObject({ type: z.literal('state'), room: state }),
  z.strictObject({ type: z.literal('transfer'), room: state }),
  z.strictObject({ type: z.literal('error'), message: z.string().max(120) }),
  z.strictObject({ type: z.literal('ping'), now: time.optional() }),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('bid'), round: counter, lot: counter, stage: z.int().min(1).max(2), amount: coins }),
]);
export type Packet = z.infer<typeof wire>;

export const playerPeer = (player: string) => 'sold-seat-' + player;
export const hostPeer = (code: string) => 'sold-room-' + code.toLowerCase();

const bidding = (r: Room) => r.phase === 'bid' || r.phase === 'tie';

/** The public state: no bid amounts until the reveal, no upcoming characters. */
export function snapshot(r: Room, now: number): Snapshot {
  return {
    code: r.code, phase: r.phase, series: r.series, settings: r.settings, prompt: r.prompt, round: r.round, at: r.at,
    lot: r.lot, total: r.total, notice: r.notice, history: r.history, now,
    key: r.phase === 'bid' || r.phase === 'tie' || r.phase === 'reveal' ? r.lots[r.lot] ?? '' : '',
    // While bidding, only the tie (the last reveal) is public; the new bids aren't.
    result: r.phase === 'reveal' || r.phase === 'tie' ? r.result : null,
    players: r.players.map((p) => ({
      id: p.id, name: p.name, away: now - p.seen >= AWAY_MS, playing: p.playing, gone: p.gone,
      balance: p.balance, team: p.team, locked: bidding(r) && p.bid !== null,
    })),
  };
}

/**
 * Rebuild a room from the public state (for a guest who becomes host, or a
 * refresh). Unrevealed bids and the rest of the auction order aren't in it;
 * rules.recover() redraws the order.
 */
export function restore(s: Snapshot, now: number): Room {
  return {
    code: s.code, phase: s.phase, series: s.series, settings: s.settings, prompt: s.prompt, round: s.round, at: s.at,
    lot: s.lot, total: s.total, result: s.result, history: s.history, notice: s.notice,
    lots: [...s.history.map((h) => h.key), ...(s.key ? [s.key] : [])],
    players: s.players.map((p) => ({
      id: p.id, name: p.name, playing: p.playing, gone: p.gone, balance: p.balance, team: p.team, bid: null,
      seen: now - (p.away ? AWAY_MS : 0),
    })),
  };
}
