/**
 * The stats page's numbers: filtering the recorded games and totalling them.
 * Pure, so it's tested without a browser. Games come from /api/stats (see
 * api/_stats.js readRecord); dates are the viewer's local dates.
 */
export interface Played {
  /** Unix seconds. */
  at: number;
  game: string;
  finished: boolean;
  seconds: number;
  players: number;
  series: string[];
  settings: Record<string, string | number>;
  device: string;
  country: string;
}

export interface Filters {
  /** The last this many days, today included. */
  days: number;
  game: string;
  result: '' | 'finished' | 'left';
  device: string;
  country: string;
  search: string;
}

export const NO_FILTERS: Omit<Filters, 'days'> = { game: '', result: '', device: '', country: '', search: '' };

const pad = (n: number) => String(n).padStart(2, '0');
/** A local date as YYYY-MM-DD. */
export const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The dates in the range, oldest first, ending today. */
export function range(days: number, now: Date): string[] {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i));
    return dateKey(d);
  });
}

/** Games that match every filter. `words(game)` is the text the search looks through. */
export function filter(list: readonly Played[], f: Filters, now: Date, words: (p: Played) => string): Played[] {
  const first = range(f.days, now)[0];
  const q = f.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((p) =>
    dateKey(new Date(p.at * 1000)) >= first &&
    (!f.game || p.game === f.game) &&
    (!f.result || (f.result === 'finished') === p.finished) &&
    (!f.device || p.device === f.device) &&
    (!f.country || p.country === f.country) &&
    (!q.length || q.every((w) => words(p).includes(w))));
}

/** Counts, most first (ties alphabetically). */
const ranked = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const bump = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
const average = (total: number, n: number) => (n ? total / n : 0);

export interface GameRow { game: string; played: number; finished: number; seconds: number; players: number }

export interface Summary {
  played: number;
  finished: number;
  /** Average length, in seconds. */
  seconds: number;
  /** Average players per game. */
  players: number;
  perDay: { date: string; played: number; games: [string, number][] }[];
  /** Games started in each hour of the day (local time). */
  hours: number[];
  byGame: GameRow[];
  series: [string, number][];
  /** Per game, per setting: how often each value was picked. */
  settings: Record<string, Record<string, [string, number][]>>;
  countries: [string, number][];
  devices: [string, number][];
}

export function summarize(list: readonly Played[], days: number, now: Date): Summary {
  const dates = range(days, now);
  const perDay = new Map(dates.map((d) => [d, new Map<string, number>()]));
  const hours = Array<number>(24).fill(0);
  const games = new Map<string, GameRow>();
  const series = new Map<string, number>();
  const settings = new Map<string, Map<string, Map<string, number>>>();
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  let finished = 0, seconds = 0, players = 0;
  for (const p of list) {
    const when = new Date(p.at * 1000);
    const day = perDay.get(dateKey(when));
    if (day) bump(day, p.game);
    hours[when.getHours()]++;
    if (p.finished) finished++;
    seconds += p.seconds;
    players += p.players;
    const row = games.get(p.game) ?? { game: p.game, played: 0, finished: 0, seconds: 0, players: 0 };
    row.played++;
    if (p.finished) row.finished++;
    row.seconds += p.seconds;
    row.players += p.players;
    games.set(p.game, row);
    for (const s of p.series) bump(series, s);
    const mine = settings.get(p.game) ?? new Map<string, Map<string, number>>();
    for (const [k, v] of Object.entries(p.settings)) {
      const values = mine.get(k) ?? new Map<string, number>();
      bump(values, String(v));
      mine.set(k, values);
    }
    settings.set(p.game, mine);
    bump(countries, p.country);
    bump(devices, p.device);
  }
  return {
    played: list.length, finished,
    seconds: average(seconds, list.length), players: average(players, list.length),
    perDay: dates.map((date) => {
      const g = perDay.get(date)!;
      return { date, played: [...g.values()].reduce((a, b) => a + b, 0), games: ranked(g) };
    }),
    hours,
    byGame: [...games.values()].map((r) => ({ ...r, seconds: average(r.seconds, r.played), players: average(r.players, r.played) }))
      .sort((a, b) => b.played - a.played || a.game.localeCompare(b.game)),
    series: ranked(series),
    settings: Object.fromEntries([...settings].map(([g, m]) => [g, Object.fromEntries([...m].map(([k, v]) => [k, ranked(v)]))])),
    countries: ranked(countries),
    devices: ranked(devices),
  };
}
