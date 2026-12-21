import { normalizeCode } from '../game/protocol';

const NAME_KEY = 'unmasked:name';

export interface HomeHandlers {
  create(name: string): void;
  join(name: string, code: string): void;
}

export function renderHome(root: HTMLElement, h: HomeHandlers, error = ''): void {
  const inviteCode = normalizeCode(new URLSearchParams(location.search).get('join') ?? '');
  const savedName = localStorage.getItem(NAME_KEY) ?? '';

  root.innerHTML = `
    <main class="home">
      <a class="games-back" href="./">← All games</a>
      <h1 class="wordmark">unmasked<span class="wordmark-dot">.</span></h1>
      <p class="tagline">Two players. One secret character each. Talk it out.</p>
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
    if (!v) {
      errEl.textContent = 'Enter a name first.';
      nameEl.focus();
      return null;
    }
    localStorage.setItem(NAME_KEY, v);
    return v;
  };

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
      codeEl.focus();
    } else if (act === 'back') {
      join.hidden = true;
      actions.hidden = false;
      history.replaceState(null, '', '?game=unmasked');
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
