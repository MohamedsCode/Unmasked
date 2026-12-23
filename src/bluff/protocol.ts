/**
 * What crosses the network in Bluff. Everyone gets the public room state;
 * each player separately gets their own role (the secret character, or that
 * they're the Bluffer). The secret, the Bluffer and the votes stay out of the
 * public state until the round reaches the point where everyone may see them.
 */
import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';
import { playerName } from '../game/name';
import { AWAY_MS, CHAT_KEEP, CHAT_MAX, cleanChat, MAX_PLAYERS, SETTINGS, type Room } from './rules';

const id = z.uuidv4();
const key = z.string().max(180).refine((k) => !!lookupCharacter(k));
const counter = z.int().nonnegative();
const time = z.number().nonnegative();
const seriesId = z.string().refine((s) => categories.some((c) => c.id === s));
const oneOf = (values: readonly number[]) => z.number().refine((n) => values.includes(n));

const seat = z.strictObject({
  id, name: playerName, points: counter, playing: z.boolean(), away: z.boolean(),
  ack: z.boolean(), ready: z.boolean(), voted: z.boolean(),
});
const chatText = z.string().min(1).max(CHAT_MAX).refine((t) => cleanChat(t) === t);
const message = z.strictObject({ id, from: id, text: chatText, clue: z.boolean() });
const settings = z.strictObject({
  mode: z.enum(SETTINGS.mode), hint: z.boolean(), turnMs: oneOf(SETTINGS.turnMs),
});
const phase = z.enum(['lobby', 'intro', 'reveal', 'order', 'clues', 'vote', 'tiebreak', 'tally', 'guess', 'results']);
const state = z.strictObject({
  code: z.string().regex(/^[A-Z]{4}$/), phase, players: z.array(seat).min(1).max(MAX_PLAYERS),
  series: z.array(seriesId).min(1).max(categories.length), settings, round: counter, at: time,
  order: z.array(id).max(MAX_PLAYERS), turn: counter, turnAt: time, stage: z.int().min(1).max(2),
  candidates: z.array(id).max(MAX_PLAYERS), notice: z.string().max(120), chat: z.array(message).max(CHAT_KEEP),
  // From the tally on: the votes, who was accused and whether they were the Bluffer.
  votes: z.record(id, id), accused: z.union([id, z.literal('')]), caught: z.boolean(),
  // At the results: everything.
  secret: z.union([key, z.literal('')]), bluffer: z.union([id, z.literal('')]), guessed: z.union([key, z.literal('')]),
  outcome: z.enum(['', 'caught', 'escaped', 'stole', 'missed', 'tied']),
  /** The host's clock when this was sent, so timers and animations run in step. */
  now: time,
}).refine((s) => {
  const ids = new Set(s.players.map((p) => p.id));
  return ids.size === s.players.length && s.order.every((p) => ids.has(p));
});
export type Snapshot = z.infer<typeof state>;

/** A player's own role for a round. The Bluffer gets no character, only (maybe) its series. */
const role = z.strictObject({ round: counter, bluffer: z.boolean(), secret: z.union([key, z.literal('')]), hint: z.union([seriesId, z.literal('')]) });
export type Role = z.infer<typeof role>;

export const wire = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('join'), name: playerName, resume: z.boolean() }),
  z.strictObject({ type: z.literal('state'), room: state }),
  z.strictObject({ type: z.literal('transfer'), room: state }),
  z.strictObject({ type: z.literal('role'), role }),
  z.strictObject({ type: z.literal('error'), message: z.string().max(120) }),
  z.strictObject({ type: z.literal('ping'), now: time.optional() }),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('ack'), round: counter }),
  z.strictObject({ type: z.literal('done'), round: counter, turn: counter }),
  z.strictObject({ type: z.literal('ready'), round: counter, ready: z.boolean() }),
  z.strictObject({ type: z.literal('vote'), round: counter, stage: z.int().min(1).max(2), target: id }),
  z.strictObject({ type: z.literal('guess'), round: counter, key }),
  z.strictObject({ type: z.literal('say'), round: counter, id, text: z.string().max(CHAT_MAX * 2) }),
]);
export type Packet = z.infer<typeof wire>;

export const playerPeer = (player: string) => 'bluff-seat-' + player;
export const hostPeer = (code: string) => 'bluff-room-' + code.toLowerCase();

const shows = (phase: Room['phase'], from: Room['phase'][]) => from.includes(phase);

/** The public state: secrets only once the round has reached them. */
export function snapshot(r: Room, now: number): Snapshot {
  const tallied = shows(r.phase, ['tally', 'tiebreak', 'guess', 'results']);
  const over = r.phase === 'results';
  return {
    code: r.code, phase: r.phase, series: r.series, settings: r.settings, round: r.round, at: r.at, order: r.order,
    turn: r.turn, turnAt: r.turnAt, stage: r.stage, candidates: r.candidates, notice: r.notice, chat: r.chat,
    votes: tallied ? r.votes : {}, accused: tallied ? r.accused : '', caught: tallied && !!r.accused && r.accused === r.bluffer,
    secret: over ? r.secret : '', bluffer: over ? r.bluffer : '', guessed: over ? r.guessed : '', outcome: over ? r.outcome : '',
    now,
    players: r.players.map((p) => ({
      id: p.id, name: p.name, points: p.points, playing: p.playing, away: now - p.seen >= AWAY_MS,
      ack: p.ack, ready: p.ready, voted: !!p.vote,
    })),
  };
}

/** Rebuild a room from the public state (for a guest who becomes host, or a refresh). */
export function restore(s: Snapshot, now: number, mine?: Role): Room {
  return {
    code: s.code, phase: s.phase, series: s.series, settings: s.settings, round: s.round, at: s.at, order: s.order,
    turn: s.turn, turnAt: s.turnAt, stage: s.stage, candidates: s.candidates, notice: s.notice, chat: s.chat,
    votes: s.votes, accused: s.accused, secret: s.secret || (mine && !mine.bluffer ? mine.secret : ''),
    bluffer: s.bluffer, guessed: s.guessed, outcome: s.outcome, used: [], lastBluffer: '', lastFirst: '',
    players: s.players.map((p) => ({
      id: p.id, name: p.name, points: p.points, playing: p.playing, ack: p.ack, ready: p.ready, vote: '',
      seen: now - (p.away ? AWAY_MS : 0),
    })),
  };
}

/** A player's role this round, built by the host. */
export function roleFor(r: Room, id: string): Role {
  const bluffer = id === r.bluffer;
  return {
    round: r.round, bluffer, secret: bluffer ? '' : r.secret,
    hint: bluffer && r.settings.hint ? r.secret.split(':')[0] : '',
  };
}
