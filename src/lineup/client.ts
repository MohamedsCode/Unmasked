/**
 * One player's connection to a Lineup room. The host's browser holds the room
 * and runs the rules; everyone else sends it their moves and gets the room back.
 *
 * Each player's lineup stays in their own browser until time is up. Only then
 * is it sent to the host, and nobody else sees it until the reveal.
 */
import { z } from 'zod';
import { randomCode, randomId } from '../game/protocol';
import { Links } from '../net/rooms';
import { hostPeer, playerPeer, restore, snapshot, wire, type Packet, type Snapshot } from './protocol';
import * as R from './rules';
import { tracker } from '../stats';

const storage = 'lineup:peer:v1';
const saved = z.object({ me: z.uuidv4(), room: z.unknown(), order: z.array(z.string()), round: z.int() });

export interface View {
  room: Snapshot;
  me: string;
  /** My lineup, as I have it arranged right now. */
  order: string[];
  host: boolean;
}

export class Client {
  private code = '';
  private me = '';
  private name = '';
  private room?: R.Room;
  /** Counts each round (src/stats.ts); only the host reports. */
  private stats = tracker('lineup');
  /** What the UI last got (for guests, the host's latest snapshot). */
  private shown?: Snapshot;
  private links?: Links<Packet>;
  private hosting = false;
  private active = false;
  private timer = 0;
  private started = 0;
  private lastHost = 0;
  private lastPing = 0;
  private dialReset = 0;
  private order: string[] = [];
  private orderRound = -1;
  /** host clock - local clock, from the freshest samples. */
  private offsets: number[] = [];
  private previous = '';

  constructor(
    private update: (view: View) => void,
    private error: (message: string) => void,
    private end: (message: string) => void,
  ) {}

  /** The host's clock, which every countdown and flip is timed against. */
  now(): number {
    return Date.now() + (this.hosting || !this.offsets.length ? 0 : Math.max(...this.offsets));
  }

  resume(): boolean {
    try {
      const data = saved.parse(JSON.parse(sessionStorage.getItem(storage) ?? 'null'));
      const packet = wire.parse({ type: 'state', room: data.room });
      if (packet.type !== 'state' || !packet.room.players.some((p) => p.id === data.me)) return false;
      this.me = data.me;
      this.code = packet.room.code;
      this.name = packet.room.players.find((p) => p.id === data.me)!.name;
      this.room = restore(packet.room, Date.now());
      this.shown = packet.room;
      this.order = data.order;
      this.orderRound = data.round;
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
    this.hosting = hosting;
    this.started = this.lastHost = Date.now();
    this.active = true;
    this.connect();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 400);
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
    sessionStorage.removeItem(storage);
    this.end(message);
  }

  // ---------- host ----------

  private broadcast() {
    const r = this.room!;
    this.stats.observe({
      stage: r.phase === 'reveal' ? 'done' : r.phase === 'lobby' ? 'idle' : 'playing',
      round: r.round, players: r.players.filter((p) => p.playing).length, series: r.series,
      settings: { prompt: R.prompt(r).word, cards: r.count },
    });
    const now = Date.now();
    const room = snapshot(this.room!, now);
    for (const p of this.room!.players.slice(1)) this.links?.send(playerPeer(p.id), { type: 'state', room });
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
        if (packet.room.code !== this.code || !packet.room.players.some((p) => p.id === this.me)) {
          return this.finish('Your seat expired. Join again.');
        }
        this.sample(packet.room.now, now);
        this.room = restore(packet.room, now);
        if (packet.type === 'transfer') this.start(packet.room.players[0].id === this.me);
        else if (packet.room.players[0].id === this.me) return this.finish('This seat is already connected.');
        if (this.hosting) this.broadcast();
        else this.show(packet.room);
      }
      return;
    }
    const r = this.room;
    if (!this.hosting || !r) return;
    const player = peer.replace(/^lineup-seat-/, '');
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
      if (packet.type === 'ping') {
        if (wasAway) this.broadcast();
      } else if (packet.type === 'leave') {
        R.leave(r, player);
        this.broadcast();
      } else if (packet.type === 'ready' && packet.round === r.round) {
        R.setReady(r, player, packet.ready, now);
        R.advance(r, now);
        this.broadcast();
      } else if (packet.type === 'order' && packet.round === r.round && !seat.order.length) {
        R.submit(r, player, packet.order);
        R.advance(r, now);
        this.broadcast();
      }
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
    if (this.orderRound !== room.round && room.cards.length) {
      this.orderRound = room.round;
      this.order = R.startOrder(room.cards, R.prompt(this.room!));
    }
    this.persist();
    this.render();
  }

  private render() {
    if (!this.shown) return;
    const view: View = { room: this.shown, me: this.me, order: this.order, host: this.hosting };
    const serialized = JSON.stringify(view);
    if (serialized === this.previous) return;
    this.previous = serialized;
    this.update(view);
  }

  private persist() {
    if (!this.room) return;
    sessionStorage.setItem(storage, JSON.stringify({
      me: this.me, room: snapshot(this.room, this.hosting ? Date.now() : this.now()),
      order: this.order, round: this.orderRound,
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
      const me = r.players.find((p) => p.id === this.me);
      if (me && r.phase === 'collect' && me.playing && !me.order.length) {
        R.submit(r, this.me, this.order);
        changed = R.advance(r, now) || true;
      }
      if (changed || r.players.some((p) => R.away(p, now) !== (this.shown?.players.find((s) => s.id === p.id)?.away ?? false))) {
        this.broadcast();
      } else if (now - this.lastPing > 1600) {
        this.lastPing = now;
        for (const p of r.players.slice(1)) this.links?.send(playerPeer(p.id), { type: 'ping', now });
      }
    } else {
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
      }
      const seat = this.shown?.players.find((p) => p.id === this.me);
      if (this.shown?.phase === 'collect' && seat?.playing && !seat.submitted) {
        this.links?.send(lobby, { type: 'order', round: r.round, order: this.order });
      }
    }
    // Out of time: submit what's there.
    const s = this.shown;
    const mine = s?.players.find((p) => p.id === this.me);
    if (s?.phase === 'rank' && mine?.playing && !mine.ready && this.now() >= R.deadline(r)) this.ready(true);
  }

  // ---------- moves ----------

  arrange(order: string[]): void {
    const s = this.shown;
    const mine = s?.players.find((p) => p.id === this.me);
    if (!s || s.phase !== 'rank' || mine?.ready || !this.room || !R.validOrder(this.room, order)) return;
    this.order = order;
    this.persist();
    this.render();
  }

  ready(ready: boolean): void {
    const r = this.room;
    if (!r || r.phase !== 'rank') return;
    if (this.hosting) return this.host(() => { R.setReady(r, this.me, ready, Date.now()); R.advance(r, Date.now()); });
    this.links?.send(hostPeer(this.code), { type: 'ready', round: r.round, ready });
    // Show it straight away; the host's next update confirms it.
    const seat = this.shown?.players.find((p) => p.id === this.me);
    if (seat) seat.ready = ready;
    this.render();
  }

  series(id: string) { this.host(() => R.toggleSeries(this.room!, id)); }
  count(n: number) { this.host(() => R.setCount(this.room!, n)); }
  judge(id: string) { this.host(() => R.setJudge(this.room!, id)); }
  begin() { this.host(() => R.start(this.room!, Date.now())); }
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
