import { describe, expect, it } from 'vitest';
import { tracker, type Snapshot, type Stage } from './stats';

function setup() {
  const sent: { finished: boolean; seconds: number; players: number }[] = [];
  let now = 0;
  const t = tracker('trace', (_game, info, finished, seconds) => sent.push({ finished, seconds, players: info.players }), () => now);
  const at = (stage: Stage, round = 1, players = 3): Snapshot => ({ stage, round, players, series: ['jjk'], settings: { board: 24 } });
  return { t, sent, at, tick: (s: number) => (now += s * 1000) };
}

describe('stats tracker', () => {
  it('counts a round from start to finish, once', () => {
    const { t, sent, at, tick } = setup();
    t.observe(at('idle'));
    t.observe(at('playing'));
    tick(90);
    t.observe(at('playing'));
    t.observe(at('done'));
    t.observe(at('done'));
    t.end(false);
    expect(sent).toEqual([{ finished: true, seconds: 90, players: 3 }]);
  });

  it('counts each new round, and a round left early', () => {
    const { t, sent, at } = setup();
    t.observe(at('idle'));
    t.observe(at('playing', 1));
    t.observe(at('done', 1));
    t.observe(at('playing', 2));
    t.observe(at('playing', 3));
    t.observe(at('idle', 3));
    expect(sent.map((s) => s.finished)).toEqual([true, false, false]);
  });

  it('skips a game it only saw part of (joined or took over mid-way)', () => {
    const { t, sent, at } = setup();
    t.observe(at('playing'));
    t.observe(at('done'));
    expect(sent).toEqual([]);
  });

  it('start and end for single-player games', () => {
    const { t, sent, tick } = setup();
    const info = { players: 1, series: ['jjk'], settings: { size: 8 } };
    t.start(info);
    t.start(info);
    tick(5);
    t.end(true);
    t.end(true);
    expect(sent.map((s) => s.finished)).toEqual([false, true]);
  });
});
