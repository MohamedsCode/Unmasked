import './games.css';

const games = [
  {
    id: 'unmasked', players: '2 players',
    description: 'Ask yes-or-no questions to uncover your friend’s secret character.',
    detail: 'Pick a character each, then rule out faces as you talk. Play on a call or side by side.',
    action: 'Play Unmasked',
  },
  {
    id: 'trace', players: '2–5 players',
    description: 'Follow one player’s visual clues and race to identify the secret character.',
    detail: 'One clue per turn, one guess each. The first correct guess wins.',
    action: 'Preview Trace',
  },
];

const people = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
  <circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.3 3.3 0 0 1 0 6.3M18 14q4 1 4 6"/>
</svg>`;

function scenery(): string {
  return `<div class="backdrop games-scene" aria-hidden="true">
    <div class="games-drift"></div><div class="backdrop-grain"></div>
  </div>`;
}

function logo(id: string): string {
  return `<div class="game-art"><img src="/${id}.svg" alt=""><div class="backdrop-grain"></div></div>
    <h2 class="game-logo">${id}<span>.</span></h2>`;
}

export function renderGames(root: HTMLElement): void {
  root.innerHTML = `${scenery()}
    <main class="games">
      <h1>Choose a game</h1>
      <div class="game-list">
        ${games.map(game => `
          <a class="game-choice ${game.id}" href="?game=${game.id}">
            ${logo(game.id)}
            <p class="game-summary">${game.description}</p>
            <p class="game-count">${people}${game.players}</p>
            <div class="game-more"><p>${game.detail}</p></div>
            <div class="game-action">${game.action}<span aria-hidden="true">→</span></div>
          </a>`).join('')}
      </div>
    </main>`;
}

export function renderTrace(root: HTMLElement): void {
  root.innerHTML = `${scenery()}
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
