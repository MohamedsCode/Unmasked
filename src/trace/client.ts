import { z } from 'zod';
import { randomCode, randomId } from '../game/protocol';
import { apply, create, expire, RuleError, view, type Room, type View } from './rules';
import { accept, hostPeer, playerPeer, Referee, restore, snapshot, wire, type Move, type Packet, type Decision } from './protocol';
import { Links } from '../net/rooms';
import { tracker } from '../stats';

const storage = 'trace:peer:v1';
const seatId = (peer: string) => peer.replace(/^trace-seat-/, '');
const id = z.uuidv4();
const saved = z.object({
  me: id, state: wire, picks: z.array(z.string()), secret: z.string(),
  decisions: z.array(wire), wrong: z.record(id,z.array(z.string())),
});

export class Client {
  private code = '';
  private me = '';
  private name = '';
  private room?: Room;
  /** Counts each round (src/stats.ts); only the host reports. */
  private stats = tracker('trace');
  private links?: Links<Packet>;
  private referee = new Referee();
  private picks: string[] = [];
  private timer = 0;
  private lastHost = 0;
  private started = 0;
  private previous = '';
  private active = false;
  private pending?: () => void;
  private hosting = false;
  private remote = '';
  private lastDecision = 0;
  private dialReset = 0;
  private pendingSince = 0;
  get busy() { return !!this.pending; }

  constructor(private update: (view: View) => void, private error: (message: string) => void,
    private end: (message: string) => void) {}

  resume() {
    try {
      const data = saved.parse(JSON.parse(sessionStorage.getItem(storage) ?? 'null'));
      if (data.state.type !== 'state') return false;
      const room = restore(data.state.room, Date.now());
      const seat = room.players.find(p => p.id === data.me);
      if (!seat) return false;
      this.code = room.code;
      this.name = seat.name;
      this.me = seat.id;
      this.room = room;
      this.picks = data.picks;
      if (this.me === room.giver) {
        this.referee.secret = data.secret;
        this.referee.decisions = data.decisions.filter((p): p is Decision =>
          p.type === 'locked' || p.type === 'clue' || p.type === 'verdict');
        this.referee.wrong = data.wrong;
      }
      this.start(room.players[0].id === this.me);
      return true;
    } catch { return false; }
  }

  enter(name: string, code?: string) {
    if (this.active) return;
    this.code = code || randomCode();
    this.me = randomId();
    this.name = name;
    this.start(!code);
  }

  private start(hosting: boolean) {
    this.hosting = hosting;
    this.started = this.lastHost = Date.now();
    this.dialReset = 0;
    this.active = true;
    this.connect();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.tick(), 1600);
  }

  private connect() {
    this.links?.destroy();
    const lobby = hostPeer(this.code);
    const local = this.hosting ? lobby : playerPeer(this.me);
    const links: Links<Packet> = this.links = new Links<Packet>(local, {
      ready: () => {
        if (!this.hosting) return links.dial(lobby);
        this.error('');
        if (!this.room) {
          this.room = create({ action: 'create', name: this.name, code: this.code, token: this.me }, Date.now());
          this.room.players[0].id = this.room.giver = this.me;
        }
        this.broadcast();
      },
      taken: () => {
        if (this.hosting && !this.room) this.code = randomCode();
        this.retry(800);
      },
      open: peer => {
        if (!this.hosting && peer === lobby) {
          links.send(peer, { type: 'join', name: this.name, resume: !!this.room });
        } else if (peer === this.remote) this.flushGuess();
      },
      receive: (peer, packet) => this.receive(peer, packet),
      close: peer => {
        if (peer === local) return this.retry(1400);
        if (peer === lobby && !this.hosting && this.room) this.error('Reconnecting to the host…');
      },
    }, wire);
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
    this.pending?.();
    this.pending = undefined;
    this.previous = this.remote = '';
    this.room = undefined;
    this.picks = [];
    this.referee = new Referee();
    sessionStorage.removeItem(storage);
    this.end(message);
  }

  private broadcast() {
    const r = this.room!;
    this.stats.observe({
      stage: r.phase === 'result' ? 'done' : r.phase === 'lobby' ? 'idle' : 'playing',
      round: r.round, players: r.players.length, series: r.series, settings: { board: r.size },
    });
    const room = this.room!;
    const state: Packet = { type: 'state', room: snapshot(room, Date.now()) };
    for (const p of room.players.slice(1)) this.links?.send(playerPeer(p.id), state);
    this.render();
  }

  private persist() {
    sessionStorage.setItem(storage, JSON.stringify({
      me: this.me, state: { type: 'state', room: snapshot(this.room!, Date.now()) },
      picks: this.picks, secret: this.referee.secret,
      decisions: this.referee.decisions, wrong: this.referee.wrong,
    }));
  }

  private render() {
    const r = this.room!;
    if (r.phase === 'lobby' || r.phase === 'pick' || r.phase === 'result') this.picks = [];
    if (r.giver !== this.me || r.phase === 'lobby' || r.phase === 'result') this.referee = new Referee();
    this.referee.acknowledge(r);
    const current = view(r, this.me, Date.now());
    if (this.me === r.giver && r.phase !== 'result') current.answer = this.referee.secret;
    const seat = r.players.find(p => p.id === this.me)!;
    current.misses = this.picks.slice(0, seat.misses.length);
    const destination = !this.hosting && r.giver !== this.me && r.giver !== r.players[0].id &&
      ['pick','clue','guess'].includes(r.phase) ? playerPeer(r.giver) : '';
    if (this.remote && this.remote !== destination) this.links?.close(this.remote);
    this.remote = destination;
    if (destination) this.links?.dial(destination);
    if (!this.referee.decisions.length && !this.waitingGuess()) {
      if (this.pending) this.error('');
      this.pending?.();
      this.pending = undefined;
    }
    this.persist();
    const serialized = JSON.stringify(current);
    if (serialized !== this.previous) {
      this.previous = serialized;
      this.update(current);
    }
  }

  private receive(peer: string, packet: Packet) {
    if (!this.active) return;
    const now = Date.now();
    const lobby = hostPeer(this.code);
    const r = this.room;
    if (!this.hosting && peer === lobby) {
      this.lastHost = now;
      if (!this.pending) this.error('');
      if (packet.type === 'error') return this.finish(packet.message);
      if (packet.type === 'state' || packet.type === 'transfer') {
        if (packet.room.code !== this.code || !packet.room.players.some(p => p.id === this.me))
          return this.finish('Your seat expired. Join again.');
        const next = restore(packet.room, now);
        if (!r || r.round !== next.round) {
          this.referee = new Referee();
          this.picks = [];
        }
        this.room = next;
        if (packet.type === 'transfer') {
          this.start(next.players[0].id === this.me);
        } else if (next.players[0].id === this.me) return this.finish('This seat is already connected.');
        this.render();
        return;
      }
    }
    if (!r) return;
    const player = peer === lobby ? r.players[0].id : seatId(peer);
    if (peer !== lobby && (!id.safeParse(player).success || peer !== playerPeer(player))) return;
    try {
      if (this.hosting && packet.type === 'join') {
        if (player === this.me) return;
        const existing = r.players.find(p => p.id === player);
        if (packet.resume && !existing) throw new RuleError('Seat expired. Join again.');
        if (!existing) {
          apply(r, { action: 'join', token: player, code: this.code, name: packet.name }, now);
          r.players.at(-1)!.id = player;
        } else existing.seen = now;
        this.broadcast();
        return;
      }
      const member = r.players.find(p => p.id === player);
      if (!member) return;
      if (this.hosting) {
        const wasAway = now - member.seen >= 10000;
        member.seen = now;
        if (packet.type === 'ping') {
          if (wasAway) this.broadcast();
          return;
        }
        if (packet.type === 'leave') {
          apply(r, { action: 'leave', code: r.code, token: player }, now);
          this.broadcast();
          return;
        }
        if (packet.type === 'locked' || packet.type === 'clue' || packet.type === 'verdict') {
          if (accept(r, player, packet)) this.broadcast();
          else this.links?.send(peer, { type: 'state', room: snapshot(r, now) });
          return;
        }
      }
      if (packet.type === 'guess' && this.me === r.giver) {
        const result = this.referee.decide(r, player, packet);
        if (result) this.publish(result);
      }
    } catch (e) {
      if (e instanceof RuleError && packet.type === 'join')
        this.links?.send(peer, { type: 'error', message: e.message });
    }
  }

  private publish(decision: Decision) {
    if (this.hosting) {
      if (accept(this.room!, this.me, decision)) this.broadcast();
    } else {
      this.persist();
      this.links?.send(hostPeer(this.code), decision);
    }
  }

  private waitingGuess() {
    const r = this.room;
    return r?.phase === 'guess' && this.me !== r.giver && this.picks.length === r.clues.length &&
      r.players.find(p => p.id === this.me)!.misses.length < r.clues.length;
  }

  private flushGuess() {
    if (!this.waitingGuess()) return;
    const r = this.room!;
    // Only the referee's own connection may carry a guessed character.
    const to = r.giver === r.players[0].id ? hostPeer(r.code) : playerPeer(r.giver);
    this.links?.send(to, { type: 'guess', round: r.round, turn: r.clues.length, value: this.picks.at(-1)! });
  }

  private tick() {
    const now = Date.now();
    const r = this.room;
    const lobby = hostPeer(this.code);
    if (!r && now - this.started > 15000) return this.finish('Could not connect. Check the lobby code and try again.');
    if (this.hosting && r) {
      r.players[0].seen = now;
      const count = r.players.length;
      expire(r, now);
      if (r.players.length !== count || r.players.some(p => now - p.seen >= 10000)) this.broadcast();
      for (const p of r.players.slice(1)) this.links?.send(playerPeer(p.id), { type: 'ping' });
    } else if (!this.hosting) {
      if (r && now - this.lastHost > 30000) {
        const old = r.players[0];
        apply(r, { action: 'leave', token: old.id, code: r.code }, now);
        if (!r.players.length) return this.finish('Lobby closed.');
        this.start(r.players[0].id === this.me);
        this.render();
        return;
      }
      if (now - this.lastHost > 8500 && now - this.dialReset > 8500) {
        this.dialReset = now;
        if (r) this.error('Reconnecting to the host…');
        this.links?.close(lobby);
      }
      if (!this.links?.send(lobby, { type: 'ping' })) this.links?.dial(lobby);
    }
    if (r) {
      if (this.pending && now - this.pendingSince > 6000) {
        this.error(this.waitingGuess() ? 'Reconnecting to the clue giver. Your guess will be retried.' : 'Waiting for the host to reconnect…');
      }
      if (this.remote) this.links?.dial(this.remote);
      this.flushGuess();
      if (this.referee.decisions.length && now - this.lastDecision > 1500) {
        this.lastDecision = now;
        for (const decision of [...this.referee.decisions]) this.publish(decision);
      }
    }
  }

  async send(move: Move) {
    const r = this.room;
    if (!r || this.busy && move.action !== 'leave' && move.action !== 'lobby') return;
    const { action, value, direction } = move;
    const round = r.round, turn = r.clues.length;
    try {
      if (action === 'leave') {
        if (this.hosting && r.players.length > 1) {
          apply(r, { code: r.code, token: this.me, action }, Date.now());
          const room = snapshot(r, Date.now());
          for (const p of r.players) this.links?.send(playerPeer(p.id), { type: 'transfer', room });
        } else this.links?.send(hostPeer(r.code), { type: 'leave' });
        return this.finish();
      }
      if (action === 'lock' || action === 'clue' || action === 'guess') {
        if (!value) return;
        if (action === 'guess') {
          if (this.me === r.giver || r.phase !== 'guess' || this.picks.length >= turn ||
              this.picks.includes(value) || !r.board.includes(value)) return;
          this.picks.push(value);
          this.persist();
          this.flushGuess();
        } else {
          if (this.me !== r.giver || this.referee.decisions.length) return;
          if (action === 'lock' && r.phase === 'pick' && r.board.includes(value)) {
            this.referee.secret = value;
            this.referee.decisions.push({ type: 'locked', round, turn });
          } else if (action === 'clue' && r.phase === 'clue' && direction && value !== this.referee.secret) {
            this.referee.decisions.push({ type: 'clue', round, turn, value, direction });
          } else return;
          this.publish(this.referee.decisions[0]);
        }
        if (this.referee.decisions.length || this.waitingGuess()) {
          this.pendingSince = Date.now();
          return new Promise<void>(resolve => { this.pending = resolve; });
        }
        return;
      }
      if (!this.hosting) return;
      apply(r, { ...move, code: r.code, token: this.me, round, turn }, Date.now());
      this.broadcast();
    } catch (e) {
      this.error(e instanceof RuleError ? e.message : 'Could not update the room.');
    }
  }
}
