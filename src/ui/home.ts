import { normalizeCode } from '../game/protocol';
import { playerName } from '../game/validation';
import type { Game } from './kit';

const NAME_KEY = 'unmasked:name';

export interface HomeHandlers {
  create(name: string): void;
  join(name: string, code: string): void;
}

const TAGLINES: Record<Game, string> = {
  unmasked: 'Two players. One secret character each. Talk it out.',
  trace: '2\u20135 players. Follow the clues. Be first to name the character.',
  lineup: '2\u20135 players. Order the cards the way the Judge would.',
};

export function renderHome(root: HTMLElement, h: HomeHandlers, error = '', game: Game = 'unmasked'): void {
  const inviteCode = normalizeCode(new URLSearchParams(location.search).get('join') ?? '');
  const savedName = localStorage.getItem(NAME_KEY) ?? '';

  root.innerHTML = `
    <main class="home ${game === 'unmasked' ? '' : game}">
      <a class="games-back" href="./">← All games</a>
      <h1 class="wordmark">${game}<span class="wordmark-dot">.</span></h1>
      <p class="tagline">${TAGLINES[game]}</p>
      <form class="home-form panel" novalidate>
        <label class="label" for="name">Your name</label>
        <input id="name" class="field" maxlength="20" autocomplete="nickname" spellcheck="false" required />
        <div class="home-actions" ${inviteCode ? 'hidden' : ''}>
          <button type="button" class="btn btn-primary" data-act="create">Create lobby</button>
          <button type="button" class="btn" data-act="show-join">Join lobby</button>
        </div>
        <div class="join" ${inviteCode ? '' : 'hidden'}>
          <label class="label" for="code">Lobby code</label>
          <div class="join-row">
            <input id="code" class="field field-code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" />
            <button type="submit" class="btn btn-primary">Join</button>
          </div>
          <button type="button" class="link" data-act="back">Create a lobby instead</button>
        </div>
        <p class="error" role="alert"></p>
      </form>
    </main>`;

  const form = root.querySelector('form')!;
  const nameEl = root.querySelector<HTMLInputElement>('#name')!;
  const codeEl = root.querySelector<HTMLInputElement>('#code')!;
  const actions = root.querySelector<HTMLElement>('.home-actions')!;
  const join = root.querySelector<HTMLElement>('.join')!;
  const errEl = root.querySelector<HTMLElement>('.error')!;

  nameEl.value = savedName;
  codeEl.value = inviteCode;
  errEl.textContent = error;
  if (!savedName) nameEl.focus();
  else if (inviteCode) form.querySelector<HTMLButtonElement>('[type=submit]')!.focus();

  const name = (): string | null => {
    const v = nameEl.value.trim();
    if (!playerName.safeParse(v).success) {
      errEl.textContent = v ? 'Use up to 20 characters without angle brackets or control characters.' : 'Enter a name first.';
      nameEl.focus();
      return null;
    }
    localStorage.setItem(NAME_KEY, v);
    return v;
  };

  codeEl.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text').trim();
    if (!text) return;
    event.preventDefault();
    const pasted = URL.canParse(text) ? new URL(text).searchParams.get('join') : text;
    const letters = pasted?.replace(/[\s-]/g, '') ?? '';
    if (!/^[A-Za-z]{4}$/.test(letters)) {
      errEl.textContent = 'Paste a four-letter code or invite link.';
      return;
    }
    codeEl.value = normalizeCode(letters);
    errEl.textContent = '';
  });
  codeEl.addEventListener('input', () => {
    codeEl.value = normalizeCode(codeEl.value);
    errEl.textContent = '';
  });
  nameEl.addEventListener('input', () => (errEl.textContent = ''));

  form.addEventListener('click', (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'create') {
      const n = name();
      if (n) h.create(n);
    } else if (act === 'show-join') {
      actions.hidden = true;
      join.hidden = false;
      (nameEl.value.trim() ? codeEl : nameEl).focus();
    } else if (act === 'back') {
      join.hidden = true;
      actions.hidden = false;
      errEl.textContent = '';
      form.querySelector<HTMLButtonElement>('[data-act=create]')!.focus();
      history.replaceState(null, '', '?game=' + game);
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (join.hidden) {
      const n = name();
      if (n) h.create(n);
      return;
    }
    const n = name();
    if (!n) return;
    const code = normalizeCode(codeEl.value);
    if (code.length !== 4) {
      errEl.textContent = 'Lobby codes are 4 letters.';
      codeEl.focus();
      return;
    }
    h.join(n, code);
  });
}
