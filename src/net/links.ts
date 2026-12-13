import Peer, { type DataConnection, type PeerError } from 'peerjs';
import type { GuestMsg, HostMsg } from '../game/protocol';

/**
 * Thin wrappers over PeerJS. PeerJS's free public broker is used only to find
 * the other browser; game traffic flows directly between the two players.
 * The host registers the lobby code as its peer id so guests can dial it.
 */

const peerIdFor = (code: string) => `unmasked-v1-${code.toLowerCase()}`;
const DIAL_TIMEOUT_MS = 5000;
const RETRYABLE = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);

export interface HostLinkEvents {
  ready(): void;
  idTaken(): void;
  message(msg: GuestMsg, conn: DataConnection): void;
  connClosed(conn: DataConnection): void;
}

export class HostLink {
  private peer: Peer | null = null;
  private dead = false;
  private retryTimer = 0;

  constructor(
    private code: string,
    private ev: HostLinkEvents,
  ) {}

  start(code = this.code): void {
    this.code = code;
    this.peer?.destroy();
    const peer = new Peer(peerIdFor(code), { debug: 0 });
    this.peer = peer;

    peer.on('open', () => this.ev.ready());
    peer.on('connection', (conn) => {
      conn.on('data', (d) => this.ev.message(d as GuestMsg, conn));
      conn.on('close', () => this.ev.connClosed(conn));
      conn.on('error', () => this.ev.connClosed(conn));
    });
    // Lost the broker: existing player connections keep working, just re-register.
    peer.on('disconnected', () => {
      if (!this.dead && !peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
    });
    peer.on('error', (err: PeerError<string>) => {
      if (this.dead || peer !== this.peer) return;
      if (err.type === 'unavailable-id') {
        peer.destroy();
        this.ev.idTaken();
      } else if (RETRYABLE.has(err.type)) {
        this.retryLater();
      }
    });
  }

  /** Re-register after a delay (e.g. our previous tab's id has not been released yet). */
  retryLater(ms = 2000): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => !this.dead && this.start(), ms);
  }

  send(conn: DataConnection | null, msg: HostMsg): void {
    if (conn?.open) conn.send(msg);
  }

  destroy(): void {
    this.dead = true;
    clearTimeout(this.retryTimer);
    this.peer?.destroy();
  }
}

export interface GuestLinkEvents {
  open(): void;
  message(msg: HostMsg): void;
  closed(): void;
  notFound(): void;
}

export class GuestLink {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private dead = false;
  private retryTimer = 0;

  constructor(
    private code: string,
    private ev: GuestLinkEvents,
  ) {}

  get open(): boolean {
    return !!this.conn?.open;
  }

  start(): void {
    this.peer?.destroy();
    const peer = new Peer({ debug: 0 });
    this.peer = peer;
    peer.on('open', () => this.dial());
    peer.on('disconnected', () => {
      if (!this.dead && !peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1000);
    });
    peer.on('error', (err: PeerError<string>) => {
      if (this.dead || peer !== this.peer) return;
      if (err.type === 'peer-unavailable') this.ev.notFound();
      else if (RETRYABLE.has(err.type)) this.redialLater(true);
    });
  }

  /** Drop the current connection and dial the host again after a delay. */
  redialLater(newPeer = false, ms = 2000): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      if (this.dead) return;
      if (newPeer || !this.peer || this.peer.destroyed || this.peer.disconnected) this.start();
      else this.dial();
    }, ms);
  }

  private dial(): void {
    const old = this.conn;
    this.conn = null;
    old?.close();
    const conn = this.peer!.connect(peerIdFor(this.code), { reliable: true });
    this.conn = conn;
    conn.on('open', () => conn === this.conn && this.ev.open());
    conn.on('data', (d) => conn === this.conn && this.ev.message(d as HostMsg));
    const onClose = () => {
      if (conn !== this.conn) return;
      this.conn = null;
      this.ev.closed();
    };
    conn.on('close', onClose);
    conn.on('error', onClose);
    // A dial can hang forever without opening or failing, e.g. when the host
    // refreshes mid-handshake and our offer went to its old, dead tab. Give up
    // on it and take the normal reconnect path.
    const timer = window.setTimeout(() => {
      if (conn !== this.conn || conn.open) return;
      this.conn = null;
      conn.close();
      this.ev.closed();
    }, DIAL_TIMEOUT_MS);
    conn.on('open', () => clearTimeout(timer));
  }

  send(msg: GuestMsg): void {
    if (this.conn?.open) this.conn.send(msg);
  }

  destroy(): void {
    this.dead = true;
    clearTimeout(this.retryTimer);
    this.conn?.close();
    this.peer?.destroy();
  }
}
