/**
 * Lineup prompts. Each round shows "Order them based on: <word>", with `low`
 * on the left end of the track and `high` on the right.
 *
 * `best` is the flattering end. The protected characters (see rules.ts) are
 * always placed there. `best: null` means no protected placement for that
 * word: those characters move like any other card.
 *
 * Add a prompt by appending to the list. Prompt ids are their index, which is
 * sent between players, so don't reorder or remove prompts in a release.
 */
export interface Prompt {
  word: string;
  low: string;
  high: string;
  best: 'low' | 'high' | null;
}

export const prompts: readonly Prompt[] = [
  { word: 'Strength', low: 'Weakest', high: 'Strongest', best: 'high' },
  { word: 'GOAT', low: 'Least goated', high: 'Most goated', best: 'high' },
  { word: 'Bum', low: 'Least bum', high: 'Biggest bum', best: 'low' },
  { word: 'Aura', low: 'Least aura', high: 'Most aura', best: 'high' },
  { word: 'Zombie apocalypse', low: 'Dies first', high: 'Last one standing', best: 'high' },
  { word: 'Horror movie', low: 'Dies first', high: 'Last one standing', best: 'high' },
  { word: 'Glaze', low: 'Not glazed enough', high: 'Overly glazed', best: 'low' },
  { word: 'Smell', low: 'Stinks', high: 'Smells amazing', best: 'high' },
  { word: 'Ego', low: 'Humble', high: 'Egotistical', best: 'low' },
  { word: 'Hygiene', low: 'Showers yearly', high: 'Showers twice a day', best: 'high' },
  { word: 'Fraud', low: 'Generational fraud', high: 'Stands on business', best: 'high' },
  { word: 'Prison', low: 'Drops the soap', high: 'Runs the prison', best: 'high' },
  { word: 'Intelligence', low: 'Room temperature IQ', high: 'Actual genius', best: 'high' },
  { word: 'Racism', low: 'Treats everyone equally', high: 'Invented segregation', best: null },
];
