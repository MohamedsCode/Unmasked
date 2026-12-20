import type { Category } from './types';

const list: [id: string, name: string][] = [
  ['frieren', 'Frieren'],
  ['fern', 'Fern'],
  ['stark', 'Stark'],
  ['himmel', 'Himmel'],
  ['heiter', 'Heiter'],
  ['eisen', 'Eisen'],
  ['sein', 'Sein'],
  ['flamme', 'Flamme'],
  ['serie', 'Serie'],
  ['aura', 'Aura'],
  ['lugner', 'Lügner'],
  ['linie', 'Linie'],
  ['draht', 'Draht'],
  ['ubel', 'Übel'],
  ['land', 'Land'],
  ['denken', 'Denken'],
  ['lawine', 'Lawine'],
  ['methode', 'Methode'],
  ['wirbel', 'Wirbel'],
  ['sense', 'Sense'],
  ['qual', 'Qual'],
  ['genau', 'Genau'],
  ['ehre', 'Ehre'],
  ['edel', 'Edel'],
  ['kanne', 'Kanne'],
];

export const frieren: Category = {
  id: 'frieren',
  name: 'Frieren',
  characters: list.map(([id, name]) => ({ id, name, image: `/characters/frieren/${id}.webp` })),
};
