/**
 * What a game report may contain, and how it's stored. Pure and side-effect
 * free so it can be tested without Redis. (Files starting with _ in api/ are
 * not deployed as endpoints.)
 *
 * Only known values are accepted: a report can never add new kinds of data,
 * free text, names or anything that identifies a person. Keep these lists in
 * step with the games; `npm test` (api/_stats.test.js) fails if they drift.
 */

export const SERIES = ['aot', 'bleach', 'csm', 'deadlock', 'demon-slayer', 'frieren', 'hxh', 'jjk', 'marvel', 'naruto', 'one-piece', 'overwatch'];

export const LINEUP_WORDS = ['Strength', 'GOAT', 'Bum', 'Aura', 'Glaze', 'Smell', 'Ego', 'Hygiene', 'Fraud', 'Prison', 'Intelligence', 'Racism', 'Fatphobia', 'Sexism'];

export const MATCHUP_PROMPTS = ['Best written', 'Most iconic', 'Most GOATed', 'Biggest bum', 'Most aura', 'Best character design', 'Most potential', 'Strongest', 'Biggest fraud'];

export const SOLD_PROMPTS = [
  'Strength', 'Intelligence', 'Speed', 'Battle IQ', 'Abilities', 'Potential', 'Durability', 'Team fight',
  'Aura', 'Drip', 'Character design', 'Attractiveness', 'Most intimidating', 'Best transformations', 'Most iconic', 'Coolest characters',
  'Best written', 'Best backstories', 'Character development', 'Most likeable', 'Funniest', 'Most loyal', 'Best personalities', 'GOAT',
  'Biggest frauds', 'Biggest bums', 'Most overrated', 'Most glazed', 'Biggest egos', 'Most annoying', 'Most wasted potential', 'Biggest menaces',
  'Survive a zombie apocalypse', 'Pull off a bank robbery', 'Win a football tournament', 'Escape a maximum-security prison',
  'Protect the president', 'Build a criminal organization', 'Survive on a deserted island', 'Start a successful business',
  'Win a roast battle', 'Take over the world', 'Build the worst possible family', 'Win a school fight without powers',
];

/** Per game: allowed player counts and settings (a list of values, or an integer range). */
export const GAMES = {
  unmasked: { players: [2, 2], settings: { board: { min: 2, max: 999 } } },
  trace: { players: [2, 5], settings: { board: { min: 2, max: 999 } } },
  lineup: { players: [2, 4], settings: { prompt: LINEUP_WORDS, cards: { min: 6, max: 10 } } },
  bluff: { players: [3, 6], settings: { rounds: [1, 2, 3] } },
  matchup: { players: [1, 1], settings: { size: [8, 16, 32, 64], prompt: [...MATCHUP_PROMPTS, 'custom'] } },
  sold: { players: [2, 6], settings: { prompt: [...SOLD_PROMPTS, 'custom'], timer: [15, 20] } },
};

export const DEVICES = ['phone', 'computer'];

/** Longest game worth recording; anything longer is clamped. */
export const MAX_SECONDS = 4 * 60 * 60;

/** Reports are tiny; anything bigger is refused before it's parsed. */
export const MAX_BODY = 1024;

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const plain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const sameKeys = (o, keys) => Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

function settingOk(rule, value) {
  if (Array.isArray(rule)) return rule.includes(value);
  return isInt(value, rule.min, rule.max);
}

/**
 * Check a report from a browser. Returns the cleaned report, or null if
 * anything is off: unknown keys, unknown values, wrong types or ranges.
 */
export function parseReport(input) {
  if (!plain(input) || !sameKeys(input, ['game', 'players', 'series', 'settings', 'finished', 'seconds', 'device'])) return null;
  const { game, players, series, settings, finished, seconds, device } = input;
  if (typeof game !== 'string' || !Object.hasOwn(GAMES, game)) return null;
  const spec = GAMES[game];
  if (!isInt(players, spec.players[0], spec.players[1])) return null;
  if (!Array.isArray(series) || series.length < 1 || series.length > SERIES.length) return null;
  if (new Set(series).size !== series.length || !series.every((s) => SERIES.includes(s))) return null;
  const keys = Object.keys(spec.settings);
  if (!plain(settings) || !sameKeys(settings, keys) || !keys.every((k) => settingOk(spec.settings[k], settings[k]))) return null;
  if (typeof finished !== 'boolean' || !Number.isFinite(seconds) || seconds < 0) return null;
  if (!DEVICES.includes(device)) return null;
  return {
    game, players, finished, device,
    series: [...series].sort(),
    settings: Object.fromEntries(keys.map((k) => [k, settings[k]])),
    seconds: Math.min(MAX_SECONDS, Math.round(seconds)),
  };
}

/** Two capital letters from Vercel's country header, or "XX" if unknown. */
export const country = (header) => (typeof header === 'string' && /^[A-Z]{2}$/.test(header) ? header : 'XX');

/** UTC date, e.g. "2026-12-22". */
export const day = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * One stored game: a compact JSON array, about 100 bytes.
 * [unix seconds, game, finished 0/1, seconds, players, series, settings, device, country]
 */
export const record = (r, ms, where) =>
  JSON.stringify([Math.floor(ms / 1000), r.game, r.finished ? 1 : 0, r.seconds, r.players, r.series, r.settings, r.device, where]);

/** Read a stored game back; null if it doesn't look like one. */
export function readRecord(text) {
  try {
    const [at, game, done, seconds, players, series, settings, device, where] = JSON.parse(text);
    if (!Object.hasOwn(GAMES, game)) return null;
    return { at, game, finished: done === 1, seconds, players, series, settings, device, country: where };
  } catch {
    return null;
  }
}

/** Totals for the admin view: per day, per game, and what was picked. */
export function summarize(days) {
  const out = { days: [], games: {}, series: {}, countries: {}, devices: {}, settings: {} };
  const bump = (o, k, by = 1) => (o[k] = (o[k] ?? 0) + by);
  for (const { date, games } of days) {
    const perGame = {};
    for (const g of games) {
      bump(perGame, g.game);
      const total = (out.games[g.game] ??= { played: 0, finished: 0, seconds: 0, players: {} });
      total.played++;
      if (g.finished) total.finished++;
      total.seconds += g.seconds;
      bump(total.players, g.players);
      for (const s of g.series) bump(out.series, s);
      bump(out.countries, g.country);
      bump(out.devices, g.device);
      for (const [k, v] of Object.entries(g.settings)) bump((out.settings[g.game] ??= {}), `${k}: ${v}`);
    }
    out.days.push({ date, played: games.length, ...perGame });
  }
  for (const g of Object.values(out.games)) {
    g.averageMinutes = g.played ? Math.round((g.seconds / g.played / 60) * 10) / 10 : 0;
    delete g.seconds;
  }
  return out;
}
