import { expect, it } from 'vitest';
import { createRoom, joinGuest } from './room';
import { guestMessage, hostMessage, playerName, savedSession } from './validation';
import { esc } from '../ui/util';

const meId = crypto.randomUUID();
const guestId = crypto.randomUUID();
const base = createRoom('ABCD', meId, 'Neil', ['jjk']);
const joined = joinGuest(base, guestId, 'محمد');
if (!joined.ok) throw new Error('Expected available seat');
const room = joined.room;

it('preserves international names, refuses symbols, and encodes special characters for HTML', () => {
  for (const name of ['محمد', '星', 'Jean-Luc', 'SELECT 1']) {
    expect(playerName.parse(name)).toBe(name);
  }
  // Names are plain letters, digits, spaces, - and _ only (see name.ts).
  for (const name of ['A & B', "O'Neil", 'a;b', 'a"b']) expect(playerName.safeParse(name).success).toBe(false);
  expect(esc(`"'<>&`)).toBe('&quot;&#39;&lt;&gt;&amp;');
});

it('applies the same name rules to local, guest and host data', () => {
  for (const name of [' ', '<b>name</b>', 'a\u0000b', 'a'.repeat(17), {}, 42]) {
    expect(playerName.safeParse(name).success).toBe(false);
    expect(guestMessage.safeParse({ t: 'hello', id: guestId, name }).success).toBe(false);
    expect(hostMessage.safeParse({ t: 'state', room: { ...room, host: { ...room.host, name } } }).success).toBe(false);
  }
});

it('accepts normal rooms and validates numeric and text fields before display or restore', () => {
  const saved = { role: 'host', meId, room, name: base.host.name, code: base.code, pick: null, eliminated: [], round: 1 };
  expect(savedSession.safeParse(saved).success).toBe(true);
  expect(hostMessage.safeParse({ t: 'state', room: { ...room, hint: null } }).success).toBe(true);
  for (const change of [{ score: { [guestId]: 'text' } }, { limit: '24' }, { board: ['unknown'] },
    { code: '1234' }, { categoryIds: ['missing'] }, { phase: 'unknown' }]) {
    const altered = { ...room, ...change };
    expect(hostMessage.safeParse({ t: 'state', room: altered }).success).toBe(false);
    expect(savedSession.safeParse({ ...saved, room: altered }).success).toBe(false);
  }
});
