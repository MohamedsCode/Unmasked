import { randomCode } from '../game/protocol';
import type { Command, View } from './rules';

const storage = 'trace:seat';
type Seat = Pick<Command,'code'|'token'>;
type Move = Pick<Command,'action'|'name'|'value'|'direction'>;

export class Client {
  private seat?: Seat;
  private timer = 0;
  private version = 0;
  private previous = '';
  private room?: View;
  private pending: Move[] = [];
  busy = false;

  constructor(private update: (view: View) => void, private error: (message: string) => void,
    private end: (message: string) => void) {}

  resume() {
    const raw = sessionStorage.getItem(storage);
    if (!raw) return false;
    try {
      const seat = JSON.parse(raw);
      if (!/^[A-Z]{4}$/.test(seat.code) || typeof seat.token !== 'string') return false;
      this.seat = { code: seat.code, token: seat.token };
    } catch { return false; }
    void this.send({ action: 'sync' });
    return true;
  }

  enter(name: string, code?: string) {
    if (this.busy) return;
    this.seat = { code: code ?? randomCode(), token: crypto.randomUUID() };
    void this.send({ action: code ? 'join' : 'create', name });
  }

  private finish(message = '') {
    this.pending = [];
    this.seat = this.room = undefined;
    this.previous = '';
    sessionStorage.removeItem(storage);
    this.end(message);
  }

  async send(move: Move) {
    if (!this.seat) return;
    if (this.busy) {
      // Preserve rapid setup changes in order. Never queue guesses or clues.
      if (['category','size','giver','start','leave','lobby'].includes(move.action) &&
          !this.pending.some(m => ['start','leave','lobby'].includes(m.action))) this.pending.push(move);
      return;
    }
    clearTimeout(this.timer);
    const version = ++this.version;
    const entering = move.action === 'create' || move.action === 'join';
    this.busy = move.action !== 'sync';
    try {
      for (let i = 0; i < 5; i++) {
        const response = await fetch('/api/trace', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...this.seat, ...move, round: this.room?.round, turn: this.room?.clues.length }),
          signal: AbortSignal.timeout(8000),
        });
        const data = await response.json();
        if (version !== this.version) return;
        if (response.status === 409 && move.action === 'create') {
          this.seat.code = randomCode();
          continue;
        }
        if (move.action === 'leave') return this.finish();
        if (!response.ok) {
          this.pending = [];
          const message = data.error ?? 'Could not connect to Trace.';
          if (entering || response.status === 404 || response.status === 401 || (!this.room && response.status === 400))
            return this.finish(message);
          this.error(message);
          return;
        }
        this.room = data;
        sessionStorage.setItem(storage, JSON.stringify(this.seat));
        const snapshot = JSON.stringify(data);
        if (this.previous !== snapshot) {
          this.previous = snapshot;
          this.update(data);
        }
        this.error('');
        return;
      }
      this.finish('Could not find an open code. Try again.');
    } catch {
      if (version !== this.version) return;
      this.pending = [];
      if (move.action === 'leave') return this.finish();
      if (entering) return this.finish('Could not connect. Try again.');
      this.error('Connection lost. Reconnecting…');
    } finally {
      if (version === this.version) {
        this.busy = false;
        const next = this.pending.shift();
        if (next) void this.send(next);
        else if (this.seat) this.timer = window.setTimeout(() => this.send({ action: 'sync' }),
          this.room?.phase === 'guess' ? 650 : 1200);
      }
    }
  }
}
