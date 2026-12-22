import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { categories } from '../src/categories/catalog';
import { prompts as lineupPrompts } from '../src/lineup/prompts';
import { prompts as matchupPrompts } from '../src/matchup/prompts';
import { SETTINGS as BLUFF } from '../src/bluff/rules';
import { MAX_CARDS, MIN_CARDS } from '../src/lineup/rules';
import { PROMPTS as SOLD } from '../src/sold/prompts';
import { BID_TIMES, MAX_PLAYERS as SOLD_MAX, MIN_PLAYERS as SOLD_MIN } from '../src/sold/rules';
import { country, day, GAMES, LINEUP_WORDS, MATCHUP_PROMPTS, parseReport, readRecord, record, SERIES, SOLD_PROMPTS, summarize } from './_stats.js';
import handler from './stats.js';

const good = {
  game: 'matchup', players: 1, series: ['jjk', 'csm'], settings: { size: 32, prompt: 'Most aura' },
  finished: true, seconds: 245.6, device: 'phone',
};

describe('stat lists match the games', () => {
  it('series, prompts and settings', () => {
    expect(SERIES).toEqual(categories.map((c) => c.id).sort());
    expect(LINEUP_WORDS).toEqual(lineupPrompts.map((p) => p.word));
    expect(MATCHUP_PROMPTS).toEqual([...matchupPrompts]);
    expect(GAMES.bluff.settings.rounds).toEqual([...BLUFF.rounds]);
    expect(SOLD_PROMPTS).toEqual([...SOLD]);
    expect(GAMES.sold.settings.timer).toEqual(BID_TIMES.map((ms) => ms / 1000));
    expect(GAMES.sold.players).toEqual([SOLD_MIN, SOLD_MAX]);
    expect(GAMES.lineup.settings.cards).toEqual({ min: MIN_CARDS, max: MAX_CARDS });
    const characters = categories.reduce((n, c) => n + c.characters.length, 0);
    expect(GAMES.trace.settings.board.max).toBeGreaterThanOrEqual(characters);
  });
});

describe('parseReport', () => {
  it('accepts a good report and tidies it', () => {
    expect(parseReport(good)).toEqual({ ...good, series: ['csm', 'jjk'], seconds: 246 });
    expect(parseReport({ ...good, seconds: 1e9 }).seconds).toBe(4 * 3600);
  });

  it('refuses anything unexpected', () => {
    const bad = [
      null, [], 'x', 1,
      { ...good, extra: 1 },
      { ...good, game: 'poker' },
      { ...good, game: '__proto__' },
      { ...good, players: 2 },
      { ...good, players: 1.5 },
      { ...good, series: [] },
      { ...good, series: ['jjk', 'jjk'] },
      { ...good, series: ['evil'] },
      { ...good, series: 'jjk' },
      { ...good, settings: { size: 33, prompt: 'Most aura' } },
      { ...good, settings: { size: 32, prompt: 'Best villain arc' } },
      { ...good, settings: { size: 32 } },
      { ...good, settings: { size: 32, prompt: 'Most aura', x: 1 } },
      { ...good, settings: { size: '32', prompt: 'Most aura' } },
      { ...good, finished: 'yes' },
      { ...good, seconds: -1 },
      { ...good, seconds: Infinity },
      { ...good, device: 'fridge' },
      JSON.parse('{"__proto__": {"x": 1}, "game": "matchup"}'),
    ];
    for (const b of bad) expect(parseReport(b), JSON.stringify(b)).toBeNull();
    const { device, ...missing } = good;
    expect(device).toBe('phone');
    expect(parseReport(missing)).toBeNull();
  });

  it('knows each game', () => {
    expect(parseReport({ ...good, game: 'unmasked', players: 2, settings: { board: 50 } })).not.toBeNull();
    expect(parseReport({ ...good, game: 'trace', players: 5, settings: { board: 48 } })).not.toBeNull();
    expect(parseReport({ ...good, game: 'lineup', players: 4, settings: { prompt: 'Aura', cards: 8 } })).not.toBeNull();
    expect(parseReport({ ...good, game: 'bluff', players: 6, settings: { rounds: 2 } })).not.toBeNull();
    expect(parseReport({ ...good, game: 'bluff', players: 7, settings: { rounds: 2 } })).toBeNull();
  });
});

describe('records', () => {
  it('round-trip and stay small', () => {
    const text = record(parseReport(good), Date.UTC(2026, 11, 22, 14), 'EG');
    expect(text.length).toBeLessThan(150);
    expect(readRecord(text)).toMatchObject({ game: 'matchup', finished: true, seconds: 246, country: 'EG', series: ['csm', 'jjk'] });
    expect(readRecord('garbage')).toBeNull();
  });

  it('country and day', () => {
    expect(country('EG')).toBe('EG');
    expect(country('<script>')).toBe('XX');
    expect(country(null)).toBe('XX');
    expect(day(Date.UTC(2026, 11, 22, 23, 59))).toBe('2026-12-22');
  });

  it('summarize', () => {
    const r = readRecord(record(parseReport(good), 0, 'EG'));
    const s = summarize([{ date: '2026-12-22', games: [r, { ...r, finished: false }] }, { date: '2026-12-21', games: [] }]);
    expect(s.days).toEqual([{ date: '2026-12-22', played: 2, matchup: 2 }, { date: '2026-12-21', played: 0 }]);
    expect(s.games.matchup).toMatchObject({ played: 2, finished: 1, averageMinutes: 4.1 });
    expect(s.series).toEqual({ csm: 2, jjk: 2 });
    expect(s.settings.matchup).toEqual({ 'size: 32': 2, 'prompt: Most aura': 2 });
  });
});

describe('the endpoint', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.test');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token');
    vi.stubEnv('GAMES_ADMIN_PASSWORD', 'correct horse');
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const command = JSON.parse(init.body);
      calls.push(command);
      return Response.json({ result: command[1].includes('LRANGE') ? [['matchup', '3'], 7, [record(parseReport(good), Date.now(), 'EG')]] : 1 });
    }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const post = (body, headers = {}) => handler.fetch(new Request('https://site.test/api/stats', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-real-ip': '1.2.3.4', 'x-vercel-ip-country': 'EG', ...headers },
  }));

  it('records a good report with one fixed script', async () => {
    expect((await post(good)).status).toBe(204);
    expect(calls).toHaveLength(1);
    const [cmd, , keys, ...rest] = calls[0];
    expect(cmd).toBe('EVAL');
    expect(keys).toBe('4');
    expect(rest[0]).toMatch(/^stats:limit:[0-9a-f]{24}$/);
    expect(rest[0]).not.toContain('1.2.3.4');
    expect(rest.slice(1, 4)).toEqual([`stats:cap:${day(Date.now())}`, `stats:day:${day(Date.now())}`, 'stats:total']);
    expect(rest[8]).toBe('matchup');
    expect(JSON.parse(rest[7])).toEqual(expect.arrayContaining(['matchup', 'EG']));
  });

  it('never reaches Redis with a bad or foreign request', async () => {
    expect((await post({ ...good, game: 'x' })).status).toBe(400);
    expect((await post('{not json')).status).toBe(400);
    expect((await post(good, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await post(good, { 'sec-fetch-site': '' })).status).toBe(403);
    expect((await post(good, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await post({ ...good, pad: 'x'.repeat(2000) })).status).toBe(413);
    expect((await handler.fetch(new Request('https://site.test/api/stats', { method: 'DELETE' }))).status).toBe(405);
    expect(calls).toEqual([]);
  });

  it('shows totals only with the password', async () => {
    const get = (auth) => handler.fetch(new Request('https://site.test/api/stats?days=7', { headers: auth ? { authorization: auth } : {} }));
    expect((await get()).status).toBe(401);
    expect((await get('Basic ' + btoa('admin:wrong'))).status).toBe(401);
    expect(calls).toEqual([]);
    const res = await get('Basic ' + btoa('admin:correct horse'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ allTime: { matchup: 3 }, unmaskedBeforeThis: 7, lastDays: 7 });
    expect(calls[0][2]).toBe('9');
  });
});
