/**
 * Sold game rules. Pure functions over a Room; the host's browser runs them
 * and sends everyone the public part (see protocol.ts).
 *
 * A game: everyone starts with START_BALANCE Bingus Coins. PER_PLAYER
 * characters per player come up one at a time. Everyone bids in secret at
 * the same time; the highest bid buys the character and only the winner pays.
 * A tie for the top bid gets one short sudden-death rebid between the tied
 * players, then a coin flip. Nobody bidding leaves the character unsold. There
 * are no points: at the end the players compare teams and argue it out.
 */
import { categories } from '../categories/catalog.js';
import type { Rng } from '../game/board.js';
import { draw } from './pool.js';
import { DEFAULT_PROMPT, isCustom, PROMPTS } from './prompts.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const START_BALANCE = 1_000;
/** Characters auctioned per player in the game. */
export const PER_PLAYER = 4;
/** Bidding time per character. */
export const BID_TIMES = [15_000, 20_000] as const;
/** A seat is shown as away after this long without a message, and freed (or, mid-game, marked gone) after EXPIRE_MS. */
export const AWAY_MS = 10_000;
export const EXPIRE_MS = 30_000;

/** The intro: the prompt, then everyone's budget. */
export const INTRO_MS = 3_600;
/** Each character flips face up before bidding opens. */
export const FLIP_MS = 850;
/** The last character gets a short "Final auction" before its flip. */
export const FINAL_MS = 1_400;
/** Sudden death: the tied players' rebid. */
export const TIE_MS = 5_000;
/** The bid reveal: a lead, the bids flipping one by one, the top bid lighting up, then the verdict. */
export const revealMs = (bids: number) => REVEAL_LEAD_MS + bids * BID_STEP_MS + HIGHLIGHT_MS + VERDICT_MS;
export const REVEAL_LEAD_MS = 300;
export const BID_STEP_MS = 160;
export const HIGHLIGHT_MS = 450;
export const VERDICT_MS = 1_100;

export type Mode = 'pick' | 'random' | 'custom';

export interface Settings {
  mode: Mode;
  /** The chosen preset (mode 'pick'). */
  prompt: string;
  /** The host's own prompt (mode 'custom'). */
  custom: string;
  bidMs: number;
}

export const DEFAULTS: Settings = { mode: 'pick', prompt: DEFAULT_PROMPT, custom: '', bidMs: BID_TIMES[0] };

export type Phase = 'lobby' | 'intro' | 'bid' | 'tie' | 'reveal' | 'results';

export interface Purchase {
  key: string;
  price: number;
}

export interface Player {
  id: string;
  name: string;
  seen: number;
  /** In the current game. */
  playing: boolean;
  /** Left mid-game: their team stays, they pass on the rest. */
  gone: boolean;
  balance: number;
  team: Purchase[];
  /** This auction's locked bid (null = not yet). Host only until the reveal. */
  bid: number | null;
}

/** How an auction went; public from its reveal on. */
export interface Result {
  /** 1 for the normal bids, 2 for sudden death. */
  stage: 1 | 2;
  /** The bids being revealed (stage 2: only the tied players'). 0 is a pass. */
  bids: Record<string, number>;
  /** Stage 2: the stage 1 bids. */
  first: Record<string, number>;
  /** Players tied for the top bid (stage 1: they go to sudden death unless there's a winner). */
  tied: string[];
  /** Who bought it ('' = nobody yet, or unsold). */
  winner: string;
  /** The top bid (0 = unsold). */
  price: number;
  /** The winner came from a coin flip. */
  random: boolean;
}

/** A finished auction, for the history. */
export interface Lot {
  key: string;
  winner: string;
  price: number;
  bids: Record<string, number>;
  /** Sudden-death bids, if there was a tie. */
  tie: Record<string, number>;
  random: boolean;
}

export interface Room {
  code: string;
  phase: Phase;
  players: Player[];
  series: string[];
  settings: Settings;
  /** This game's prompt (the random one once it's drawn). */
  prompt: string;
  round: number;
  /** When the current phase began (host clock). */
  at: number;
  /** The auction order. Host only: players see each character as it comes up. */
  lots: string[];
  /** Index of the current auction. */
  lot: number;
  /** Auctions in this game. */
  total: number;
  result: Result | null;
  history: Lot[];
  notice: string;
}

export class RuleError extends Error {}
export function check(ok: unknown, message = 'That action is no longer available.'): asserts ok {
  if (!ok) throw new RuleError(message);
}

export function create(code: string, id: string, name: string, now: number): Room {
  return {
    code, phase: 'lobby', players: [seat(id, name, now)], series: [categories[0].id], settings: { ...DEFAULTS }, prompt: '',
    round: 0, at: now, lots: [], lot: 0, total: 0, result: null, history: [], notice: '',
  };
}

const seat = (id: string, name: string, now: number): Player =>
  ({ id, name, seen: now, playing: false, gone: false, balance: START_BALANCE, team: [], bid: null });

export const away = (p: Player, now: number) => now - p.seen >= AWAY_MS;
export const inGame = (r: Room) => r.phase !== 'lobby' && r.phase !== 'results';
/** Players who can still bid: in the game, still here, with coins left. */
export const bidders = (r: Room) => r.players.filter((p) => p.playing && !p.gone && p.balance > 0);
/** Who's bidding right now: everyone with coins, or (sudden death) just the tied players. */
export const biddingNow = (r: Room) =>
  r.phase === 'tie' ? bidders(r).filter((p) => r.result?.tied.includes(p.id)) : r.phase === 'bid' ? bidders(r) : [];
export const isFinal = (r: Room) => r.lot === r.total - 1;
/** When bids open (after the flip) and close. */
export const opensAt = (r: Room) => (r.phase === 'bid' ? r.at + FLIP_MS + (isFinal(r) ? FINAL_MS : 0) : r.at);
export const closesAt = (r: Room) => (r.phase === 'tie' ? r.at + TIE_MS : opensAt(r) + r.settings.bidMs);
/** The characters auctioned in a game with this many players. */
export const lotsFor = (players: number) => players * PER_PLAYER;
/** The prompt shown in the lobby and the game. */
export const promptOf = (s: Settings) => (s.mode === 'custom' ? s.custom : s.mode === 'random' ? 'Random' : s.prompt);

// ---------- lobby ----------

export function join(r: Room, id: string, name: string, now: number): void {
  if (r.players.some((p) => p.id === id)) return;
  check(r.players.length < MAX_PLAYERS, `Lobby full · ${MAX_PLAYERS}/${MAX_PLAYERS}`);
  check(!inGame(r), 'Game in progress. Join after this game.');
  check(!r.players.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'That name is taken. Try another.');
  r.players.push(seat(id, name, now));
}

export function leave(r: Room, id: string): void {
  const i = r.players.findIndex((p) => p.id === id);
  if (i < 0) return;
  const p = r.players[i];
  // Mid-game, a player who leaves keeps their team (for the results) and passes from now on.
  if (inGame(r) && p.playing) {
    p.gone = true;
    p.bid = null;
    return;
  }
  r.players.splice(i, 1);
}

/**
 * The host left: the next player in line becomes host (the first seat). Mid-
 * game the old host keeps their team for the results, at the end of the list.
 * Returns false if nobody who's still here is left to host.
 */
export function dropHost(r: Room): boolean {
  const host = r.players.shift();
  if (host && inGame(r) && host.playing) {
    host.gone = true;
    host.bid = null;
    r.players.push(host);
  }
  // Players who already left go behind everyone still here.
  r.players = [...r.players.filter((p) => !p.gone), ...r.players.filter((p) => p.gone)];
  return !!r.players.length && !r.players[0].gone;
}

export function expire(r: Room, now: number): boolean {
  const gone = r.players.slice(1).filter((p) => now - p.seen >= EXPIRE_MS && !p.gone);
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

export function validSettings(s: Settings): boolean {
  return ['pick', 'random', 'custom'].includes(s.mode) && PROMPTS.includes(s.prompt) &&
    (s.custom === '' || isCustom(s.custom)) && (BID_TIMES as readonly number[]).includes(s.bidMs);
}

export function setSettings(r: Room, next: Partial<Settings>): void {
  check(r.phase === 'lobby');
  const s = { ...r.settings, ...next };
  check(validSettings(s));
  r.settings = s;
}

/** Back to the lobby: players who left go, everyone's coins and team reset. */
export function toLobby(r: Room): void {
  r.phase = 'lobby';
  r.players = r.players.filter((p) => !p.gone);
  r.prompt = '';
  r.lots = [];
  r.lot = r.total = 0;
  r.result = null;
  r.history = [];
  r.notice = '';
  for (const p of r.players) Object.assign(p, { playing: false, gone: false, balance: START_BALANCE, team: [], bid: null });
}

// ---------- a game ----------

export function start(r: Room, now: number, rng: Rng = Math.random): void {
  check(r.phase === 'lobby' || r.phase === 'results');
  const last = r.prompt;
  toLobby(r);
  check(r.players.length >= MIN_PLAYERS, `Sold needs at least ${MIN_PLAYERS} players.`);
  check(r.players.every((p) => !away(p, now)), 'Waiting for players to reconnect.');
  check(r.settings.mode !== 'custom' || isCustom(r.settings.custom), 'Type your prompt first.');
  for (const p of r.players) p.playing = true;
  r.prompt = r.settings.mode === 'custom' ? r.settings.custom
    : r.settings.mode === 'random' ? pick(PROMPTS.filter((x) => x !== last), rng) : r.settings.prompt;
  r.lots = draw(r.series, lotsFor(r.players.length), rng);
  r.total = r.lots.length;
  r.round++;
  r.phase = 'intro';
  r.at = now;
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

function openLot(r: Room, now: number) {
  r.result = null;
  r.notice = '';
  for (const p of r.players) p.bid = null;
  if (r.lot >= r.total || !bidders(r).length) {
    r.phase = 'results';
    r.at = now;
    return;
  }
  r.phase = 'bid';
  r.at = now;
}

/**
 * Lock in a bid (0 = pass). Whole coins, up to your balance, once per auction.
 * In sudden death a tied player can keep their bid or raise it.
 */
export function bid(r: Room, id: string, amount: number, lot: number, stage: number): void {
  const p = r.players.find((x) => x.id === id);
  check(p && lot === r.lot && (r.phase === 'bid' ? stage === 1 : r.phase === 'tie' && stage === 2));
  check(biddingNow(r).includes(p), 'You can’t bid on this one.');
  check(p.bid === null, 'Your bid is already locked in.');
  check(Number.isInteger(amount) && amount >= 0 && amount <= p.balance, 'Bid between 0 and your balance.');
  if (r.phase === 'tie') check(amount >= (r.result?.bids[id] ?? 0), 'Keep your bid or raise it.');
  p.bid = amount;
}

/** Bidding is over: work out who (if anyone) bought it, and reveal the bids. */
function close(r: Room, now: number, rng: Rng) {
  const stage = r.phase === 'tie' ? 2 : 1;
  const who = biddingNow(r);
  const before = stage === 2 ? r.result!.bids : {};
  const bids = Object.fromEntries(who.map((p) => [p.id, p.bid ?? before[p.id] ?? 0]));
  const price = Math.max(0, ...Object.values(bids));
  const top = price > 0 ? who.filter((p) => bids[p.id] === price) : [];
  const result: Result = { stage, bids, first: stage === 2 ? before : {}, tied: top.length > 1 ? top.map((p) => p.id) : [], winner: '', price, random: false };
  if (top.length === 1) result.winner = top[0].id;
  else if (top.length > 1) {
    // One rebid if any tied player could raise; otherwise (or after the rebid) a coin flip.
    const canRaise = stage === 1 && top.some((p) => p.balance > price);
    if (!canRaise) {
      result.winner = pick(top, rng).id;
      result.random = true;
    }
  }
  r.result = result;
  r.phase = 'reveal';
  r.at = now;
}

/** After the reveal: sudden death for a tie, otherwise settle and move on. */
function settle(r: Room, now: number) {
  const res = r.result!;
  if (res.stage === 1 && res.tied.length && !res.winner) {
    r.phase = 'tie';
    r.at = now;
    for (const p of r.players) p.bid = null;
    return;
  }
  const key = r.lots[r.lot];
  const winner = r.players.find((p) => p.id === res.winner);
  if (winner) {
    winner.balance -= res.price;
    winner.team.push({ key, price: res.price });
  }
  r.history.push({
    key, winner: winner ? winner.id : '', price: winner ? res.price : 0,
    bids: res.stage === 2 ? res.first : res.bids, tie: res.stage === 2 ? res.bids : {}, random: res.random,
  });
  r.lot++;
  openLot(r, now);
}

/** Move the game along when its time has come. Returns true if the room changed. */
export function advance(r: Room, now: number, rng: Rng = Math.random): boolean {
  switch (r.phase) {
    case 'intro':
      if (now < r.at + INTRO_MS) return false;
      openLot(r, now);
      return true;
    case 'bid':
    case 'tie': {
      // Everyone locked in (or nobody can bid): no need to wait for the timer.
      const done = biddingNow(r).every((p) => p.bid !== null) && now >= opensAt(r);
      if (!done && now < closesAt(r)) return false;
      close(r, now, rng);
      return true;
    }
    case 'reveal': {
      if (now < r.at + revealMs(Object.keys(r.result?.bids ?? {}).length)) return false;
      settle(r, now);
      return true;
    }
    default:
      return false;
  }
}

/**
 * A new host took over mid-game. The auction order left with the old host,
 * so the rest is drawn again (never repeating a character already shown) and
 * an auction that was still taking bids starts over.
 */
export function recover(r: Room, now: number, rng: Rng = Math.random): void {
  if (!inGame(r)) return;
  const shown = r.lots.slice(0, r.lot + (r.phase === 'intro' ? 0 : 1));
  r.lots = [...shown, ...draw(r.series, r.total - shown.length, rng, shown)];
  r.total = r.lots.length;
  if (r.phase === 'bid' || r.phase === 'tie') {
    // Bids went with the old host: this auction starts again.
    openLot(r, now);
    r.notice = 'The host left, so this auction starts over.';
  }
}
