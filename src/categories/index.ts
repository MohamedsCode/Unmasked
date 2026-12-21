import { categories, characterKey } from './catalog';
import type { Category, Character } from './types';
export * from './catalog';

export interface BoardCharacter extends Character {
  key: string;
  category: Category;
}

const byKey = new Map<string, BoardCharacter>(
  categories.flatMap((cat) =>
    cat.characters.map((ch): [string, BoardCharacter] => [characterKey(cat, ch), { ...ch, key: characterKey(cat, ch), category: cat }]),
  ),
);

export const lookupCharacter = (key: string | null | undefined) => (key ? byKey.get(key) : undefined);

// Adding posters/<category-id>.webp automatically replaces the portrait fallback.
const posters = import.meta.glob<string>('./posters/*.webp', { eager: true, import: 'default' });

export function categoryPoster(category: Category): string | undefined {
  return posters[`./posters/${category.id}.webp`]
    ?? (category.id === 'marvel' ? lookupCharacter('marvel:spider-man-peter-parker')?.image : category.characters[0]?.image);
}

export type { Category, Character } from './types';
