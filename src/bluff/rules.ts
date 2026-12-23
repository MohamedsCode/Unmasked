/**
 * Bluff game rules. Pure functions over a Room; the host's browser runs them
 * and sends everyone the public part (see protocol.ts) plus their own role.
 *
 * A round: everyone but one player (the Bluffer) learns a secret character.
 * Players give clues in a random order, round after round, until most of them
 * are ready to vote. In voice mode they talk on their own call and the game only
 * shows the order; in text mode each player types their clue into the chat on
 * their turn, and anyone can chat in between.
 * If the Bluffer escapes the vote they win; if they're caught they get one
 * guess at the character to steal the win.
 */
import { categories, getCategories } from '../categories/catalog.js';
import type { Rng } from '../game/board.js';
import { poolFor, poolOf } from './pool.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
/** A seat is shown as away after this long without a message, and freed after EXPIRE_MS. */
export const AWAY_MS = 10_000;
export const EXPIRE_MS = 30_000;

/** "One of you is bluffing." */
export const INTRO_MS = 2_600;
/** The private reveal (the roulette or the Bluffer's card). The same length for both, so nobody can tell. */
export const REVEAL_MS = 4_000;
/** After the reveal, how long to wait for everyone's "Got it" before moving on anyway. */
export const ACK_MAX_MS = 30_000;
/** The turn order: names shuffle in, then a 3-second countdown. */
export const orderMs = (players: number) => SHUFFLE_MS + players * ORDER_STEP_MS + COUNTDOWN_MS;
export const SHUFFLE_MS = 1_500;
export const ORDER_STEP_MS = 200;
export const COUNTDOWN_MS = 3_000;
/** A tie: a short talk before the vote between the tied players. */
export const TIEBREAK_MS = 20_000;
/** The vote reveal: votes appear one by one, then the most-voted player, a pause, the verdict. */
export const tallyMs = (votes: number) => TALLY_LEAD_MS + votes * TALLY_STEP_MS + TALLY_PAUSE_MS + TALLY_VERDICT_MS;
export const TALLY_LEAD_MS = 900;
export const TALLY_STEP_MS = 280;
export const TALLY_PAUSE_MS = 1_500;
export const TALLY_VERDICT_MS = 2_200;
/** The caught Bluffer's last chance. */
export const GUESS_MS = 45_000;

export const SETTINGS = {
  mode: ['voice', 'text'],
  turnMs: [0, 15_000, 30_000, 60_000],
} as const;

export type Mode = (typeof SETTINGS.mode)[number];

/** Chat (text mode only): message length and how many are kept. */
export const CHAT_MAX = 80;
export const CHAT_KEEP = 60;

export interface Message {
  /** Picked by the sender, so a resent message is only added once. */
  id: string;
  from: string;
  text: string;
  /** Typed by the speaker on their turn. */
  clue: boolean;
}

export interface Settings {
  /** Voice: clues out loud, no turns in the game. Text: clues typed in the chat, in turn. */
  mode: Mode;
  /** The Bluffer learns the character's series. */
  hint: boolean;
  /** Per-turn time limit in text mode (0 = none). */
  turnMs: number;
}

export const DEFAULTS: Settings = { mode: 'voice', hint: true, turnMs: 0 };

export const POINTS = { win: 1, escape: 2, steal: 2 } as const;

export type Phase = 'lobby' | 'intro' | 'reveal' | 'order' | 'clues' | 'vote' | 'tiebreak' | 'tally' | 'guess' | 'results';
/** How the round ended. */
export type Outcome = '' | 'caught' | 'escaped' | 'stole' | 'missed' | 'tied';

export interface Player {
  id: string;
  name: string;
  seen: number;
  points: number;
  /** In the current round. */
  playing: boolean;
  /** Pressed "Got it" after their reveal. */
  ack: boolean;
  /** Ready to vote (can change any time during the clues). */
  ready: boolean;
  /** Who they voted for (host only until the tally). */
  vote: string;
}

export interface Room {
  code: string;
  phase: Phase;
  players: Player[];
  series: string[];
  settings: Settings;
  round: number;
  /** When the current phase began (host clock). */
  at: number;
  /** Speaking order for the first clue round; later rounds start one seat on. */
  order: string[];
  /** Index of the current clue turn, across all rounds. */
  turn: number;
  turnAt: number;
  /** 1 for the first vote, 2 for the vote between tied players. */
  stage: number;
  /** Who can be voted for (empty = everyone). */
  candidates: string[];
  /** The tally of the last vote (public from the tally on). */
  votes: Record<string, string>;
  accused: string;
  // Secrets: the host's browser holds these; others see them only at the results.
  secret: string;
  bluffer: string;
  guessed: string;
  outcome: Outcome;
  /** Characters already used this session, so none repeat until the pool runs out. */
  used: string[];
  lastBluffer: string;
  lastFirst: string;
  notice: string;
  /** This round's chat (text mode). */
  chat: Message[];
}

export class RuleError extends Error {}
export function check(ok: unknown, message = 'That action is no longer available.'): asserts ok {
  if (!ok) throw new RuleError(message);
}

export function create(code: string, id: string, name: string, now: number): Room {
  return {
    code, phase: 'lobby', players: [seat(id, name, now)], series: [categories[0].id], settings: { ...DEFAULTS },
    round: 0, at: now, order: [], turn: 0, turnAt: 0, stage: 1, candidates: [], votes: {}, accused: '',
    secret: '', bluffer: '', guessed: '', outcome: '', used: [], lastBluffer: '', lastFirst: '', notice: '', chat: [],
  };
}

const seat = (id: string, name: string, now: number): Player =>
  ({ id, name, seen: now, points: 0, playing: false, ack: false, ready: false, vote: '' });

export const away = (p: Player, now: number) => now - p.seen >= AWAY_MS;
export const playing = (r: Room) => r.players.filter((p) => p.playing);
/** Players who count for "everyone": in the round and connected. */
const present = (r: Room, now: number) => playing(r).filter((p) => !away(p, now));
/** Ready-to-vote players needed to start the vote: a majority of those in the round. */
export const neededToVote = (r: Room) => Math.floor(playing(r).length / 2) + 1;
/** Who speaks on turn `t`: each clue round starts one seat further along. */
export function speaker(r: Room, t = r.turn): string {
  const n = r.order.length;
  if (!n) return '';
  const round = Math.floor(t / n);
  return r.order[(t + round) % n];
}

// ---------- lobby ----------

export function join(r: Room, id: string, name: string, now: number): void {
  if (r.players.some((p) => p.id === id)) return;
  check(r.players.length < MAX_PLAYERS, `Lobby full · ${MAX_PLAYERS}/${MAX_PLAYERS}`);
  check(r.phase === 'lobby' || r.phase === 'results', 'Round in progress. Join after the round.');
  check(!r.players.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'That name is taken. Try another.');
  r.players.push(seat(id, name, now));
}

export function leave(r: Room, id: string): void {
  const i = r.players.findIndex((p) => p.id === id);
  if (i < 0) return;
  const was = r.players[i];
  r.players.splice(i, 1);
  // Someone leaving mid-round changes who's who, so the round ends with no points.
  if (was.playing && r.phase !== 'lobby' && r.phase !== 'results') {
    toLobby(r, false);
    r.notice = `${was.name} left, so the round was cancelled.`;
  }
}

export function expire(r: Room, now: number): boolean {
  const gone = r.players.slice(1).filter((p) => now - p.seen >= EXPIRE_MS);
  for (const p of gone) leave(r, p.id);
  return gone.length > 0;
}

export function toggleSeries(r: Room, id: string): void {
  check(r.phase === 'lobby');
  check(categories.some((c) => c.id === id));
  if (r.series.includes(id)) {
    check(r.series.length > 1, 'Keep at least one series.');
    r.series = r.series.filter((s) => s !== id);
  } else r.series.push(id);
}

export function setSettings(r: Room, next: Partial<Settings>): void {
  check(r.phase === 'lobby');
  const s = { ...r.settings, ...next };
  check((SETTINGS.mode as readonly string[]).includes(s.mode) && (SETTINGS.turnMs as readonly number[]).includes(s.turnMs) &&
    typeof s.hint === 'boolean');
  r.settings = { mode: s.mode, hint: s.hint, turnMs: s.turnMs };
}

/** Back to the lobby. `reset` also clears points (End game). */
export function toLobby(r: Room, reset: boolean): void {
  r.phase = 'lobby';
  r.order = [];
  r.turn = r.turnAt = 0;
  r.stage = 1;
  r.candidates = [];
  r.votes = {};
  r.accused = r.secret = r.bluffer = r.guessed = r.outcome = '';
  r.notice = '';
  r.chat = [];
  for (const p of r.players) Object.assign(p, { playing: false, ack: false, ready: false, vote: '' }, reset ? { points: 0 } : {});
}

// ---------- a round ----------

export function start(r: Room, now: number, rng: Rng = Math.random): void {
  check(r.phase === 'lobby' || r.phase === 'results');
  check(r.players.length >= MIN_PLAYERS, `Bluff needs at least ${MIN_PLAYERS} players.`);
  check(r.players.every((p) => !away(p, now)), 'Waiting for players to reconnect.');
  toLobby(r, false);
  for (const p of r.players) p.playing = true;
  const ids = r.players.map((p) => p.id);
  r.secret = pickSecret(r, rng);
  r.bluffer = pickAvoiding(ids, r.lastBluffer, rng);
  r.order = shuffle(ids, rng);
  // Anyone can go first, the Bluffer included; just not the same player twice running.
  if (r.order[0] === r.lastFirst && r.order.length > 1) {
    const j = 1 + Math.floor(rng() * (r.order.length - 1));
    [r.order[0], r.order[j]] = [r.order[j], r.order[0]];
  }
  r.lastBluffer = r.bluffer;
  r.lastFirst = r.order[0];
  r.round++;
  r.phase = 'intro';
  r.at = now;
}

/** A series picked evenly, then one of its characters not used yet this session. */
export function pickSecret(r: Room, rng: Rng = Math.random): string {
  const cats = getCategories(r.series);
  const fresh = (cat: (typeof cats)[number]) => poolOf(cat).filter((k) => !r.used.includes(k));
  let open = cats.filter((c) => fresh(c).length);
  if (!open.length) {
    // Every character has come up: start the cycle again.
    r.used = r.used.filter((k) => !cats.some((c) => k.startsWith(c.id + ':')));
    open = cats;
  }
  const cat = open[Math.floor(rng() * open.length)];
  const options = fresh(cat);
  const key = options[Math.floor(rng() * options.length)];
  r.used.push(key);
  return key;
}

function pickAvoiding(ids: string[], last: string, rng: Rng): string {
  const options = ids.length > 1 ? ids.filter((id) => id !== last) : ids;
  return options[Math.floor(rng() * options.length)];
}

export function acknowledge(r: Room, id: string): void {
  const p = r.players.find((x) => x.id === id);
  check(p && p.playing && (r.phase === 'reveal' || r.phase === 'intro'));
  p.ack = true;
}

/** Text mode: the host skips the speaker's turn (e.g. someone away). */
export function endTurn(r: Room, by: string, turn: number, now: number): void {
  check(r.settings.mode === 'text' && r.phase === 'clues' && turn === r.turn);
  check(by === speaker(r) || by === r.players[0].id, 'It isn’t your turn.');
  nextTurn(r, now);
}

/** Clue turns have no end: they go round until enough players are ready to vote. */
function nextTurn(r: Room, now: number) {
  r.turn++;
  r.turnAt = now;
}

/** Plain, visible text for the chat: no control or invisible characters, no tags. */
export const cleanChat = (text: string) => text.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);

/**
 * Text mode: a chat message. On their turn, the speaker's message is their clue
 * and the turn moves on; anyone else's is just chat.
 */
export function say(r: Room, from: string, id: string, text: string, now: number): void {
  const p = r.players.find((x) => x.id === from);
  check(p && p.playing && r.settings.mode === 'text' && (r.phase === 'clues' || r.phase === 'tiebreak'));
  if (r.chat.some((m) => m.id === id)) return;
  const clean = cleanChat(text);
  check(clean, 'Type a message first.');
  const clue = r.phase === 'clues' && from === speaker(r);
  r.chat.push({ id, from, text: clean, clue });
  if (r.chat.length > CHAT_KEEP) r.chat.splice(0, r.chat.length - CHAT_KEEP);
  if (clue) nextTurn(r, now);
}

export function setReady(r: Room, id: string, ready: boolean): void {
  const p = r.players.find((x) => x.id === id);
  check(p && p.playing && r.phase === 'clues');
  p.ready = ready;
}

/** The host starts the vote without waiting for everyone to be ready. */
export function callVote(r: Room, by: string, now: number): void {
  check(r.phase === 'clues' && by === r.players[0].id);
  openVote(r, now);
}

function openVote(r: Room, now: number) {
  r.phase = 'vote';
  r.at = now;
  r.votes = {};
  for (const p of r.players) p.vote = '';
}

export function vote(r: Room, id: string, target: string, stage: number): void {
  const p = r.players.find((x) => x.id === id);
  check(p && p.playing && r.phase === 'vote' && stage === r.stage && !p.vote);
  check(target !== id, 'You can’t vote for yourself.');
  check(playing(r).some((x) => x.id === target));
  check(!r.candidates.length || r.candidates.includes(target), 'Vote for one of the tied players.');
  p.vote = target;
}

export function guess(r: Room, id: string, key: string): void {
  check(r.phase === 'guess' && id === r.bluffer && !r.guessed);
  check(poolFor(r.series).includes(key), 'Pick one of the characters in play.');
  r.guessed = key;
  finish(r, key === r.secret ? 'stole' : 'missed');
}

/** Count the votes and move on to the tally. */
function count(r: Room, now: number) {
  const voters = playing(r).filter((p) => p.vote);
  r.votes = Object.fromEntries(voters.map((p) => [p.id, p.vote]));
  const tally = new Map<string, number>();
  for (const p of voters) tally.set(p.vote, (tally.get(p.vote) ?? 0) + 1);
  const most = Math.max(0, ...tally.values());
  const top = [...tally].filter(([, n]) => n === most).map(([id]) => id);
  r.accused = top.length === 1 ? top[0] : '';
  r.candidates = top.length > 1 ? top : [];
  r.phase = 'tally';
  r.at = now;
}

function finish(r: Room, outcome: Exclude<Outcome, ''>) {
  r.outcome = outcome;
  r.phase = 'results';
  const bluffer = r.players.find((p) => p.id === r.bluffer);
  if (outcome === 'caught' || outcome === 'missed') {
    for (const p of playing(r)) if (p.id !== r.bluffer) p.points += POINTS.win;
  } else if (bluffer) bluffer.points += outcome === 'stole' ? POINTS.steal : POINTS.escape;
}

/** Whether the accused player is the Bluffer (public once the tally starts). */
export const caught = (r: Room) => !!r.accused && r.accused === r.bluffer;

/** Who won: the players or the Bluffer. */
export const blufferWon = (o: Outcome) => o === 'escaped' || o === 'stole' || o === 'tied';

/**
 * Move the round along when its time has come. Returns true if the room changed.
 */
export function advance(r: Room, now: number): boolean {
  const here = present(r, now);
  switch (r.phase) {
    case 'intro':
      if (now < r.at + INTRO_MS) return false;
      r.phase = 'reveal';
      r.at = now;
      return true;
    case 'reveal': {
      const shown = now >= r.at + REVEAL_MS;
      if (!(shown && here.every((p) => p.ack)) && now < r.at + REVEAL_MS + ACK_MAX_MS) return false;
      r.phase = 'order';
      r.at = now;
      return true;
    }
    case 'order':
      if (now < r.at + orderMs(r.order.length)) return false;
      r.phase = 'clues';
      r.turn = 0;
      r.turnAt = now;
      return true;
    case 'clues': {
      if (playing(r).filter((p) => p.ready).length >= neededToVote(r)) {
        openVote(r, now);
        return true;
      }
      // Voice mode has no turns in the game: players keep their own order out loud.
      if (r.settings.mode === 'voice') return false;
      const timedOut = r.settings.turnMs > 0 && now >= r.turnAt + r.settings.turnMs;
      // Someone who's away can't take their turn: move past them after the away delay.
      const gone = r.players.find((p) => p.id === speaker(r));
      if (!timedOut && !(gone && away(gone, now) && now >= r.turnAt + AWAY_MS)) return false;
      nextTurn(r, now);
      return true;
    }
    case 'vote':
      if (!here.length || !here.every((p) => p.vote)) return false;
      count(r, now);
      return true;
    case 'tally':
      if (now < r.at + tallyMs(Object.keys(r.votes).length)) return false;
      if (!r.accused) {
        // First tie: talk it over, then vote between the tied players. A second tie: the Bluffer escapes.
        if (r.stage === 1) {
          r.phase = 'tiebreak';
          r.at = now;
          r.stage = 2;
        } else finish(r, 'tied');
        return true;
      }
      // A caught Bluffer always gets one guess at the character to steal the win.
      if (!caught(r)) finish(r, 'escaped');
      else {
        r.phase = 'guess';
        r.at = now;
      }
      return true;
    case 'tiebreak':
      if (now < r.at + TIEBREAK_MS) return false;
      openVote(r, now);
      return true;
    case 'guess':
      if (now < r.at + GUESS_MS) return false;
      finish(r, 'missed');
      return true;
    default:
      return false;
  }
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
