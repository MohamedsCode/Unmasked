import './styles.css';
import { GuestSession, HostSession, resumeSession, type AnySession, type EndReason } from './game/session';
import { setBackdrop } from './ui/backdrop';
import { renderHome } from './ui/home';
import { RoomScreen } from './ui/room';
import { renderGames } from './ui/games';
import { isLocked } from './games';

const root = document.getElementById('app')!;

const END_MESSAGES: Record<EndReason, string> = {
  left: '',
  'not-found': 'No lobby with that code. Check the letters and try again.',
  full: 'That lobby already has two players.',
  closed: 'The host closed the lobby.',
};

let screen: RoomScreen | null = null;

const events = {
  change: () => screen?.update(),
  end: (reason: EndReason) => showHome(END_MESSAGES[reason]),
};

function enter(session: AnySession): void {
  // Drop any ?join= invite from the address bar once we are in a lobby.
  history.replaceState(null, '', '?game=unmasked');
  screen = new RoomScreen(root, session);
  screen.update();
}

function showHome(error = ''): void {
  screen = null;
  setBackdrop();
  renderHome(
    root,
    {
      create: (name) => enter(HostSession.create(name, events)),
      join: (name, code) => enter(GuestSession.join(name, code, events)),
    },
    error,
  );
}

const query = new URLSearchParams(location.search);
if (query.has('stats')) {
  // The game stats page, behind the admin password (src/ui/stats.ts).
  void import('./ui/stats').then(({ stats }) => stats(root));
} else if (isLocked(query.get('game'))) {
  // A locked game (see src/games.ts) can't be opened, even from an invite link.
  history.replaceState(null, '', location.pathname);
  renderGames(root);
} else if (query.get('game') === 'trace') {
  document.title = 'Trace';
  void import('./ui/trace').then(({ trace }) => trace(root));
} else if (query.get('game') === 'matchup') {
  document.title = 'Matchup';
  void import('./ui/matchup').then(({ matchup }) => matchup(root));
} else if (query.get('game') === 'sold') {
  document.title = 'Sold';
  void import('./ui/sold').then(({ sold }) => sold(root));
} else if (query.get('game') === 'bluff') {
  document.title = 'Bluff';
  void import('./ui/bluff').then(({ bluff }) => bluff(root));
} else if (query.get('game') === 'lineup') {
  document.title = 'Lineup';
  void import('./ui/lineup').then(({ lineup }) => lineup(root));
} else if (query.has('join') || query.get('game') === 'unmasked') {
  document.title = 'Unmasked';
  const resumed = resumeSession(events);
  if (resumed) enter(resumed);
  else showHome();
} else {
  // Back must always land on the hub, even when this tab has a saved game.
  renderGames(root);
}
