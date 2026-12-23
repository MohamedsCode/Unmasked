/**
 * Game stats. Browsers POST one small report when a game ends; the admin
 * GETs totals with a password. Stored in Upstash Redis.
 *
 * Kept inside Upstash's free plan (500K operations a month, which refuses
 * rather than bills past the limit):
 * - a report is checked here first; anything invalid never reaches Redis;
 * - a valid one costs about 5 operations, in one script;
 * - each visitor may record PER_HOUR games an hour, and everyone together
 *   PER_DAY a day, so at most ~150K operations a month go to real games;
 * - each day's games expire after KEEP_DAYS, so storage stays bounded too.
 *
 * Nothing a browser sends is ever run or used as a key: Redis only ever gets
 * the fixed scripts below, with values that passed the checks in _stats.js.
 * No IP address is stored; the hourly limit uses a keyed hash that changes
 * every day and expires within the hour.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { country, day, MAX_BODY, parseReport, readRecord, record } from './_stats.js';

const PER_HOUR = 30;
const PER_DAY = 1000;
const KEEP_DAYS = 730;
const ADMIN_DAYS = { default: 30, max: 91 };
/** The old Unmasked-only counter, kept so its total isn't lost. */
const LEGACY = 'unmasked:started-rounds';
const noStore = { 'Cache-Control': 'no-store' };

// KEYS: hourly limit, daily limit, the day's list, all-time totals.
// ARGV: per hour, per day, keep seconds, the game record, its game.
const WRITE = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 3600) end
if n > tonumber(ARGV[1]) then return 0 end
local c = redis.call('INCR', KEYS[2])
if c == 1 then redis.call('EXPIRE', KEYS[2], 172800) end
if c > tonumber(ARGV[2]) then return 0 end
if redis.call('RPUSH', KEYS[3], ARGV[4]) == 1 then redis.call('EXPIRE', KEYS[3], tonumber(ARGV[3])) end
redis.call('HINCRBY', KEYS[4], ARGV[5], 1)
return 1`;

// KEYS: the all-time totals, the legacy set, then each day's list.
const READ = `
local out = { redis.call('HGETALL', KEYS[1]), redis.call('SCARD', KEYS[2]) }
for i = 3, #KEYS do out[i] = redis.call('LRANGE', KEYS[i], 0, -1) end
return out`;

/** Upstash's own names, or the ones Vercel's Upstash integration sets. */
const env = () => ({
  url: process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN,
});

async function redis(command) {
  const { url, token } = env();
  if (!url || !token) throw new Error('Redis is not configured');
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Redis request failed');
  return (await response.json()).result;
}

function isAdmin(request) {
  const password = process.env.GAMES_ADMIN_PASSWORD;
  if (!password) return false;
  const expected = 'Basic ' + Buffer.from(`admin:${password}`).toString('base64');
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(expected));
}

/** Who's sending, for the hourly limit only: a keyed hash, different every day, never stored for long. */
function visitor(request, now) {
  const ip = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
  return createHmac('sha256', env().token ?? '').update(`${day(now)}|${ip}`).digest('hex').slice(0, 24);
}

async function report(request) {
  if (request.headers.get('content-type') !== 'application/json') return new Response(null, { status: 415, headers: noStore });
  // Only the site's own pages report (browsers always send this header on fetch).
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return new Response(null, { status: 403, headers: noStore });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return new Response(null, { status: 413, headers: noStore });
  const text = await request.text().catch(() => '');
  if (text.length > MAX_BODY) return new Response(null, { status: 413, headers: noStore });
  let input;
  try { input = JSON.parse(text); } catch { return new Response(null, { status: 400, headers: noStore }); }
  const r = parseReport(input);
  if (!r) return new Response(null, { status: 400, headers: noStore });

  const now = Date.now();
  const today = day(now);
  try {
    await redis(['EVAL', WRITE, '4',
      `stats:limit:${visitor(request, now)}`, `stats:cap:${today}`, `stats:day:${today}`, 'stats:total',
      String(PER_HOUR), String(PER_DAY), String(KEEP_DAYS * 86400),
      record(r, now, country(request.headers.get('x-vercel-ip-country'))), r.game]);
  } catch {
    return new Response(null, { status: 503, headers: noStore });
  }
  // Over a limit looks the same as success, so there's nothing to probe.
  return new Response(null, { status: 204, headers: noStore });
}

async function totals(request) {
  if (!isAdmin(request)) {
    // The stats page signs in with its own form, so it asks not to trigger the browser's login box.
    const page = request.headers.get('x-stats-page') === '1';
    return new Response('Admin sign-in required', {
      status: 401, headers: page ? noStore : { ...noStore, 'WWW-Authenticate': 'Basic realm="Game stats", charset="UTF-8"' },
    });
  }
  const asked = Number(new URL(request.url).searchParams.get('days'));
  const count = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, ADMIN_DAYS.max) : ADMIN_DAYS.default;
  const now = Date.now();
  const dates = Array.from({ length: count }, (_, i) => day(now - i * 86400000));
  try {
    const [total, legacy, ...lists] = await redis(['EVAL', READ, String(count + 2), 'stats:total', LEGACY, ...dates.map((d) => `stats:day:${d}`)]);
    const allTime = {};
    for (let i = 0; i < total.length; i += 2) allTime[total[i]] = Number(total[i + 1]);
    // Every game in the range, newest day first; the stats page (/?stats) filters and totals them.
    const games = lists.flatMap((list) => (list ?? []).map(readRecord).filter(Boolean));
    return Response.json({ allTime, unmaskedBeforeThis: legacy, days: count, games }, { headers: noStore });
  } catch {
    return new Response('Stats unavailable', { status: 503, headers: noStore });
  }
}

export default {
  async fetch(request) {
    if (request.method === 'POST') return report(request);
    if (request.method === 'GET') return totals(request);
    return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET, POST' } });
  },
};
