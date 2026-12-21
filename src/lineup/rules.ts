/**
 * Lineup game rules. Pure functions over a Room; the host's browser runs them
 * and sends the result to everyone else (see client.ts).
 *
 * A round: everyone gets the same word and cards. The Judge starts ordering
 * first, with a JUDGE_HEADSTART_MS head start; the guessers then get RANK_MS,
 * and everyone's time ends together. Then the host collects every lineup and
 * reveals them all at once. A guesser scores
 * one point per card in the same slot as the Judge's.
 */
import { getCategories, categories } from '../categories/catalog.js';
import { buildBoard, type Rng } from '../game/board.js';
import { prompts, type Prompt } from './prompts.js';

export const RANK_MS = 120_000;
/**
 * The intro before each round (the word reveal, see ui/lineup.ts). The round's
 * clock starts when it ends, so nobody loses ranking time to it.
 */
export const INTRO_MS = 5_200;
/** The Judge starts ordering this long before the guessers. Everyone finishes together. */
export const JUDGE_HEADSTART_MS = 30_000;
/** Slack for a submit that was sent right at a deadline. */
export const GRACE_MS = 3_000;
/** How long the host waits for lineups before revealing without the missing ones. */
export const COLLECT_MS = 6_000;
/** The reveal, from the cards appearing to the last one landing, never takes longer than this. */
export const REVEAL_MAX_MS = 5_000;
/** Pause before the first flip, so every screen has the lineups in time. */
export const REVEAL_DELAY_MS = 400;
/** One card's flip. The next card starts before this one lands (see flipGap). Matches lineup.css. */
export const FLIP_ANIM_MS = 560;
/** Time between one slot starting to flip and the next. */
export const flipGap = (n: number) =>
  Math.min(380, Math.floor((REVEAL_MAX_MS - REVEAL_DELAY_MS - FLIP_ANIM_MS) / Math.max(1, n - 1)));
/** When the last card lands (host clock). */
export const revealEnd = (revealAt: number, n: number) => revealAt + (n - 1) * flipGap(n) + FLIP_ANIM_MS;
export const MIN_CARDS = 6;
export const MAX_CARDS = 10;
/** The Judge plus up to three guessers. */
export const MAX_PLAYERS = 4;
/** A seat is shown as away after this long without a message. */
export const AWAY_MS = 10_000;
/** A seat is freed after this long without a message. */
export const EXPIRE_MS = 30_000;

/**
 * Always ordered at the flattering end of the word ("best"), by every player.
 * They can't be moved. They're dealt like any other character, but at most
 * MAX_PROTECTED of them appear in one round.
 */
export const PROTECTED = ['jjk:yuta', 'jjk:sukuna', 'csm:yoru'] as const;
export const MAX_PROTECTED = 1;

export type Phase = 'lobby' | 'rank' | 'collect' | 'reveal';

export interface Player {
  id: string;
  name: string;
  seen: number;
  wins: number;
  /** Took part in the current round. */
  playing: boolean;
  ready: boolean;
  /** Submitted lineup (host only until the reveal). Empty = none. */
  order: string[];
  score: number;
}

export interface Room {
  code: string;
  phase: Phase;
  players: Player[];
  /** Judge of the current (or last) round. */
  judge: string;
  /** Judge of the next round. */
  next: string;
  round: number;
  series: string[];
  count: number;
  cards: string[];
  prompt: number;
  /** Prompts already used in this cycle, so no word repeats until all are used. */
  used: number[];
  /** Host-clock times. */
  started: number;
  collecting: number;
  revealAt: number;
  winners: string[];
  /** Why the last round ended early, if it did. */
  notice: string;
}

export class RuleError extends Error {}
export function check(ok: unknown, message = 'That action is no longer available.'): asserts ok {
  if (!ok) throw new RuleError(message);
}

export function create(code: string, id: string, name: string, now: number): Room {
  return {
    code, phase: 'lobby', judge: id, next: id, round: 0,
    players: [seat(id, name, now)],
    series: [categories[0].id], count: 8, cards: [], prompt: 0, used: [],
    started: 0, collecting: 0, revealAt: 0, winners: [], notice: '',
  };
}

function seat(id: string, name: string, now: number): Player {
  return { id, name, seen: now, wins: 0, playing: false, ready: false, order: [], score: 0 };
}

export const host = (r: Room) => r.players[0];
export const prompt = (r: Room): Prompt => prompts[r.prompt];
/** `started` is when the Judge's clock starts; the guessers' starts after the head start. */
export const guesserStart = (r: Pick<Room, 'started'>) => r.started + JUDGE_HEADSTART_MS;
export const startFor = (r: Pick<Room, 'started' | 'judge'>, id: string) => (id === r.judge ? r.started : guesserStart(r));
/** One deadline for everyone. */
export const deadline = (r: Pick<Room, 'started'>) => guesserStart(r) + RANK_MS;
export const away = (p: Player, now: number) => now - p.seen >= AWAY_MS;
/** Characters the chosen series hold. */
export const poolSize = (series: string[]) => getCategories(series).reduce((n, c) => n + c.characters.length, 0);
/** Cards per round for these series: the host's pick, capped by what the series hold. */
export const cardsFor = (r: Pick<Room, 'series' | 'count'>) => Math.min(r.count, poolSize(r.series));

export function join(r: Room, id: string, name: string, now: number): void {
  if (r.players.some((p) => p.id === id)) return;
  check(r.players.length < MAX_PLAYERS, `Lobby full · ${MAX_PLAYERS}/${MAX_PLAYERS}`);
  check(r.phase === 'lobby' || r.phase === 'reveal', 'Round in progress. Join after the round.');
  check(!r.players.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'That name is taken. Try another.');
  r.players.push(seat(id, name, now));
}

export function leave(r: Room, id: string): void {
  const i = r.players.findIndex((p) => p.id === id);
  if (i < 0) return;
  r.players.splice(i, 1);
  if (!r.players.length) return;
  const first = r.players[0].id;
  if (r.next === id) r.next = r.players[i % r.players.length].id;
  const inRound = r.phase === 'rank' || r.phase === 'collect';
  if (inRound && (id === r.judge || r.players.filter((p) => p.playing).length < 2)) {
    cancel(r, id === r.judge ? 'The Judge left, so the round was cancelled.' : 'Not enough players left, so the round was cancelled.');
  }
  if (!r.players.some((p) => p.id === r.judge)) r.judge = first;
  if (r.players.length < 2 && r.phase === 'reveal') r.phase = 'lobby';
}

export function expire(r: Room, now: number): boolean {
  const gone = r.players.slice(1).filter((p) => now - p.seen >= EXPIRE_MS);
  for (const p of gone) leave(r, p.id);
  return gone.length > 0;
}

function cancel(r: Room, notice: string) {
  r.phase = 'lobby';
  r.notice = notice;
  for (const p of r.players) Object.assign(p, { playing: false, ready: false, order: [], score: 0 });
  r.cards = [];
  r.winners = [];
}

// ---------- host settings ----------

export function toggleSeries(r: Room, id: string): void {
  check(r.phase === 'lobby');
  check(categories.some((c) => c.id === id));
  if (r.series.includes(id)) {
    check(r.series.length > 1, 'Keep at least one series.');
    r.series = r.series.filter((s) => s !== id);
  } else r.series.push(id);
}

export function setCount(r: Room, n: number): void {
  check(r.phase === 'lobby' && Number.isInteger(n) && n >= MIN_CARDS && n <= MAX_CARDS);
  r.count = n;
}

export function setJudge(r: Room, id: string): void {
  check(r.phase === 'lobby' || r.phase === 'reveal');
  check(r.players.some((p) => p.id === id));
  r.next = id;
}

/** Back to the lobby. `reset` also clears everyone's round wins (End game). */
export function toLobby(r: Room, reset: boolean): void {
  check(r.phase === 'reveal' || r.phase === 'lobby');
  cancel(r, '');
  if (reset) for (const p of r.players) p.wins = 0;
}

// ---------- a round ----------

export function start(r: Room, now: number, rng: Rng = Math.random): void {
  check(r.phase === 'lobby' || r.phase === 'reveal');
  check(r.players.length >= 2 && r.players.every((p) => !away(p, now)), 'Waiting for players.');
  if (!r.players.some((p) => p.id === r.next)) r.next = r.players[0].id;
  r.judge = r.next;
  r.cards = deal(r.series, cardsFor(r), rng);
  r.prompt = draw(r, rng);
  r.round++;
  r.phase = 'rank';
  r.started = now + INTRO_MS;
  r.collecting = r.revealAt = 0;
  r.winners = [];
  r.notice = '';
  for (const p of r.players) Object.assign(p, { playing: true, ready: false, order: [], score: 0 });
}

/**
 * A random hand from the chosen series. Protected characters come up as often
 * as anyone else, but if more than MAX_PROTECTED are drawn, the extras are
 * swapped for other characters from the same series (keeping the even split).
 */
export function deal(series: string[], count: number, rng: Rng = Math.random): string[] {
  const cats = getCategories(series);
  const cards = buildBoard(cats, count, rng);
  const extra = shuffle(cards.filter(isProtected), rng).slice(MAX_PROTECTED);
  for (const key of extra) {
    const cat = cats.find((c) => key.startsWith(c.id + ':'))!;
    const spare = shuffle(cat.characters.map((ch) => `${cat.id}:${ch.id}`), rng)
      .find((k) => !isProtected(k) && !cards.includes(k));
    // If the series has nobody left to swap in, the extra card is left out (one card short).
    if (spare) cards[cards.indexOf(key)] = spare;
    else cards.splice(cards.indexOf(key), 1);
  }
  return shuffle(cards, rng);
}

/** A new word: never one used earlier in this cycle, and never the last one twice in a row. */
export function draw(r: Room, rng: Rng = Math.random): number {
  const all = prompts.map((_, i) => i);
  let open = all.filter((i) => !r.used.includes(i));
  if (!open.length) {
    const last = r.used.at(-1);
    r.used = [];
    open = all.filter((i) => i !== last || all.length === 1);
  }
  const pick = open[Math.floor(rng() * open.length)];
  r.used.push(pick);
  return pick;
}

export const isProtected = (key: string) => (PROTECTED as readonly string[]).includes(key);

/** Slot each protected card in `cards` must sit in, for this word. */
export function fixedSlots(cards: string[], p: Prompt): Map<string, number> {
  const slots = new Map<string, number>();
  if (!p.best) return slots;
  const present = PROTECTED.filter((k) => cards.includes(k));
  present.forEach((k, i) => slots.set(k, p.best === 'high' ? cards.length - 1 - i : i));
  return slots;
}

/** A player's starting order: shuffled, with the protected cards already in place. */
export function startOrder(cards: string[], p: Prompt, rng: Rng = Math.random): string[] {
  const fixed = fixedSlots(cards, p);
  const rest = shuffle(cards.filter((k) => !fixed.has(k)), rng);
  return cards.map((_, i) => [...fixed].find(([, at]) => at === i)?.[0] ?? rest.shift()!);
}

/** A lineup is valid if it holds exactly the round's cards with the protected ones in place. */
export function validOrder(r: Room, order: string[]): boolean {
  if (order.length !== r.cards.length || new Set(order).size !== order.length) return false;
  if (!order.every((k) => r.cards.includes(k))) return false;
  return [...fixedSlots(r.cards, prompt(r))].every(([k, at]) => order[at] === k);
}

/**
 * Move a card from one slot to another; the cards between shift over by one.
 * Protected cards never move and are skipped over.
 */
export function move(order: string[], from: number, to: number, fixed: Set<string>): string[] {
  if (from === to || fixed.has(order[from]) || fixed.has(order[to])) return order;
  const free = order.map((_, i) => i).filter((i) => !fixed.has(order[i]));
  const items = free.map((i) => order[i]);
  const [card] = items.splice(free.indexOf(from), 1);
  items.splice(free.indexOf(to), 0, card);
  const out = [...order];
  free.forEach((slot, i) => (out[slot] = items[i]));
  return out;
}

export function setReady(r: Room, id: string, ready: boolean, now: number): void {
  const p = r.players.find((x) => x.id === id);
  check(p && r.phase === 'rank' && p.playing);
  check(now >= startFor(r, id) - GRACE_MS, 'Your turn hasn’t started yet.');
  if (!ready) check(now <= deadline(r), 'Time is up.');
  p.ready = ready;
}

export function submit(r: Room, id: string, order: string[]): void {
  const p = r.players.find((x) => x.id === id);
  check(p && p.playing && (r.phase === 'rank' || r.phase === 'collect'));
  check(validOrder(r, order), 'That lineup is not valid.');
  p.order = order;
}

/**
 * Move the round along when its time has come. Returns true if the room changed.
 * rank → collect once the Judge and every guesser are ready or out of time;
 * collect → reveal once every lineup is in (or COLLECT_MS passes).
 */
export function advance(r: Room, now: number): boolean {
  const playing = r.players.filter((p) => p.playing);
  const judge = playing.find((p) => p.id === r.judge);
  if (r.phase === 'rank') {
    if (!judge) return cancel(r, 'The Judge left, so the round was cancelled.'), true;
    const timeUp = now > deadline(r) + GRACE_MS;
    if (!timeUp && !playing.every((p) => p.ready)) return false;
    r.phase = 'collect';
    r.collecting = now;
    return true;
  }
  if (r.phase === 'collect') {
    const waiting = playing.some((p) => !p.order.length && !away(p, now));
    if (waiting && now < r.collecting + COLLECT_MS) return false;
    if (!judge?.order.length) return cancel(r, 'The Judge’s lineup never arrived, so the round was cancelled.'), true;
    reveal(r, now);
    return true;
  }
  return false;
}

function reveal(r: Room, now: number) {
  const key = r.players.find((p) => p.id === r.judge)!.order;
  const guessers = r.players.filter((p) => p.playing && p.id !== r.judge);
  for (const p of guessers) p.score = score(p.order, key);
  const best = Math.max(0, ...guessers.map((p) => p.score));
  r.winners = best > 0 ? guessers.filter((p) => p.score === best).map((p) => p.id) : [];
  for (const p of r.players) if (r.winners.includes(p.id)) p.wins++;
  r.phase = 'reveal';
  r.revealAt = now + REVEAL_DELAY_MS;
  const i = r.players.findIndex((p) => p.id === r.judge);
  r.next = r.players[(i + 1) % r.players.length].id;
}

/** Cards in the same slot as the Judge's. A missing lineup scores 0. */
export const score = (order: string[], key: string[]) => order.filter((k, i) => k === key[i]).length;

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
