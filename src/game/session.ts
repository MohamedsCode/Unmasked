import { toggleMark } from './marks';
import type { DataConnection } from 'peerjs';
import { categories, getCategories } from '../categories';
import { buildBoard } from './board';
import { GuestLink, HostLink } from '../net/links';
import { randomCode, randomId, type GuestMsg, type HostMsg } from './protocol';
import * as R from './room';
import type { Room } from './room';
import { guestMessage, hostMessage, savedSession } from './validation';
import { tracker, type Stage } from '../stats';

/**
 * A session is one player's seat in one lobby. It is saved to sessionStorage
 * on every change so a refresh picks up exactly where it left off.
 */

const STORAGE_KEY = 'unmasked:session';
const HEARTBEAT_MS = 2000;
const STALE_MS = 7000;

export type Role = 'host' | 'guest';
export type LinkStatus = 'connecting' | 'online' | 'reconnecting';

interface Saved {
  role: Role;
  code: string;
  meId: string;
  name: string;
  room: Room | null;
  pick: string | null;
  eliminated: string[];
  round: number;
}

export interface View {
  role: Role;
  code: string;
  meId: string;
  room: Room | null;
  pick: string | null;
  eliminated: ReadonlySet<string>;
  link: LinkStatus;
  opponentOnline: boolean;
}

export type EndReason = 'left' | 'not-found' | 'full' | 'closed';

export interface SessionEvents {
  change(): void;
  end(reason: EndReason): void;
}

export function loadSaved(): Saved | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = savedSession.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

abstract class Session {
  protected s: Saved;
  protected link: LinkStatus = 'connecting';
  protected heartbeat = 0;
  protected ended = false;

  constructor(
    saved: Saved,
    protected ev: SessionEvents,
  ) {
    this.s = saved;
  }

  abstract readonly role: Role;
  protected abstract get opponentOnline(): boolean;
  abstract setLocked(locked: boolean): void;
  protected abstract teardown(): void;

  get view(): View {
    return {
      role: this.role,
      code: this.s.code,
      meId: this.s.meId,
      room: this.s.room,
      pick: this.s.pick,
      eliminated: new Set(this.s.eliminated),
      link: this.link,
      opponentOnline: this.opponentOnline,
    };
  }

  /** Choose a secret character (only while picking and not locked in). */
  choose(characterId: string): void {
    const room = this.s.room;
    if (room?.phase !== 'picking' || this.me(room)?.locked) return;
    this.s.pick = characterId;
    this.changed();
  }

  toggleEliminated(characterId: string): void {
    if (this.s.room?.phase !== 'playing') return;
    const set = new Set(this.s.eliminated);
    toggleMark(set, characterId);
    this.s.eliminated = [...set];
    this.changed();
  }

  leave(): void {
    this.end('left');
  }

  protected me(room: Room) {
    return room.host.id === this.s.meId ? room.host : room.guest;
  }

  /** New round: forget last round's pick and board. */
  protected syncRound(room: Room): void {
    if (room.round !== this.s.round) {
      this.s.round = room.round;
      this.s.pick = null;
      this.s.eliminated = [];
    }
  }

  protected changed(): void {
    if (this.ended) return;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.s));
    this.ev.change();
  }

  protected end(reason: EndReason): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.heartbeat);
    this.teardown();
    sessionStorage.removeItem(STORAGE_KEY);
    this.ev.end(reason);
  }
}

export class HostSession extends Session {
  readonly role = 'host';
  private net: HostLink;
  private guestConn: DataConnection | null = null;
  private guestSeen = 0;
  private fresh: boolean;
  /** Counts each round played with someone (src/stats.ts). */
  private stats = tracker('unmasked');

  static create(name: string, ev: SessionEvents): HostSession {
    const code = randomCode();
    const meId = randomId();
    const room = R.createRoom(code, meId, name, [categories[0].id]);
    return new HostSession({ role: 'host', code, meId, name, room, pick: null, eliminated: [], round: room.round }, ev, true);
  }

  static resume(saved: Saved, ev: SessionEvents): HostSession {
    // The guest has to reconnect to us, so they start out offline.
    if (saved.room) saved.room = migrateRoom(saved.room);
    if (saved.room?.guest) saved.room = R.setConnected(saved.room, saved.room.guest.id, false);
    return new HostSession(saved, ev, false);
  }

  private constructor(saved: Saved, ev: SessionEvents, fresh: boolean) {
    super(saved, ev);
    this.fresh = fresh;
    this.net = new HostLink(saved.code, {
      ready: () => {
        this.fresh = false;
        this.link = 'online';
        this.changed();
      },
      idTaken: () => {
        if (this.fresh) {
          // Code collision with someone else's lobby: pick a new code.
          const code = randomCode();
          this.s.code = code;
          this.s.room = { ...this.room, code };
          this.net.start(code);
        } else {
          // After a refresh our old registration can linger for a few seconds.
          this.link = 'reconnecting';
          this.changed();
          this.net.retryLater();
        }
      },
      message: (msg, conn) => this.onMessage(msg, conn),
      connClosed: (conn) => {
        if (conn !== this.guestConn) return;
        this.guestConn = null;
        this.markGuestOffline();
      },
    });
    this.net.start();
    this.heartbeat = window.setInterval(() => this.tick(), HEARTBEAT_MS);
    this.changed();
  }

  private get room(): Room {
    return this.s.room!;
  }

  protected get opponentOnline(): boolean {
    return !!this.room.guest?.connected;
  }

  private commit(room: Room): void {
    this.s.room = room;
    this.syncRound(room);
    const stage: Stage = room.phase === 'reveal' ? 'done' : room.phase === 'playing' ? 'playing' : 'idle';
    this.stats.observe({ stage, round: room.round, players: 2, series: room.categoryIds, settings: { board: room.board.length } });
    this.net.send(this.guestConn, { t: 'state', room });
    this.changed();
  }

  private onMessage(input: GuestMsg, conn: DataConnection): void {
    const result = guestMessage.safeParse(input);
    if (!result.success) return;
    const msg = result.data;
    if (msg.t === 'hello') {
      if (msg.id === this.s.meId) return conn.close();
      const res = R.joinGuest(this.room, msg.id, msg.name);
      if (!res.ok) {
        conn.send({ t: 'full' } satisfies HostMsg);
        setTimeout(() => conn.close(), 500);
        return;
      }
      if (this.guestConn && this.guestConn !== conn) this.guestConn.close();
      this.guestConn = conn;
      this.guestSeen = Date.now();
      this.commit(res.room);
      return;
    }
    if (conn !== this.guestConn) return;
    this.guestSeen = Date.now();
    const guestId = this.room.guest?.id;
    if (!guestId) return;

    switch (msg.t) {
      case 'ping':
        if (!this.room.guest?.connected) this.commit(R.setConnected(this.room, guestId, true));
        break;
      case 'lock':
        this.commit(R.setLocked(this.room, guestId, !!msg.locked));
        break;
      case 'pick':
        if (this.room.board.includes(msg.characterId)) this.commit(R.submitPick(this.room, guestId, msg.characterId));
        break;
      case 'hint':
        if (msg.round === this.room.round) this.handleHint(guestId, msg.action);
        break;
      case 'winner':
        this.commit(R.setWinner(this.room, msg.playerId === null ? null : String(msg.playerId)));
        break;
      case 'leave':
        this.guestConn = null;
        conn.close();
        this.commit(R.removeGuest(this.room));
        break;
    }
  }

  private tick(): void {
    const room = R.unlockHint(this.room, Date.now());
    if (room !== this.room) this.commit(room);
    this.net.send(this.guestConn, { t: 'ping' });
    if (this.room.guest?.connected && Date.now() - this.guestSeen > STALE_MS) this.markGuestOffline();
  }

  private markGuestOffline(): void {
    const g = this.room.guest;
    if (g?.connected) this.commit(R.setConnected(this.room, g.id, false));
  }

  toggleCategory(id: string): void {
    this.commit(R.toggleCategory(this.room, id));
  }

  setLimit(limit: number | null): void {
    this.commit(R.setLimit(this.room, limit));
  }

  private drawBoard(): string[] {
    return buildBoard(getCategories(this.room.categoryIds), this.room.limit);
  }

  startPicking(): void {
    this.commit(R.startPicking(this.room, this.drawBoard()));
  }

  setLocked(locked: boolean): void {
    if (locked && !this.s.pick) return;
    this.commit(R.setLocked(this.room, this.s.meId, locked));
  }

  startPlaying(): void {
    const room = R.startPlaying(this.room);
    if (room === this.room) return;
    this.commit(room);
  }

  hint(action: R.HintAction): void {
    this.handleHint(this.s.meId, action);
  }

  private handleHint(id: string, action: R.HintAction): void {
    let room = R.actOnHint(this.room, id, action);
    if (room === this.room) return;
    if (room.hint?.status === 'exposed' && room.hint.owner === this.s.meId && this.s.pick) {
      room = R.submitPick(room, this.s.meId, this.s.pick);
    }
    this.commit(room);
  }

  reveal(): void {
    let room = R.startReveal(this.room);
    if (this.s.pick) room = R.submitPick(room, this.s.meId, this.s.pick);
    this.commit(room);
  }

  playAgain(): void {
    this.commit(R.playAgain(this.room, this.drawBoard()));
  }

  markWinner(playerId: string | null): void {
    this.commit(R.setWinner(this.room, playerId));
  }

  backToLobby(): void {
    this.commit(R.backToLobby(this.room));
  }

  protected teardown(): void {
    this.stats.end(false);
    this.net.send(this.guestConn, { t: 'closed' });
    // Give the goodbye a moment to flush before tearing the peer down.
    setTimeout(() => this.net.destroy(), 300);
  }
}

export class GuestSession extends Session {
  readonly role = 'guest';
  private net: GuestLink;
  private hostSeen = 0;
  private everJoined: boolean;

  static join(name: string, code: string, ev: SessionEvents): GuestSession {
    const saved: Saved = { role: 'guest', code, meId: randomId(), name, room: null, pick: null, eliminated: [], round: 0 };
    return new GuestSession(saved, ev, false);
  }

  static resume(saved: Saved, ev: SessionEvents): GuestSession {
    return new GuestSession(saved, ev, true);
  }

  private constructor(saved: Saved, ev: SessionEvents, resumed: boolean) {
    super(saved, ev);
    this.everJoined = resumed;
    if (resumed) this.link = 'reconnecting';
    this.net = new GuestLink(saved.code, {
      open: () => {
        this.hostSeen = Date.now();
        this.net.send({ t: 'hello', id: this.s.meId, name: this.s.name });
      },
      message: (msg) => this.onMessage(msg),
      closed: () => this.lost(),
      notFound: () => {
        if (!this.everJoined) this.end('not-found');
        else this.lost();
      },
    });
    this.net.start();
    this.heartbeat = window.setInterval(() => this.tick(), HEARTBEAT_MS);
    this.changed();
  }

  protected get opponentOnline(): boolean {
    return this.link === 'online';
  }

  private onMessage(input: HostMsg): void {
    const result = hostMessage.safeParse(input);
    if (!result.success) return;
    const msg = result.data;
    this.hostSeen = Date.now();
    switch (msg.t) {
      case 'state': {
        const room = msg.room;
        if (room.code !== this.s.code || room.guest?.id !== this.s.meId) return;
        this.everJoined = true;
        this.link = 'online';
        this.syncRound(room);
        this.s.room = room;
        const me = this.me(room);
        // Lost our pick (e.g. opened a new tab) but the host thinks we're locked.
        if (room.phase === 'picking' && me?.locked && !this.s.pick) this.net.send({ t: 'lock', locked: false });
        const exposed = room.hint?.status === 'exposed' && room.hint.owner === this.s.meId;
        if ((room.phase === 'reveal' || exposed) && this.s.pick && !room.reveal[this.s.meId]) {
          this.net.send({ t: 'pick', characterId: this.s.pick });
        }
        this.changed();
        break;
      }
      case 'ping':
        if (this.link !== 'online' && this.s.room) {
          this.link = 'online';
          this.changed();
        }
        break;
      case 'full':
        this.end('full');
        break;
      case 'closed':
        this.end('closed');
        break;
    }
  }

  private lost(): void {
    if (this.ended) return;
    this.link = 'reconnecting';
    this.changed();
    this.net.redialLater();
  }

  private tick(): void {
    this.net.send({ t: 'ping' });
    if (this.link === 'online' && Date.now() - this.hostSeen > STALE_MS) this.lost();
  }

  setLocked(locked: boolean): void {
    if (locked && !this.s.pick) return;
    this.net.send({ t: 'lock', locked });
  }

  markWinner(playerId: string | null): void {
    this.net.send({ t: 'winner', playerId });
  }

  hint(action: R.HintAction): void {
    if (this.s.room) this.net.send({ t: 'hint', action, round: this.s.room.round });
  }

  protected teardown(): void {
    this.net.send({ t: 'leave' });
    setTimeout(() => this.net.destroy(), 300);
  }
}

export type AnySession = HostSession | GuestSession;

export function resumeSession(ev: SessionEvents): AnySession | null {
  const saved = loadSaved();
  if (!saved) return null;
  return saved.role === 'host' ? HostSession.resume(saved, ev) : GuestSession.resume(saved, ev);
}

/** Rooms saved by the single-category version (before mix and match) carry `categoryId`. */
function migrateRoom(room: Room): Room {
  const old = room as Room & { categoryId?: string };
  if (!room.score) room = { ...room, score: {}, winner: null };
  if (Array.isArray(old.categoryIds)) return room;
  const categoryIds = [old.categoryId ?? categories[0].id];
  const board = old.phase === 'lobby' ? [] : buildBoard(getCategories(categoryIds), null);
  return { ...room, categoryIds, limit: R.DEFAULT_LIMIT, board };
}
