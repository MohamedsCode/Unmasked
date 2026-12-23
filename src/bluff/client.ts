/**
 * One player's connection to a Bluff room. The host's browser holds the room
 * and runs the rules; everyone else sends it their moves. The host sends each
 * player the public state plus their own role, and nobody else's.
 */
import { z } from 'zod';
import { randomCode, randomId } from '../game/protocol';
import { Links } from '../net/rooms';
import { hostPeer, playerPeer, restore, roleFor, snapshot, wire, type Packet, type Role, type Snapshot } from './protocol';
import * as R from './rules';
import { tracker } from '../stats';

const storage = 'bluff:peer:v1';
const saved = z.object({ me: z.uuidv4(), room: z.unknown(), role: z.unknown().nullable() });

export interface View {
  room: Snapshot;
  me: string;
  host: boolean;
  /** My role this round (null in the lobby, or until it arrives). */
  role: Role | null;
}

/** Moves waiting for the host to confirm; resent until it does. */
interface Pending {
  ack?: number;
  done?: { round: number; turn: number };
  ready?: { round: number; ready: boolean };
  vote?: { round: number; stage: number; target: string };
  guess?: { round: number; key: string };
  /** Chat messages (text mode), oldest first. */
  says?: { round: number; id: string; text: string }[];
}

export class Client {
  private code = '';
  private me = '';
  private name = '';
  private room?: R.Room;
  /** Counts each round (src/stats.ts); only the host reports. */
  private stats = tracker('bluff');
  private shown?: Snapshot;
  private role: Role | null = null;
  private links?: Links<Packet>;
  private hosting = false;
  private active = false;
  private timer = 0;
  private started = 0;
  private lastHost = 0;
  private lastPing = 0;
  private dialReset = 0;
  private offsets: number[] = [];
  private previous = '';
  private pending: Pending = {};

  constructor(
    private update: (view: View) => void,
    private error: (message: string) => void,
    private end: (message: string) => void,
  ) {}

  /** The host's clock, which every timer and animation runs on. */
  now(): number {
    return Date.now() + (this.hosting || !this.offsets.length ? 0 : Math.max(...this.offsets));
  }

  resume(): boolean {
    try {
      const data = saved.parse(JSON.parse(sessionStorage.getItem(storage) ?? 'null'));
      const packet = wire.parse({ type: 'state', room: data.room });
      if (packet.type !== 'state' || !packet.room.players.some((p) => p.id === data.me)) return false;
      const role = data.role ? wire.parse({ type: 'role', role: data.role }) : null;
      this.me = data.me;
      this.code = packet.room.code;
      this.name = packet.room.players.find((p) => p.id === data.me)!.name;
      this.role = role?.type === 'role' ? role.role : null;
      this.room = restore(packet.room, Date.now(), this.role ?? undefined);
      this.shown = packet.room;
      this.start(packet.room.players[0].id === this.me);
      return true;
    } catch {
      return false;
    }
  }

  enter(name: string, code?: string): void {
    if (this.active) return;
    this.code = code || randomCode();
    this.me = randomId();
    this.name = name;
    this.start(!code);
  }

  private start(hosting: boolean) {
    const takingOver = hosting && !this.hosting && !!this.room && this.room.players[0]?.id === this.me && this.room.phase !== 'lobby';
    this.hosting = hosting;
    this.started = this.lastHost = Date.now();
    this.active = true;
    // A new host can't know who the Bluffer was, so an unfinished round can't go on.
    if (takingOver && this.room && this.room.phase !== 'results') {
      R.toLobby(this.room, false);
      this.room.notice = 'The host left, so the round was cancelled.';
    }
    this.connect();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 300);
  }

  private connect() {
    this.links?.destroy();
    const lobby = hostPeer(this.code);
    const local = this.hosting ? lobby : playerPeer(this.me);
    const links: Links<Packet> = (this.links = new Links<Packet>(local, {
      ready: () => {
        if (!this.hosting) return links.dial(lobby);
        this.error('');
        this.room ??= R.create(this.code, this.me, this.name, Date.now());
        this.broadcast();
      },
      taken: () => {
        if (this.hosting && !this.room) this.code = randomCode();
        this.retry(800);
      },
      open: (peer) => {
        if (!this.hosting && peer === lobby) links.send(peer, { type: 'join', name: this.name, resume: !!this.room });
      },
      receive: (peer, packet) => this.receive(peer, packet),
      close: (peer) => {
        if (peer === local) return this.retry(1400);
        if (peer === lobby && !this.hosting && this.room) this.error('Reconnecting to the host…');
      },
    }, wire));
  }

  private retry(delay: number) {
    const old = this.links;
    setTimeout(() => { if (this.active && this.links === old) this.connect(); }, delay);
  }

  private finish(message = '') {
    this.stats.end(false);
    this.active = false;
    clearInterval(this.timer);
    const links = this.links;
    this.links = undefined;
    setTimeout(() => links?.destroy(), 250);
    this.room = this.shown = undefined;
    this.role = null;
    this.previous = '';
    this.pending = {};
    sessionStorage.removeItem(storage);
    this.end(message);
  }

  // ---------- host ----------

  private broadcast() {
    const s = this.room!;
    this.stats.observe({
      stage: s.phase === 'results' ? 'done' : s.phase === 'lobby' ? 'idle' : 'playing',
      round: s.round, players: R.playing(s).length, series: s.series, settings: { mode: s.settings.mode },
    });
    const r = this.room!;
    const now = Date.now();
    const room = snapshot(r, now);
    for (const p of r.players.slice(1)) {
      this.links?.send(playerPeer(p.id), { type: 'state', room });
      if (r.phase !== 'lobby' && p.playing) this.links?.send(playerPeer(p.id), { type: 'role', role: roleFor(r, p.id) });
    }
    this.lastPing = now;
    if (r.phase !== 'lobby' && r.players[0].playing) this.role = roleFor(r, this.me);
    this.show(room);
  }

  private receive(peer: string, packet: Packet) {
    if (!this.active) return;
    const now = Date.now();
    const lobby = hostPeer(this.code);
    if (!this.hosting && peer === lobby) {
      this.lastHost = now;
      this.error('');
      if (packet.type === 'error') return this.finish(packet.message);
      if (packet.type === 'ping' && packet.now) this.sample(packet.now, now);
      if (packet.type === 'role') {
        this.role = packet.role;
        this.persist();
        this.render();
      }
      if (packet.type === 'state' || packet.type === 'transfer') {
        if (packet.room.code !== this.code || !packet.room.players.some((p) => p.id === this.me)) {
          return this.finish('Your seat expired. Join again.');
        }
        this.sample(packet.room.now, now);
        this.room = restore(packet.room, now, this.role ?? undefined);
        if (packet.type === 'transfer') {
          this.hosting = false;
          this.start(packet.room.players[0].id === this.me);
          if (this.hosting) return this.broadcast();
        } else if (packet.room.players[0].id === this.me) return this.finish('This seat is already connected.');
        this.show(packet.room);
      }
      return;
    }
    const r = this.room;
    if (!this.hosting || !r) return;
    const player = peer.replace(/^bluff-seat-/, '');
    if (peer !== playerPeer(player) || !z.uuidv4().safeParse(player).success || player === this.me) return;
    try {
      if (packet.type === 'join') {
        const seat = r.players.find((p) => p.id === player);
        if (packet.resume && !seat) throw new R.RuleError('Seat expired. Join again.');
        if (seat) seat.seen = now;
        else R.join(r, player, packet.name, now);
        this.broadcast();
        return;
      }
      const seat = r.players.find((p) => p.id === player);
      if (!seat) return;
      const wasAway = R.away(seat, now);
      seat.seen = now;
      const round = 'round' in packet ? packet.round : r.round;
      if (packet.type === 'ping') {
        if (wasAway) this.broadcast();
        return;
      }
      if (packet.type === 'leave') {
        R.leave(r, player);
      } else if (round !== r.round) {
        return;
      } else if (packet.type === 'ack') {
        if (seat.ack) return;
        R.acknowledge(r, player);
      } else if (packet.type === 'done') {
        R.endTurn(r, player, packet.turn, now);
      } else if (packet.type === 'ready') {
        if (seat.ready === packet.ready) return;
        R.setReady(r, player, packet.ready);
      } else if (packet.type === 'vote') {
        if (seat.vote) return;
        R.vote(r, player, packet.target, packet.stage);
      } else if (packet.type === 'guess') {
        R.guess(r, player, packet.key);
      } else if (packet.type === 'say') {
        if (r.chat.some((m) => m.id === packet.id)) return;
        R.say(r, player, packet.id, packet.text, now);
      } else return;
      R.advance(r, now);
      this.broadcast();
    } catch (e) {
      if (e instanceof R.RuleError && packet.type === 'join') this.links?.send(peer, { type: 'error', message: e.message });
    }
  }

  /** Keep the freshest few clock samples; the largest offset had the least delay. */
  private sample(hostNow: number, localNow: number) {
    this.offsets.push(hostNow - localNow);
    if (this.offsets.length > 8) this.offsets.shift();
  }

  // ---------- everyone ----------

  private show(room: Snapshot) {
    this.shown = room;
    if (this.role && this.role.round !== room.round) this.role = null;
    this.settle(room);
    this.persist();
    this.render();
  }

  /** Drop pending moves the host has confirmed (or that no longer apply). */
  private settle(s: Snapshot) {
    const me = s.players.find((p) => p.id === this.me);
    const p = this.pending;
    if (p.ack !== undefined && (p.ack !== s.round || me?.ack || s.phase !== 'reveal')) delete p.ack;
    if (p.done && (p.done.round !== s.round || s.phase !== 'clues' || s.turn !== p.done.turn)) delete p.done;
    if (p.ready && (p.ready.round !== s.round || s.phase !== 'clues' || me?.ready === p.ready.ready)) delete p.ready;
    if (p.vote && (p.vote.round !== s.round || s.phase !== 'vote' || s.stage !== p.vote.stage || me?.voted)) delete p.vote;
    if (p.guess && (p.guess.round !== s.round || s.phase !== 'guess')) delete p.guess;
    if (p.says) {
      const open = s.phase === 'clues' || s.phase === 'tiebreak';
      p.says = p.says.filter((m) => open && m.round === s.round && !s.chat.some((c) => c.id === m.id));
      if (!p.says.length) delete p.says;
    }
  }

  private render() {
    if (!this.shown) return;
    const role = this.role && this.role.round === this.shown.round ? this.role : null;
    const view: View = { room: this.shown, me: this.me, host: this.hosting, role };
    const serialized = JSON.stringify(view);
    if (serialized === this.previous) return;
    this.previous = serialized;
    this.update(view);
  }

  private persist() {
    if (!this.room) return;
    sessionStorage.setItem(storage, JSON.stringify({
      me: this.me, room: snapshot(this.room, this.hosting ? Date.now() : this.now()), role: this.role,
    }));
  }

  private tick() {
    const now = Date.now();
    const r = this.room;
    const lobby = hostPeer(this.code);
    if (!r) {
      if (now - this.started > 15000) this.finish('Could not connect. Check the lobby code and try again.');
      return;
    }
    if (this.hosting) {
      r.players[0].seen = now;
      let changed = R.expire(r, now);
      changed = R.advance(r, now) || changed;
      const awayChanged = r.players.some((p) => R.away(p, now) !== (this.shown?.players.find((s) => s.id === p.id)?.away ?? false));
      if (changed || awayChanged) this.broadcast();
      else if (now - this.lastPing > 1600) {
        this.lastPing = now;
        for (const p of r.players.slice(1)) this.links?.send(playerPeer(p.id), { type: 'ping', now });
      }
      return;
    }
    if (now - this.lastHost > 30000) {
      // The host is gone: the next player in line takes over the room.
      R.leave(r, r.players[0].id);
      if (!r.players.length) return this.finish('Lobby closed.');
      this.start(r.players[0].id === this.me);
      if (this.hosting) this.broadcast();
      return;
    }
    if (now - this.lastHost > 8500 && now - this.dialReset > 8500) {
      this.dialReset = now;
      this.error('Reconnecting to the host…');
      this.links?.close(lobby);
    }
    if (now - this.lastPing > 1600) {
      this.lastPing = now;
      if (!this.links?.send(lobby, { type: 'ping' })) this.links?.dial(lobby);
      this.flush();
    }
  }

  /** Send every move the host hasn't confirmed yet. */
  private flush() {
    const p = this.pending;
    const to = hostPeer(this.code);
    if (p.ack !== undefined) this.links?.send(to, { type: 'ack', round: p.ack });
    if (p.done) this.links?.send(to, { type: 'done', ...p.done });
    if (p.ready) this.links?.send(to, { type: 'ready', ...p.ready });
    if (p.vote) this.links?.send(to, { type: 'vote', ...p.vote });
    if (p.guess) this.links?.send(to, { type: 'guess', ...p.guess });
    for (const m of p.says ?? []) this.links?.send(to, { type: 'say', ...m });
  }

  // ---------- moves ----------

  /** Run a move on the host's room, or queue it for the host. */
  private play(local: (r: R.Room) => void, queue: (p: Pending, r: R.Room) => void) {
    const r = this.room;
    if (!r) return;
    if (this.hosting) return this.host(() => { local(r); R.advance(r, Date.now()); });
    queue(this.pending, r);
    this.flush();
  }

  ack() { this.play((r) => R.acknowledge(r, this.me), (p, r) => (p.ack = r.round)); }
  ready(ready: boolean) { this.play((r) => R.setReady(r, this.me, ready), (p, r) => (p.ready = { round: r.round, ready })); }
  vote(target: string) { this.play((r) => R.vote(r, this.me, target, r.stage), (p, r) => (p.vote = { round: r.round, stage: r.stage, target })); }
  say(text: string) {
    const id = randomId();
    this.play((r) => R.say(r, this.me, id, text, Date.now()), (p, r) => (p.says = [...(p.says ?? []), { round: r.round, id, text }].slice(-5)));
  }
  guess(key: string) { this.play((r) => R.guess(r, this.me, key), (p, r) => (p.guess = { round: r.round, key })); }

  /** What I've sent but the host hasn't confirmed, so the screen can show it straight away. */
  get sent(): Readonly<Pending> { return this.pending; }

  series(id: string) { this.host(() => R.toggleSeries(this.room!, id)); }
  settings(next: Partial<R.Settings>) { this.host(() => R.setSettings(this.room!, next)); }
  begin() { this.host(() => R.start(this.room!, Date.now())); }
  skip() { this.host(() => R.endTurn(this.room!, this.me, this.room!.turn, Date.now())); }
  callVote() { this.host(() => R.callVote(this.room!, this.me, Date.now())); }
  lobby(reset: boolean) { this.host(() => R.toLobby(this.room!, reset)); }

  private host(change: () => void) {
    if (!this.hosting || !this.room) return;
    try {
      change();
      this.broadcast();
    } catch (e) {
      this.error(e instanceof R.RuleError ? e.message : 'Could not update the room.');
    }
  }

  leave(): void {
    const r = this.room;
    if (r && this.hosting && r.players.length > 1) {
      R.leave(r, this.me);
      const room = snapshot(r, Date.now());
      for (const p of r.players) this.links?.send(playerPeer(p.id), { type: 'transfer', room });
    } else if (r) this.links?.send(hostPeer(this.code), { type: 'leave' });
    this.finish();
  }
}
