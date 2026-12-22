/**
 * One player's connection to a Sold room. The host's browser holds the room
 * (including everyone's locked bids and the auction order) and runs the
 * rules; everyone else sends it their bids. Everyone gets the public state.
 */
import { z } from 'zod';
import { randomCode, randomId } from '../game/protocol';
import { Links } from '../net/rooms';
import { tracker } from '../stats';
import { hostPeer, playerPeer, restore, snapshot, wire, type Packet, type Snapshot } from './protocol';
import * as R from './rules';

const storage = 'sold:peer:v1';
const saved = z.object({
  me: z.uuidv4(), room: z.unknown(),
  mine: z.object({ round: z.int(), lot: z.int(), stage: z.int(), amount: z.int().min(0) }).nullable(),
});

/** My locked bid for an auction, kept on my screen only. */
export interface Mine { round: number; lot: number; stage: number; amount: number }

export interface View {
  room: Snapshot;
  me: string;
  host: boolean;
}

export class Client {
  private code = '';
  private me = '';
  private name = '';
  private room?: R.Room;
  /** Counts each game (src/stats.ts); only the host reports. */
  private stats = tracker('sold');
  private shown?: Snapshot;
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
  /** A bid sent but not yet confirmed by the host; resent until it is. */
  private pending: Mine | null = null;
  /** My last locked bid, to show back to me (nobody else sees it until the reveal). */
  mine: Mine | null = null;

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
      if (packet.type !== 'state' || !packet.room.players.some((p) => p.id === data.me && !p.gone)) return false;
      this.me = data.me;
      this.code = packet.room.code;
      this.name = packet.room.players.find((p) => p.id === data.me)!.name;
      this.mine = data.mine;
      this.room = restore(packet.room, Date.now());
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
    const takingOver = hosting && !this.hosting && !!this.room && this.room.players[0]?.id === this.me;
    this.hosting = hosting;
    this.started = this.lastHost = Date.now();
    this.active = true;
    // A new host doesn't have the rest of the auction order: draw it again.
    if (takingOver && this.room) R.recover(this.room, Date.now());
    this.connect();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 250);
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
    this.previous = '';
    this.pending = this.mine = null;
    sessionStorage.removeItem(storage);
    this.end(message);
  }

  // ---------- host ----------

  private broadcast() {
    const r = this.room!;
    this.stats.observe({
      stage: r.phase === 'results' ? 'done' : r.phase === 'lobby' ? 'idle' : 'playing',
      round: r.round, players: r.players.filter((p) => p.playing).length, series: r.series,
      settings: { prompt: r.settings.mode === 'custom' ? 'custom' : r.prompt || r.settings.prompt, timer: r.settings.bidMs / 1000 },
    });
    const now = Date.now();
    const room = snapshot(r, now);
    for (const p of r.players.slice(1)) if (!p.gone) this.links?.send(playerPeer(p.id), { type: 'state', room });
    this.lastPing = now;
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
      if (packet.type === 'state' || packet.type === 'transfer') {
        const seat = packet.room.players.find((p) => p.id === this.me);
        if (packet.room.code !== this.code || !seat || seat.gone) return this.finish('Your seat expired. Join again.');
        this.sample(packet.room.now, now);
        this.room = restore(packet.room, now);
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
    const player = peer.replace(/^sold-seat-/, '');
    if (peer !== playerPeer(player) || !z.uuidv4().safeParse(player).success || player === this.me) return;
    try {
      if (packet.type === 'join') {
        const seat = r.players.find((p) => p.id === player);
        if (packet.resume && (!seat || seat.gone)) throw new R.RuleError('Seat expired. Join again.');
        if (seat) seat.seen = now;
        else R.join(r, player, packet.name, now);
        this.broadcast();
        return;
      }
      const seat = r.players.find((p) => p.id === player);
      if (!seat || seat.gone) return;
      const wasAway = R.away(seat, now);
      seat.seen = now;
      if (packet.type === 'ping') {
        if (wasAway) this.broadcast();
        return;
      }
      if (packet.type === 'leave') R.leave(r, player);
      else if (packet.type === 'bid') {
        // Late or repeated bids (an old auction, or already locked) are dropped quietly.
        if (packet.round !== r.round || packet.lot !== r.lot || seat.bid !== null) return;
        R.bid(r, player, packet.amount, packet.lot, packet.stage);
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
    this.settle(room);
    this.persist();
    this.render();
  }

  /** Drop a pending bid once the host has it (or it no longer applies). */
  private settle(s: Snapshot) {
    const p = this.pending;
    const me = s.players.find((x) => x.id === this.me);
    const stage = s.phase === 'tie' ? 2 : 1;
    if (p && (p.round !== s.round || p.lot !== s.lot || p.stage !== stage || !['bid', 'tie'].includes(s.phase) || me?.locked)) this.pending = null;
  }

  private render() {
    if (!this.shown) return;
    const view: View = { room: this.shown, me: this.me, host: this.hosting };
    const serialized = JSON.stringify(view);
    if (serialized === this.previous) return;
    this.previous = serialized;
    this.update(view);
  }

  private persist() {
    if (!this.room) return;
    sessionStorage.setItem(storage, JSON.stringify({
      me: this.me, room: snapshot(this.room, this.hosting ? Date.now() : this.now()), mine: this.mine,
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
        for (const p of r.players.slice(1)) if (!p.gone) this.links?.send(playerPeer(p.id), { type: 'ping', now });
      }
      return;
    }
    if (now - this.lastHost > 30000) {
      // The host is gone: the next player in line takes over the room.
      if (!R.dropHost(r)) return this.finish('Lobby closed.');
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

  private flush() {
    if (this.pending) this.links?.send(hostPeer(this.code), { type: 'bid', ...this.pending });
  }

  // ---------- moves ----------

  /** Lock in a bid (0 = pass) for the current auction. */
  bid(amount: number): void {
    const r = this.room;
    const s = this.shown;
    if (!r || !s) return;
    const mine: Mine = { round: s.round, lot: s.lot, stage: s.phase === 'tie' ? 2 : 1, amount };
    if (this.hosting) {
      try {
        R.bid(r, this.me, amount, mine.lot, mine.stage);
        this.mine = mine;
        R.advance(r, Date.now());
        this.broadcast();
      } catch (e) {
        this.error(e instanceof R.RuleError ? e.message : 'Could not lock in your bid.');
      }
      return;
    }
    this.mine = this.pending = mine;
    this.flush();
    this.persist();
    this.render();
  }

  /** My bid if it's for the auction on screen now. */
  mineNow(): Mine | null {
    const s = this.shown;
    const m = this.mine;
    if (!s || !m) return null;
    return m.round === s.round && m.lot === s.lot && m.stage === (s.phase === 'tie' ? 2 : 1) ? m : null;
  }

  series(id: string) { this.host(() => R.toggleSeries(this.room!, id)); }
  settings(next: Partial<R.Settings>) { this.host(() => R.setSettings(this.room!, next)); }
  begin() { this.host(() => R.start(this.room!, Date.now())); }
  lobby() { this.host(() => R.toLobby(this.room!)); }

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
    if (r && this.hosting && r.players.filter((p) => !p.gone).length > 1) {
      R.dropHost(r);
      const room = snapshot(r, Date.now());
      for (const p of r.players) if (!p.gone) this.links?.send(playerPeer(p.id), { type: 'transfer', room });
    } else if (r) this.links?.send(hostPeer(this.code), { type: 'leave' });
    this.finish();
  }
}
