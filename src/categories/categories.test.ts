import { describe, expect, it } from 'vitest';
import { categories, categoryGroups } from '.';

describe('categories', () => {
  it('lists every playable category exactly once in the lobby', () => {
    const displayed = Object.values(categoryGroups).flat().map((c) => c.id);
    expect(displayed.sort()).toEqual(categories.map((c) => c.id).sort());
  });

  it('have unique category ids', () => {
    const ids = categories.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  const portraits = import.meta.glob('/public/characters/**/*.webp');

  for (const cat of categories) {
    it(`${cat.name}: unique character ids, names and valid image sources`, () => {
      const ids = cat.characters.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(cat.characters.map((c) => c.name)).size).toBe(ids.length);
      for (const c of cat.characters) {
        if (c.image?.startsWith('/characters/')) {
          expect(portraits[`/public${c.image}`]).toBeDefined();
        } else {
          expect(c.image).toMatch(/^https:\/\//);
        }
      }
    });
  }
});
