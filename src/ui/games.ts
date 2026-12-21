import './games.css';
import { categories } from '../categories';
import { traceArt, unmaskedArt } from './art';
import { setBackdrop } from './backdrop';

interface Game {
  id: 'unmasked' | 'trace';
  art: string;
  players: string;
  status: { label: string; live: boolean };
  pitch: string;
  detail: string;
  action: string;
}

const games: Game[] = [
  {
    id: 'unmasked',
    art: unmaskedArt,
    players: '2 players',
    status: { label: 'Ready to play', live: true },
    pitch: 'Ask yes-or-no questions to uncover your friend’s secret character.',
    detail: 'Pick a character each, then rule out faces as you talk.',
    action: 'Play now',
  },
  {
    id: 'trace',
    art: traceArt,
    players: '2–5 players',
    status: { label: 'Coming soon', live: false },
    pitch: 'Follow one player’s visual clues and race to name the secret character.',
    detail: 'One clue per turn, one guess each. First correct guess wins.',
    action: 'How it works',
  },
];

const people = `<svg class="icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
  <circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.3 3.3 0 0 1 0 6.3M18 14q4 1 4 6"/>
</svg>`;

const arrow = `<svg class="icon" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>`;

function card(game: Game, i: number): string {
  return `
    <a class="game-card ${game.id}" href="?game=${game.id}" style="--i:${i}"
       aria-labelledby="${game.id}-name ${game.id}-status" aria-describedby="${game.id}-pitch">
      <div class="game-art">
        ${game.art}
        <div class="backdrop-grain"></div>
        <span class="game-status${game.status.live ? ' is-live' : ''}" id="${game.id}-status">
          <span class="game-status-dot" aria-hidden="true"></span>${game.status.label}
        </span>
      </div>
      <div class="game-body">
        <div class="game-head">
          <h2 class="game-logo" id="${game.id}-name">${game.id}<span aria-hidden="true">.</span></h2>
          <span class="game-players">${people}${game.players}</span>
        </div>
        <p class="game-pitch" id="${game.id}-pitch">${game.pitch}</p>
        <p class="game-detail">${game.detail}</p>
        <span class="game-cta">${game.action}${arrow}</span>
      </div>
    </a>`;
}

/** Follow the pointer with a soft light, so a card answers before it is clicked. */
function spotlight(list: HTMLElement): void {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  list.addEventListener('pointermove', (e) => {
    const cardEl = (e.target as HTMLElement).closest<HTMLElement>('.game-card');
    if (!cardEl) return;
    const r = cardEl.getBoundingClientRect();
    cardEl.style.setProperty('--mx', `${e.clientX - r.left}px`);
    cardEl.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
}

export function renderGames(root: HTMLElement): void {
  setBackdrop();
  const characters = categories.reduce((n, c) => n + c.characters.length, 0);
  root.innerHTML = `
    <main class="games">
      <header class="games-intro">
        <p class="eyebrow">Guessing games for friends</p>
        <h1>Choose a game</h1>
        <p class="games-sub">Free in your browser, no sign-up. Start a lobby and send your friends the code.</p>
      </header>
      <div class="game-list">${games.map(card).join('')}</div>
      <p class="games-foot">${characters} characters from ${categories.length} series, Jujutsu Kaisen to Overwatch.</p>
    </main>`;
  spotlight(root.querySelector('.game-list')!);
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
