import { createHash, timingSafeEqual } from 'node:crypto';

const countKey = 'unmasked:started-rounds';
const roundId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:[1-9][0-9]{0,15}$/;
const noStore = { 'Cache-Control': 'no-store' };

function isAdmin(request) {
  const password = process.env.GAMES_ADMIN_PASSWORD;
  if (!password) return false;

  const expected = 'Basic ' + Buffer.from(`admin:${password}`).toString('base64');
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(expected));
}

async function redis(...command) {
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  if (!url || !token) throw new Error('Redis is not configured');

  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Redis request failed');
  const { result } = await response.json();
  if (!Number.isSafeInteger(result) || result < 0) throw new Error('Unexpected Redis response');
  return result;
}

export default {
  async fetch(request) {
    if (request.method === 'GET') {
      if (!isAdmin(request)) {
        return new Response('Admin sign-in required', {
          status: 401,
          headers: { ...noStore, 'WWW-Authenticate': 'Basic realm="Unmasked stats", charset="UTF-8"' },
        });
      }

      try {
        const gamesPlayed = await redis('SCARD', countKey);
        return Response.json({ gamesPlayed }, { headers: noStore });
      } catch {
        return new Response('Game count unavailable', { status: 503, headers: noStore });
      }
    }

    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET, POST' } });
    }
    if (request.headers.get('content-type') !== 'application/json') {
      return new Response(null, { status: 415, headers: noStore });
    }

    const id = await request.json().catch(() => null);
    if (typeof id !== 'string' || !roundId.test(id)) {
      return new Response(null, { status: 400, headers: noStore });
    }

    try {
      // Adding the same round again leaves the total unchanged.
      await redis('SADD', countKey, id);
      return new Response(null, { status: 204, headers: noStore });
    } catch {
      return new Response(null, { status: 503, headers: noStore });
    }
  },
};
