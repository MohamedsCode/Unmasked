import './games.css';
import { setBackdrop } from './backdrop';

const games = [
  {
    id: 'unmasked', players: '2 players',
    description: 'You each pick a secret character, then ask yes‑or‑no questions until one of you guesses who the other picked.',
    action: 'Play',
  },
  {
    id: 'trace', players: '2–5 players',
    description: 'One player picks a secret character and drops clues like “similar to Gojo”. Everyone else races to guess who it is.',
    action: 'Preview',
  },
];

const people = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
  <circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.3 3.3 0 0 1 0 6.3M18 14q4 1 4 6"/>
</svg>`;

export function renderGames(root: HTMLElement): void {
  setBackdrop();
  root.innerHTML = `
    <main class="games">
      <h1>Choose a game</h1>
      <div class="game-list">
        ${games.map((game) => `
          <a class="game-card ${game.id}" href="?game=${game.id}">
            <div class="game-art"><img src="/${game.id}.svg" alt=""></div>
            <div class="game-body">
              <h2 class="game-logo">${game.id}<span aria-hidden="true">.</span></h2>
              <p class="game-pitch">${game.description}</p>
              <div class="game-foot">
                <span class="game-players">${people}${game.players}</span>
                <span class="game-cta">${game.action}<span aria-hidden="true">→</span></span>
              </div>
            </div>
          </a>`).join('')}
        <div class="game-card soon" aria-disabled="true">
          <div class="game-art"><img src="/soon.svg" alt=""></div>
          <div class="game-body">
            <h2 class="game-logo">coming soon<span aria-hidden="true">.</span></h2>
          </div>
        </div>
      </div>
    </main>`;
}

export function renderTrace(root: HTMLElement): void {
  setBackdrop();
  root.innerHTML = `
    <main class="home trace">
      <a class="games-back" href="./">← All games</a>
      <h1 class="wordmark">trace<span>.</span></h1>
      <p class="tagline">2–5 players · Coming soon</p>
      <section class="panel">
        <h2>How to play</h2>
        <p>One player picks a secret character. Everyone else sees the same board of suspects.</p>
        <p>Each turn, the clue giver shows another character and says “similar to” or “different from”. Is it the hair, their powers, or something else?</p>
        <p>Rule out faces privately and make one guess per turn. The first correct guess wins.</p>
      </section>
    </main>`;
}
