import { apply, create, expire, requestSchema, RuleError, view, type Room } from './rules.js';

export interface Store {
  read(key: string): Promise<string | null>;
  swap(key: string, previous: string | null, next: string | null): Promise<boolean>;
}

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function serve(request: Request, store: Store) {
  if (request.method !== 'POST') return reply({}, 405);
  if (request.headers.get('content-type') !== 'application/json' ||
      Number(request.headers.get('content-length')) > 2048) return reply({}, 400);
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Invalid request.' }, 400);
  const cmd = parsed.data;
  const key = 'trace:v1:' + cmd.code;
  try {
    // Compare-and-swap serializes commands across server instances. A losing
    // guess retries against the winning state and cannot increment a second score.
    for (let i = 0; i < 10; i++) {
      const before = await store.read(key);
      const now = Date.now();
      let room: Room | null = before ? JSON.parse(before) : null;
      if (room) expire(room, now);
      if (!room?.players.length) {
        if (cmd.action !== 'create') return reply({ error: 'Room not found or expired.' }, 404);
        room = create(cmd, now);
      } else if (cmd.action === 'create' && room.players[0].token !== cmd.token) {
        return reply({ error: 'Code taken.' }, 409);
      }
      apply(room, cmd, now);
      const next = room.players.length ? JSON.stringify(room) : null;
      if (before === next || await store.swap(key, before, next))
        return reply(cmd.action === 'leave' ? {} : view(room, cmd.token, now));
    }
    return reply({ error: 'Room busy. Please try again.' }, 503);
  } catch (error) {
    if (error instanceof RuleError) return reply({ error: error.message }, error.message.startsWith('Seat expired') ? 401 : 400);
    return reply({ error: 'Trace is temporarily unavailable.' }, 503);
  }
}
