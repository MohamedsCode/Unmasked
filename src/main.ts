import './styles.css';
import { GuestSession, HostSession, resumeSession, type AnySession, type EndReason } from './game/session';
import { setBackdrop } from './ui/backdrop';
import { renderHome } from './ui/home';
import { RoomScreen } from './ui/room';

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
  if (location.search) history.replaceState(null, '', location.pathname);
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

const resumed = resumeSession(events);
if (resumed) enter(resumed);
else showHome();
