import './games.css';
import { isLocked, unlocksAt } from '../games';
import { setBackdrop } from './backdrop';
import { icons } from './icons';

const games = [
  {
    id: 'unmasked', players: '2 players',
    description: 'You each pick a secret character, then ask yes‑or‑no questions until one of you guesses who the other picked.',
    action: 'Play',
  },
  {
    id: 'trace', players: '2–5 players',
    description: 'One player picks a secret character and drops clues like “similar to Gojo”. Everyone else races to guess who it is.',
    action: 'Play',
  },
  {
    id: 'lineup', players: '2–4 players',
    description: 'Everyone puts the same cards in order by a word like “Aura”. Score a point for every card you place where the Judge did.',
    action: 'Play',
  },
  {
    id: 'bluff', players: '3–6 players',
    description: 'Everyone gets the same character except one player. Take turns giving clues, then vote out the impostor.',
    action: 'Play',
  },
  {
    id: 'matchup', players: '1 player',
    description: 'Pick between two characters at a time until one is left. Best played with friends arguing over every pick.',
    action: 'Play',
  },
  {
    id: 'sold', players: '2–6 players',
    description: 'Bid against your friends in secret and build the best team with 1,000 coins.',
    action: 'Play',
  },
];

const people = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
  <circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.3 3.3 0 0 1 0 6.3M18 14q4 1 4 6"/>
</svg>`;

/** A game's card: a link to play it, or, if it's locked (src/games.ts), a card with a lock and no link. */
function card(game: (typeof games)[number]): string {
  const locked = isLocked(game.id);
  const body = `
    <div class="game-art"><img src="/${game.id}.svg" alt=""></div>
    <div class="game-body">
      <h2 class="game-logo">${game.id}<span aria-hidden="true">.</span></h2>
      <p class="game-pitch">${game.description}</p>
      <div class="game-foot">
        <span class="game-players">${people}${game.players}</span>
        ${locked
          ? `<span class="game-lock" role="img" aria-label="Locked">${icons.lock}</span>`
          : `<span class="game-cta">${game.action}<span aria-hidden="true">→</span></span>`}
      </div>
    </div>`;
  return locked
    ? `<div class="game-card ${game.id} is-locked" aria-disabled="true">${body}</div>`
    : `<a class="game-card ${game.id}" href="?game=${game.id}">${body}</a>`;
}

/** Games per row on a wide screen; matches .game-list in games.css. */
const PER_ROW = 3;

/**
 * Fills the rest of an incomplete last row, so the grid always ends square.
 * `--span` is how many empty slots it covers on a wide screen.
 */
function comingSoon(count: number): string {
  const empty = (PER_ROW - (count % PER_ROW)) % PER_ROW;
  if (!empty) return '';
  return `<div class="game-card is-soon" style="--span: ${empty}">
    <div class="game-body">
      <h2 class="game-logo">coming soon<span aria-hidden="true">.</span></h2>
      <p class="game-pitch">More games are on the way.</p>
    </div>
  </div>`;
}

export function renderGames(root: HTMLElement): void {
  setBackdrop();
  root.innerHTML = `
    <main class="games">
      <h1>Choose a game<span class="games-dot" aria-hidden="true">.</span></h1>
      <div class="game-list">
        ${games.map((game) => card(game)).join('')}
        ${comingSoon(games.length)}
      </div>
    </main>`;
  // A game unlocking while the hub is open shows up without a reload.
  const next = Math.min(...games.map((g) => unlocksAt(g.id) ?? Infinity).filter((t) => t > Date.now()));
  if (next - Date.now() < 2 ** 31 - 1) {
    setTimeout(() => { if (root.querySelector('.games')) renderGames(root); }, next - Date.now() + 250);
  }
  // The dot takes the colour of the last game pointed at (or focused). It isn't saved anywhere.
  const dot = root.querySelector<HTMLElement>('.games-dot')!;
  const tint = (e: Event) => {
    const card = (e.target as Element).closest?.('.game-card:not(.is-soon)');
    if (card) dot.style.color = getComputedStyle(card).getPropertyValue('--ink');
  };
  root.querySelector('.game-list')!.addEventListener('pointerover', tint);
  root.querySelector('.game-list')!.addEventListener('focusin', tint);
}
