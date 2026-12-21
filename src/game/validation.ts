import { z } from 'zod';
import { categories, lookupCharacter } from '../categories';

// Network and storage data are untrusted even when the sender uses our types.
import { playerName } from './name';
export { playerName };
const id = z.uuidv4();
const code = z.string().regex(/^[A-Z]{4}$/);
const character = z.string().max(200).refine(key => !!lookupCharacter(key));
const count = categories.reduce((n, c) => n + c.characters.length, 0);
const board = z.array(character).max(count).refine(keys => new Set(keys).size === keys.length);
const player = z.strictObject({
  id, name: playerName, connected: z.boolean(), locked: z.boolean(),
});
const room = z.strictObject({
  code, board, host: player, guest: player.nullable(),
  categoryIds: z.array(z.string().refine(key => categories.some(c => c.id === key)))
    .min(1).max(categories.length).refine(keys => new Set(keys).size === keys.length),
  limit: z.int().positive().max(count).nullable(),
  phase: z.enum(['lobby', 'picking', 'playing', 'reveal']),
  round: z.int().positive(),
  score: z.record(id, z.int().nonnegative()),
  winner: id.nullable(),
  reveal: z.record(id, character),
  hint: z.union([
    z.strictObject({ owner: id, status: z.literal('scheduled'), availableAt: z.int().positive() }),
    z.strictObject({ owner: id, status: z.enum(['available', 'pending', 'exposed']) }),
  ]).nullish().transform(value => value ?? undefined),
}).refine(r => r.host.id !== r.guest?.id &&
  (r.phase === 'lobby' || r.board.length > 0) &&
  Object.values(r.reveal).every(key => r.board.includes(key)));

export const savedSession = z.strictObject({
  role: z.enum(['host', 'guest']), code, meId: id, name: playerName,
  room: room.nullable(), pick: character.nullable(), eliminated: board, round: z.int().nonnegative(),
}).refine(s => s.room ? s.room.code === s.code && s.room[s.role]?.id === s.meId : s.role === 'guest');

const ping = z.strictObject({ t: z.literal('ping') });
export const guestMessage = z.discriminatedUnion('t', [
  ping,
  z.strictObject({ t: z.literal('hello'), id, name: playerName }),
  z.strictObject({ t: z.literal('lock'), locked: z.boolean() }),
  z.strictObject({ t: z.literal('pick'), characterId: character }),
  z.strictObject({ t: z.literal('winner'), playerId: id.nullable() }),
  z.strictObject({ t: z.literal('hint'), action: z.enum(['use', 'forgive', 'expose']), round: z.int().positive() }),
  z.strictObject({ t: z.literal('leave') }),
]);
export const hostMessage = z.discriminatedUnion('t', [
  ping,
  z.strictObject({ t: z.literal('state'), room }),
  z.strictObject({ t: z.literal('full') }),
  z.strictObject({ t: z.literal('closed') }),
]);
