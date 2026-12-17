import type { HintAction, Room } from './room';

/** Messages a guest sends to the host. */
export type GuestMsg =
  | { t: 'hello'; id: string; name: string }
  | { t: 'lock'; locked: boolean }
  | { t: 'pick'; characterId: string }
  | { t: 'winner'; playerId: string | null }
  | { t: 'hint'; action: HintAction; round: number }
  | { t: 'leave' }
  | { t: 'ping' };

/** Messages the host sends to a guest. */
export type HostMsg =
  | { t: 'state'; room: Room }
  | { t: 'full' }
  | { t: 'closed' }
  | { t: 'ping' };

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I or O

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function randomId(): string {
  return crypto.randomUUID();
}
