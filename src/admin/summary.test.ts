import { describe, expect, it } from 'vitest';
import { dateKey, filter, NO_FILTERS, range, summarize, type Played } from './summary';

const now = new Date(2026, 11, 23, 15, 0);
const at = (daysAgo: number, hour = 12) => Math.floor(new Date(2026, 11, 23 - daysAgo, hour).getTime() / 1000);
const game = (o: Partial<Played>): Played => ({
  at: at(0), game: 'matchup', finished: true, seconds: 60, players: 1, series: ['jjk'], settings: { size: 8 }, device: 'computer', country: 'AE', ...o,
});
const list = [
  game({}),
  game({ at: at(1, 20), game: 'sold', finished: false, seconds: 300, players: 4, series: ['jjk', 'naruto'], settings: { prompt: 'Aura', timer: 15 }, device: 'phone', country: 'EG' }),
  game({ at: at(10), settings: { size: 32 } }),
  game({ at: at(40) }),
];
const words = (p: Played) => [p.game, p.country, ...p.series, ...Object.values(p.settings).map(String)].join(' ').toLowerCase();

describe('stats page numbers', () => {
  it('lists the days in the range, ending today', () => {
    expect(range(3, now)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23']);
    expect(dateKey(now)).toBe('2026-12-23');
  });

  it('filters by range, game, result, device, country and search', () => {
    const f = { ...NO_FILTERS, days: 30 };
    expect(filter(list, f, now, words)).toHaveLength(3);
    expect(filter(list, { ...f, days: 90 }, now, words)).toHaveLength(4);
    expect(filter(list, { ...f, game: 'sold' }, now, words)).toHaveLength(1);
    expect(filter(list, { ...f, result: 'left' }, now, words).map((p) => p.game)).toEqual(['sold']);
    expect(filter(list, { ...f, device: 'phone' }, now, words)).toHaveLength(1);
    expect(filter(list, { ...f, country: 'AE' }, now, words)).toHaveLength(2);
    expect(filter(list, { ...f, search: 'Naruto  aura' }, now, words)).toHaveLength(1);
    expect(filter(list, { ...f, search: 'nothing' }, now, words)).toHaveLength(0);
  });

  it('totals the games', () => {
    const s = summarize(filter(list, { ...NO_FILTERS, days: 30 }, now, words), 30, now);
    expect(s).toMatchObject({ played: 3, finished: 2, seconds: 140, players: 2 });
    expect(s.perDay).toHaveLength(30);
    expect(s.perDay.at(-1)).toEqual({ date: '2026-12-23', played: 1, games: [['matchup', 1]] });
    expect(s.perDay.at(-2)).toEqual({ date: '2026-12-22', played: 1, games: [['sold', 1]] });
    expect(s.hours[20]).toBe(1);
    expect(s.byGame[0]).toMatchObject({ game: 'matchup', played: 2, finished: 2, seconds: 60, players: 1 });
    expect(s.series).toEqual([['jjk', 3], ['naruto', 1]]);
    expect(s.settings.matchup.size).toEqual([['32', 1], ['8', 1]]);
    expect(s.settings.sold.prompt).toEqual([['Aura', 1]]);
    expect(s.countries).toEqual([['AE', 2], ['EG', 1]]);
    expect(s.devices).toEqual([['computer', 2], ['phone', 1]]);
  });

  it('copes with nothing at all', () => {
    const s = summarize([], 7, now);
    expect(s).toMatchObject({ played: 0, finished: 0, seconds: 0, players: 0, byGame: [] });
    expect(s.perDay.every((d) => d.played === 0)).toBe(true);
  });
});
