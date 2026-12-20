import { describe, expect, it } from 'vitest';
import { categories } from '../categories';
import type { Category } from '../categories';
import { allocate, buildBoard } from './board';

const cat = (id: string, n: number): Category => ({
  id,
  name: id,
  characters: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `${id} ${i}` })),
});

describe('allocate', () => {
  it('splits evenly', () => {
    expect(allocate([30, 30, 30], 45)).toEqual([15, 15, 15]);
  });

  it('gives a small category everything and spreads its slack', () => {
    expect(allocate([5, 30, 30], 45)).toEqual([5, 20, 20]);
  });

  it('hands out the remainder one at a time', () => {
    expect(allocate([30, 30, 30], 46)).toEqual([16, 15, 15]);
    expect(allocate([30, 30, 30], 2)).toEqual([1, 1, 0]);
  });

  it('never exceeds what exists', () => {
    expect(allocate([3, 4], 100)).toEqual([3, 4]);
  });
});

describe('buildBoard', () => {
  it('draws the requested number, evenly, without duplicates', () => {
    const board = buildBoard([cat('a', 30), cat('b', 30), cat('c', 30)], 45);
    expect(board).toHaveLength(45);
    expect(new Set(board).size).toBe(45);
    for (const id of ['a', 'b', 'c']) expect(board.filter((k) => k.startsWith(`${id}:`))).toHaveLength(15);
  });

  it('reshuffles full rosters each round while keeping categories grouped', () => {
    const cats = [cat('a', 2), cat('b', 2)];
    expect(buildBoard(cats, null, () => 0)).toEqual(['a:c1', 'a:c0', 'b:c1', 'b:c0']);
    expect(buildBoard(cats, null, () => 0.9)).toEqual(['a:c0', 'a:c1', 'b:c0', 'b:c1']);
  });

  it('keeps the shuffled order when selecting a subset', () => {
    expect(buildBoard([cat('a', 4)], 2, () => 0.4)).toEqual(['a:c2', 'a:c0']);
  });

  it('is random', () => {
    const cats = [categories[0]];
    const boards = new Set(Array.from({ length: 5 }, () => buildBoard(cats, 10).join()));
    expect(boards.size).toBeGreaterThan(1);
  });
});
