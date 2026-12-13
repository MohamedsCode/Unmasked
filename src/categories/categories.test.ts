import { describe, expect, it } from 'vitest';
import { categories } from '.';

describe('categories', () => {
  it('have unique category ids', () => {
    const ids = categories.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const cat of categories) {
    it(`${cat.name}: unique character ids, names and https images`, () => {
      const ids = cat.characters.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(new Set(cat.characters.map((c) => c.name)).size).toBe(ids.length);
      for (const c of cat.characters) expect(c.image).toMatch(/^https:\/\//);
    });
  }
});
