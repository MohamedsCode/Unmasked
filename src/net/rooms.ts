import Peer, { type DataConnection } from 'peerjs';
import type { z } from 'zod';

type Events<Packet> = {
  ready(): void;
  taken(): void;
  receive(from: string, packet: Packet): void;
  open(id: string): void;
  close(id: string): void;
};

// PeerJS connections for the room-based games (Trace, Lineup). Every message is
// checked against the game's wire schema; anything else closes the connection.
// In Trace, lobby and referee connections have separate peer IDs. A guess is
// sent to exactly one ID and is never forwarded through another player's browser.
export class Links<Packet> {
  private peer: Peer;
  private connections = new Map<string, DataConnection>();
  private stopped = false;
  constructor(id: string, private events: Events<Packet>, private wire: z.ZodType<Packet>) {
    const peer = this.peer = new Peer(id, { debug: 0 });
    peer.on('open', () => !this.stopped && events.ready());
    peer.on('connection', conn => this.bind(conn, false));
    peer.on('disconnected', () => {
      setTimeout(() => {
        if (!this.stopped && !peer.destroyed && peer.disconnected) peer.reconnect();
      }, 1200);
    });
    peer.on('error', err => {
      if (this.stopped) return;
      if (err.type === 'unavailable-id') events.taken();
      else if (peer.destroyed) events.close(id);
    });
  }

  dial(id: string) {
    if (!this.peer.open || this.connections.has(id)) return;
    this.bind(this.peer.connect(id, { reliable: true, serialization: 'json' }), true);
  }
  private bind(conn: DataConnection, outbound: boolean) {
    const id = conn.peer;
    const current = () => !this.stopped && this.connections.get(id) === conn;
    if (outbound) this.connections.set(id, conn);
    const timer = setTimeout(() => {
      if (!conn.open) { conn.close(); closed(); }
    }, 7500);
    const closed = () => {
      clearTimeout(timer);
      if (!current()) return;
      this.connections.delete(id);
      this.events.close(id);
    };
    conn.on('close', closed);
    conn.on('error', closed);
    conn.on('open', () => {
      clearTimeout(timer);
      if (this.stopped) return conn.close();
      const old = this.connections.get(id);
      this.connections.set(id, conn);
      if (old && old !== conn) old.close();
      this.events.open(id);
    });
    conn.on('data', data => {
      if (!current()) return;
      const parsed = this.wire.safeParse(data);
      if (parsed.success) this.events.receive(id, parsed.data);
      else conn.close();
    });
  }

  send(id: string, msg: Packet) {
    const conn = this.connections.get(id);
    if (!conn?.open) return false;
    conn.send(msg);
    return true;
  }
  close(id: string) {
    this.connections.get(id)?.close();
    this.connections.delete(id);
  }
  destroy() {
    this.stopped = true;
    this.peer.destroy();
    this.connections.clear();
  }
}
