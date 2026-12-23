import { describe, expect, it } from 'vitest';
import { getCategories } from '../categories/catalog';
import { cleanPrompt, isCleanPrompt, PROMPT_MAX, prompts } from './prompts';
import { POPULAR_COUNT, POPULAR_WEIGHT, weights, champion, create, current, matchesOf, pick, playable, restart, road, roundName, rounds, standings, undo, SIZES, type Tournament } from './tournament';

const playAll = (t: Tournament, side: (i: number) => 0 | 1 = () => 0) => {
  let i = 0;
  while (current(t)) t = pick(t, side(i++));
  return t;
};

describe('Matchup', () => {
  it('has exactly the nine prompts', () => {
    expect(prompts).toEqual(['Best written', 'Most iconic', 'Most GOATed', 'Biggest bum', 'Most aura',
      'Best character design', 'Most potential', 'Strongest', 'Biggest fraud']);
  });

  it.each(SIZES)('plays a %i-character tournament to one champion in size - 1 picks', (size) => {
    let t = create(['jjk', 'naruto'], size, 'Strongest', 0);
    expect(new Set(t.entrants).size).toBe(size);
    t = playAll(t, (i) => (i % 2) as 0 | 1);
    expect(t.picks).toHaveLength(matchesOf(size));
    expect(t.entrants).toContain(champion(t));
    expect(rounds(t)).toHaveLength(Math.log2(size));
  });

  it('spreads characters evenly across the series', () => {
    const t = create(['jjk', 'naruto', 'bleach', 'aot'], 32, 'Strongest', 0);
    for (const s of ['jjk', 'naruto', 'bleach', 'aot']) expect(t.entrants.filter((k) => k.startsWith(s + ':'))).toHaveLength(8);
  });

  it('makes each series\' top 20 30% likelier to be drawn', () => {
    const cat = getCategories(['naruto'])[0];
    const w = weights(cat);
    const top = new Set(cat.characters.slice(0, POPULAR_COUNT).map((c) => 'naruto:' + c.id));
    for (const x of w) expect(x.weight).toBe(top.has(x.key) ? POPULAR_WEIGHT : 1);
    expect(POPULAR_WEIGHT).toBe(1.3);
    let hits = 0;
    for (let i = 0; i < 300; i++) hits += create(['naruto'], 8, 'Strongest', 0).entrants.filter((k) => top.has(k)).length;
    const even = (300 * 8 * POPULAR_COUNT) / cat.characters.length;
    expect(hits).toBeGreaterThan(even);
  });

  it('only offers sizes the series can fill', () => {
    expect(playable(['csm'])).toEqual([8, 16]);
    expect(playable(['jjk', 'csm'])).toEqual([8, 16, 32, 64]);
    expect(() => create(['csm'], 32, 'Strongest', 0)).toThrow();
  });

  it('pairs winners into the next round in bracket order', () => {
    let t = create(['jjk'], 8, 'Strongest', 0);
    t = pick(pick(pick(pick(t, 0), 1), 0), 1);
    const pos = current(t)!;
    expect(pos.round).toBe(1);
    expect(pos.left).toBe(t.entrants[0]);
    expect(pos.right).toBe(t.entrants[3]);
  });

  it('undoes across round boundaries and rebuilds the same bracket', () => {
    let t = create(['jjk'], 8, 'Strongest', 0);
    t = pick(pick(pick(pick(t, 0), 0), 0), 0);
    expect(rounds(t)[1][1].right).toBe(t.entrants[6]);
    t = undo(t);
    expect(current(t)).toMatchObject({ round: 0, match: 3 });
    t = pick(t, 1);
    // The changed pick flows into the next round; nothing else moves.
    expect(rounds(t)[1][1].right).toBe(t.entrants[7]);
    expect(rounds(t)[1][0]).toMatchObject({ left: t.entrants[0], right: t.entrants[2] });
  });

  it('lists the champion’s road and the final four', () => {
    const t = playAll(create(['jjk'], 16, 'Strongest', 0));
    expect(road(t)).toHaveLength(4);
    expect(new Set(standings(t)).size).toBe(4);
    expect(standings(t)[0]).toBe(champion(t));
  });

  it('keeps the bracket for a new prompt', () => {
    const t = playAll(create(['jjk'], 8, 'Strongest', 0));
    const again = restart(t, 'Most aura');
    expect(again.entrants).toEqual(t.entrants);
    expect(again.picks).toEqual([]);
    expect(again.prompt).toBe('Most aura');
  });

  it('names rounds', () => {
    expect([32, 16, 8, 4, 2, 1].map(roundName)).toEqual(['Round of 64', 'Round of 32', 'Round of 16', 'Quarterfinals', 'Semifinals', 'Final']);
  });

  it('cleans custom prompts', () => {
    expect(cleanPrompt('  Best  villain arc ')).toBe('Best villain arc ');
    expect(cleanPrompt('<b>Most</b> "evil" 😈')).toBe('bMostb evil ');
    expect(cleanPrompt('Who’d win?! & why, really.')).toBe('Who’d win?! & why, really.');
    expect([...cleanPrompt('x'.repeat(100))]).toHaveLength(PROMPT_MAX);
    expect(cleanPrompt('-- ?? Hi')).toBe('Hi');
    expect(isCleanPrompt('Best villain arc')).toBe(true);
    expect(isCleanPrompt('Best villain arc ')).toBe(false);
    expect(isCleanPrompt('<script>')).toBe(false);
    expect(isCleanPrompt('?!')).toBe(false);
    for (const p of prompts) expect(isCleanPrompt(p)).toBe(true);
  });
});
