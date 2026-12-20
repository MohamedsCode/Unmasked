import { categoryGroups, categoryPoster, getCategories, lookupCharacter, type Category, type Character } from '../categories';
import { allocate } from '../game/board';
import type { Player, Room } from '../game/room';
import { canStartPicking, canStartPlaying } from '../game/room';
import type { AnySession, View } from '../game/session';
import { setBackdrop } from './backdrop';
import { icons } from './icons';
import { esc, initials } from './util';

/**
 * The room screen. The top section is re-rendered from the view on every
 * change; the character grid is built once per board (round) and only has its
 * state classes toggled, so images never reload or flicker.
 */
export class RoomScreen {
  private top: HTMLElement;
  private alert = document.createElement('dialog');
  private dismissedRound = -1;
  private hintRound = -1;
  private confirmation = document.createElement('dialog');
  private gridEl: HTMLElement;
  private gridFor = '';
  private cards = new Map<string, HTMLButtonElement>();

  constructor(
    root: HTMLElement,
    private session: AnySession,
  ) {
    root.innerHTML = `<div class="room"><div class="room-top"></div><div class="grid" role="group" aria-label="Characters"></div></div>`;
    this.top = root.querySelector('.room-top')!;
    this.alert.className = 'hint-alert';
    this.alert.setAttribute('aria-labelledby', 'hint-title');
    this.alert.oncancel = (event) => event.preventDefault();
    const container = root.querySelector<HTMLElement>('.room')!;
    this.confirmation.className = 'hint-alert hint-confirm';
    this.confirmation.setAttribute('aria-labelledby', 'confirm-title');
    this.confirmation.setAttribute('aria-describedby', 'confirm-copy');
    this.confirmation.innerHTML = `
      <h2 id="confirm-title">Use your hint?</h2>
      <p id="confirm-copy">You get one hint this round. Your opponent won’t know you used it.</p>
      <div class="hint-actions">
        <button class="btn" data-act="cancel-hint" autofocus>Cancel</button>
        <button class="btn hint-color" data-act="use-hint">Use hint</button>
      </div>`;
    container.append(this.alert, this.confirmation);
    this.gridEl = root.querySelector('.grid')!;
    container.addEventListener('click', (e) => this.onClick(e));
    let resizeFrame = 0;
    addEventListener('resize', () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(() => this.fitGrid());
    });
    // Board size slider: preview while dragging, commit on release.
    root.addEventListener('input', (e) => this.onLimitInput(e, false));
    root.addEventListener('change', (e) => this.onLimitInput(e, true));
  }

  update(): void {
    const v = this.session.view;
    const room = v.room;
    const focused = this.top.querySelector<HTMLElement>('.lobby :focus');
    this.top.innerHTML = room ? this.renderTop(v, room) : this.renderWaiting(v);
    if (focused && room?.phase === 'lobby') {
      const selector = focused.id === 'limit' ? '#limit' : focused.dataset.id
        ? `[data-act="category"][data-id="${focused.dataset.id}"]`
        : `[data-act="${focused.dataset.act}"]`;
      this.top.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
    }
    if (room) setBackdrop(room.categoryIds);
    if (room?.phase === 'lobby') prefetch(getCategories(room.categoryIds));
    this.updateHint(v, room);
    this.updateGrid(v, room);
    this.fitGrid();
  }

  /**
   * Size the cards so a board of up to FIT_MAX characters fits on screen with
   * no scrolling: try column counts from "cards at their largest" upward until
   * the grid's measured height fits the space below the top section.
   */
  private fitGrid(): void {
    const grid = this.gridEl;
    if (grid.hidden || this.cards.size === 0) return;
    if (this.cards.size > FIT_MAX) {
      grid.style.removeProperty('--cols');
      grid.classList.remove('is-fit');
      return;
    }
    grid.classList.add('is-fit');
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    const width = grid.clientWidth;
    const avail = innerHeight - (grid.getBoundingClientRect().top + scrollY) - FIT_BOTTOM_PAD;
    let cols = Math.max(2, Math.ceil((width + gap) / (FIT_MAX_CARD + gap)));
    const apply = (c: number) => {
      grid.style.setProperty('--cols', String(c));
      // Names are unreadable on very small cards: drop them and give the faces the room.
      grid.classList.toggle('is-compact', (width - gap * (c - 1)) / c < COMPACT_CARD);
    };
    for (; cols < FIT_MAX_COLS; cols++) {
      apply(cols);
      if (grid.offsetHeight <= avail) break;
    }
    apply(cols);
  }

  private updateHint(v: View, room: Room | null): void {
    const hint = room?.hint;
    const button = this.top.querySelector('[data-act="hint"]');
    if (!button) this.confirmation.close();
    if (button && room && this.hintRound !== room.round) {
      this.hintRound = room.round;
      button.classList.add('hint-arrival');
    }
    if (!room || !hint || hint.owner === v.meId || this.dismissedRound === room.round ||
        (hint.status !== 'pending' && hint.status !== 'exposed')) {
      this.alert.close();
      return;
    }
    const pending = hint.status === 'pending';
    const character = lookupCharacter(room.reveal[hint.owner]);
    const content = pending ? `
      <p class="eyebrow">Cheat alert</p>
      <h2 id="hint-title">Your bum ahh opponent tried cheating</h2>
      <div class="hint-actions">
        <button class="btn" data-act="forgive">Forgive them</button>
        <button class="btn btn-primary" data-act="expose">Reveal their character</button>
      </div>` : `
      <p class="eyebrow">Their character</p>
      ${character ? portrait(character, 'lg') : ''}
      <h2 id="hint-title">${character ? esc(character.name) : 'Waiting for their pick…'}</h2>
      <button class="btn btn-primary" data-act="dismiss-hint">Back to board</button>`;
    const state = pending ? 'pending' : room.reveal[hint.owner] ?? 'waiting';
    if (this.alert.open && this.alert.dataset.state === state) return;
    this.alert.classList.toggle('hint-result', !pending);
    this.alert.dataset.state = state;
    this.alert.innerHTML = content;
    if (!this.alert.open) this.alert.showModal();
    else this.alert.querySelector('button')?.focus({ preventScroll: true });
    if (pending) playSiren();
  }

  // ---------- top section ----------

  private renderWaiting(v: View): string {
    return `
      <div class="center">
        <p class="eyebrow">Lobby ${esc(v.code)}</p>
        <p class="status-line">${v.link === 'connecting' ? 'Connecting…' : 'Reconnecting…'}</p>
        <button class="btn btn-sm btn-ghost" data-act="leave">Cancel</button>
      </div>`;
  }

  private renderTop(v: View, room: Room): string {
    if (room.phase === 'lobby') return this.renderLobby(v, room);
    return `
      <header class="bar">
        <span class="bar-mark">unmasked<span class="wordmark-dot">.</span></span>
        <span class="bar-code" title="Lobby code">${esc(room.code)}</span>
        <div class="bar-players">${this.players(v, room)}</div>
        <button class="btn btn-sm btn-ghost bar-leave" data-act="leave">${icons.leave}Leave</button>
        ${v.role === 'guest' && room.hint?.owner === v.meId && room.hint.status === 'available'
          ? '<button class="btn btn-sm hint-color" data-act="hint"><span aria-hidden="true">✦</span> Hint</button>' : ''}
      </header>
      ${this.linkWarning(v)}
      <section class="stage">${this.stage(v, room)}</section>`;
  }

  private categoryPicker(room: Room): string {
    return Object.entries(categoryGroups).map(([label, group]) => {
      if (!group.length) return '';
      const buttons = group.map((c) => {
        const on = room.categoryIds.includes(c.id);
        const poster = categoryPoster(c);
        return `<button class="toggle" data-act="category" data-id="${esc(c.id)}" role="checkbox" aria-checked="${on}">
          ${poster ? `<img class="toggle-poster" src="${esc(poster)}" alt="" referrerpolicy="no-referrer" />` : ''}
          <span class="toggle-copy">
            <span class="toggle-name">${esc(c.name)}</span>
            <span class="toggle-meta">
              <span class="toggle-count">${c.characters.length} characters</span>
              <span class="check">${on ? icons.check : ''}</span>
            </span>
          </span>
        </button>`;
      }).join('');
      return `<fieldset class="category-group">
        <legend class="label">${esc(label)}</legend>
        <div class="toggles">${buttons}</div>
      </fieldset>`;
    }).join('');
  }

  private renderLobby(v: View, room: Room): string {
    const isHost = v.role === 'host';
    const chosen = getCategories(room.categoryIds);
    const total = chosen.reduce((n, c) => n + c.characters.length, 0);
    const size = boardSize(room, total);
    const setup = isHost
      ? `<div class="category-picker" role="group" aria-label="Categories">${this.categoryPicker(room)}</div>
         <div class="lobby-block">
           <div class="limit-head">
             <label for="limit">Character limit</label>
             <span class="limit-value"><strong>${size}</strong> of ${total}</span>
           </div>
           <input id="limit" class="range" type="range" min="${Math.min(MIN_BOARD, total)}" max="${total}" value="${size}" data-total="${total}" style="--pct: ${rangePct(size, Math.min(MIN_BOARD, total), total)}%" />
           <p class="hint limit-split">${esc(splitText(chosen, size))}</p>
         </div>`
      : `<div class="lobby-summary">
           <p class="label">Categories</p>
           <ul class="toggles">${chosen.map(c => `<li>${icons.check}${esc(c.name)}</li>`).join('')}</ul>
           <div class="lobby-block">
             <div class="limit-head">Character limit <span class="limit-value"><strong>${size}</strong> of ${total}</span></div>
             <p class="hint">${esc(splitText(chosen, size))}</p>
           </div>
         </div>`;

    const action = isHost
      ? `<button class="btn btn-primary btn-wide" data-act="start-picking" ${canStartPicking(room) ? '' : 'disabled'}>Start game ${icons.arrow}</button>`
      : `<p class="hint" role="status">Waiting for ${esc(room.host.name)} to start.</p>`;

    const connected = Number(this.isOnline(v, room.host)) + Number(!!room.guest && this.isOnline(v, room.guest));

    return `
      <div class="lobby">
        <header class="lobby-header">
          <span class="bar-mark">unmasked<span class="wordmark-dot">.</span></span>
          <button class="btn btn-sm lobby-leave" data-act="leave">${icons.leave}Leave lobby</button>
        </header>
        <section class="panel lobby-info" aria-label="Lobby">
          <div class="lobby-invite">
            <p class="label">Lobby code</p>
            <p class="lobby-code" aria-label="Lobby code ${esc(room.code.split('').join(' '))}">${esc(room.code)}</p>
            <button class="btn btn-wide" data-act="copy">${icons.copy}<span aria-live="polite">Copy invite link</span></button>
            ${this.linkWarning(v)}
          </div>
          <div class="lobby-seats">
            <div class="lobby-heading"><h2>Players</h2><span>${connected} / 2</span></div>
            <ul class="lobby-players" aria-live="polite">
              ${this.lobbyPlayer(v, room.host, 'Host')}
              ${room.guest ? this.lobbyPlayer(v, room.guest, 'Guest') : `<li class="lobby-empty">
                <span class="seat-avatar">${icons.player}</span>Waiting for a player…</li>`}
            </ul>
          </div>
        </section>
        <section class="panel lobby-setup" aria-label="Game setup">
          <div class="lobby-heading"><h2>Game setup</h2><span>${chosen.length} selected</span></div>
          ${setup}
          <div class="lobby-action">${action}</div>
        </section>
      </div>`;
  }

  private lobbyPlayer(v: View, p: Player, role: string): string {
    const online = this.isOnline(v, p);
    const status = online ? 'Connected' : v.link === 'connecting' ? 'Connecting…' : 'Reconnecting…';
    return `<li>
      <span class="seat-avatar" aria-hidden="true">${esc(initials(p.name))}</span>
      <div class="seat-info"><strong>${esc(p.name)}</strong><small>${role}${p.id === v.meId ? ' (you)' : ''}</small></div>
      <span class="seat-status">${dot(online)}${status}</span>
    </li>`;
  }

  private players(v: View, room: Room): string {
    const list = [room.host, room.guest].filter((p): p is Player => !!p);
    return list
      .map((p) => {
        const online = this.isOnline(v, p);
        let state = '';
        if (!online) state = 'Offline';
        else if (room.phase === 'picking') state = p.locked ? 'Locked in' : 'Choosing';
        const score = room.score[p.id] ?? 0;
        return `<span class="pl">${dot(online)}<span class="pl-name">${esc(p.name)}${
          p.id === v.meId ? ' <span class="muted">(you)</span>' : ''
        }</span><span class="pl-score" title="Rounds won" aria-label="${score} ${score === 1 ? 'win' : 'wins'}">${score}</span>${
          state ? `<span class="pl-state ${p.locked && online ? 'is-locked' : ''}">${state}</span>` : ''
        }</span>`;
      })
      .join('');
  }

  private isOnline(v: View, p: Player): boolean {
    return p.id === v.meId ? v.link === 'online' : v.opponentOnline;
  }

  private linkWarning(v: View): string {
    if (v.link === 'online') return '';
    return `<p class="warn" role="status">${v.link === 'connecting' ? 'Connecting…' : 'Connection lost. Reconnecting…'}</p>`;
  }

  private stage(v: View, room: Room): string {
    const isHost = v.role === 'host';
    const me = room.host.id === v.meId ? room.host : room.guest;
    const opp = room.host.id === v.meId ? room.guest : room.host;
    const pick = lookupCharacter(v.pick);

    if (room.phase === 'picking') {
      const locked = !!me?.locked;
      const hostBtn = isHost
        ? `<button class="btn btn-primary" data-act="start-playing" ${canStartPlaying(room) ? '' : 'disabled'}>Start round</button>`
        : '';
      const lockBtn = locked
        ? `<button class="btn" data-act="unlock">Change pick</button>`
        : `<button class="btn ${isHost ? '' : 'btn-primary'}" data-act="lock" ${pick ? '' : 'disabled'}>Lock in</button>`;
      let hint = locked ? `Locked in as ${esc(pick?.name ?? '?')}.` : pick ? `Selected ${esc(pick.name)}.` : 'Choose your secret character.';
      if (locked && opp && !opp.locked) hint += ` Waiting for ${esc(opp.name)}.`;
      else if (locked && !isHost && opp?.locked) hint += ` Waiting for ${esc(opp.name)} to start.`;
      return `
        <div class="stage-row">
          ${pick ? portrait(pick, 'sm') : ''}
          <p class="stage-text">${hint}</p>
          ${isHost ? '<button class="btn btn-ghost abort-picking" data-act="back-to-lobby">Back to lobby</button>' : ''}
          <div class="stage-actions">${lockBtn}${hostBtn}</div>
        </div>`;
    }

    if (room.phase === 'playing') {
      const left = room.board.length - v.eliminated.size;
      return `
        <div class="stage-row">
          ${pick ? portrait(pick, 'sm') : ''}
          <div class="stage-text">
            <p class="eyebrow">Your character</p>
            <p class="stage-name">${esc(pick?.name ?? 'None picked')}</p>
          </div>
          <p class="count"><strong>${left}</strong> of ${room.board.length} left</p>
          ${room.hint?.status === 'pending' && room.hint.owner === v.meId && v.opponentOnline
            ? '<p class="eyebrow">Waiting for opponent…</p>'
            : isHost ? '<div class="stage-actions"><button class="btn btn-primary" data-act="reveal">Reveal</button></div>' : ''}
        </div>`;
    }

    // reveal
    const reveal = (p: Player | null) => {
      if (!p) return '';
      const c = lookupCharacter(room.reveal[p.id]);
      return `
        <figure class="reveal-card">
          ${c ? portrait(c, 'lg') : '<div class="portrait portrait-lg portrait-wait"></div>'}
          <figcaption>
            <span class="eyebrow">${esc(p.name)}${p.id === v.meId ? ' (you)' : ''}</span>
            <span class="stage-name">${c ? esc(c.name) : 'Waiting…'}</span>
          </figcaption>
        </figure>`;
    };
    const players = [room.host, room.guest].filter((p): p is Player => !!p);
    const winnerPick = `
      <div class="winner-pick" role="group" aria-label="Who guessed right?">
        <span class="label">Who guessed right?</span>
        <div class="winner-options">${players
          .map((p) => {
            const on = room.winner === p.id;
            return `<button class="btn btn-sm ${on ? 'btn-primary' : ''}" data-act="winner" data-id="${esc(p.id)}" aria-pressed="${on}">${
              on ? icons.check : ''
            }${esc(p.name)}${p.id === v.meId ? ' (you)' : ''}</button>`;
          })
          .join('')}</div>
      </div>`;
    return `
      <div class="reveal">
        ${reveal(me)}${reveal(opp)}
      </div>
      ${winnerPick}
      ${isHost ? '<div class="reveal-actions"><button class="btn" data-act="back-to-lobby">Change categories</button><button class="btn btn-primary" data-act="play-again">Play again</button></div>' : ''}`;
  }

  // ---------- grid ----------

  private updateGrid(v: View, room: Room | null): void {
    const show = !!room && room.phase !== 'lobby';
    this.gridEl.hidden = !show;
    if (!show || !room) return;

    const boardKey = room.board.join('|');
    if (this.gridFor !== boardKey) this.buildGrid(room.board, boardKey);

    const me = room.host.id === v.meId ? room.host : room.guest;
    const picking = room.phase === 'picking';
    const canChoose = picking && !me?.locked;
    this.gridEl.dataset.phase = room.phase;

    for (const [id, el] of this.cards) {
      const out = room.phase !== 'picking' && v.eliminated.has(id);
      el.classList.toggle('is-out', out);
      el.classList.toggle('is-picked', picking && v.pick === id);
      el.disabled = picking ? !canChoose : room.phase !== 'playing';
      el.setAttribute('aria-pressed', String(picking ? v.pick === id : out));
    }
  }

  private buildGrid(board: string[], boardKey: string): void {
    this.gridFor = boardKey;
    this.cards.clear();
    const chars = board.map(lookupCharacter).filter((c) => !!c);
    const mixed = new Set(chars.map((c) => c.category.id)).size > 1;
    const frag = document.createDocumentFragment();
    let lastCat = '';
    for (const c of chars) {
      if (mixed && c.category.id !== lastCat) {
        lastCat = c.category.id;
        const head = document.createElement('p');
        head.className = 'grid-group label';
        head.textContent = c.category.name;
        frag.append(head);
      }
      const el = document.createElement('button');
      el.className = 'card';
      el.dataset.id = c.key;
      el.title = c.name;
      el.innerHTML = `${portraitInner(c)}<span class="card-name">${esc(c.name)}</span>`;
      this.cards.set(c.key, el);
      frag.append(el);
    }
    this.gridEl.replaceChildren(frag);
  }

  private onLimitInput(e: Event, commit: boolean): void {
    const el = e.target as HTMLInputElement;
    if (el.id !== 'limit' || this.session.role !== 'host') return;
    const total = Number(el.dataset.total);
    const value = Number(el.value);
    const room = this.session.view.room;
    if (!room) return;
    el.style.setProperty('--pct', `${rangePct(value, Number(el.min), total)}%`);
    el.parentElement!.querySelector('.limit-value strong')!.textContent = String(value);
    el.parentElement!.querySelector('.limit-split')!.textContent = splitText(getCategories(room.categoryIds), value);
    if (commit) this.session.setLimit(value);
  }

  // ---------- input ----------

  private onClick(e: Event): void {
    const t = e.target as HTMLElement;
    const s = this.session;
    const card = t.closest<HTMLButtonElement>('.card');
    if (card && !card.disabled) {
      const phase = s.view.room?.phase;
      if (phase === 'picking') s.choose(card.dataset.id!);
      else if (phase === 'playing') s.toggleEliminated(card.dataset.id!);
      return;
    }
    const btn = t.closest<HTMLElement>('[data-act]');
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    switch (btn.dataset.act) {
      case 'hint':
        this.confirmation.showModal();
        break;
      case 'cancel-hint':
        this.confirmation.close();
        break;
      case 'use-hint':
        this.confirmation.close();
        s.hint('use');
        break;
      case 'forgive':
      case 'expose':
        s.hint(btn.dataset.act);
        break;
      case 'dismiss-hint':
        this.dismissedRound = s.view.room!.round;
        this.alert.close();
        break;
      case 'leave':
        if (confirm('Leave this lobby?')) s.leave();
        break;
      case 'copy':
        copyInvite(btn, s.view.code);
        break;
      case 'lock':
        if (window.AudioContext) {
          audio ??= new AudioContext();
          void audio.resume();
        }
        s.setLocked(true);
        break;
      case 'unlock':
        s.setLocked(false);
        break;
      case 'winner':
        s.markWinner(btn.dataset.id!);
        break;
    }
    if (s.role !== 'host') return;
    switch (btn.dataset.act) {
      case 'category':
        s.toggleCategory(btn.dataset.id!);
        break;
      case 'start-picking':
        s.startPicking();
        break;
      case 'start-playing':
        s.startPlaying();
        break;
      case 'reveal':
        if (confirm('Reveal both characters?')) s.reveal();
        break;
      case 'play-again':
        s.playAgain();
        break;
      case 'back-to-lobby':
        if (s.view.room?.phase === 'picking' && !confirm('Return both players to the lobby? Both picks will be cleared.')) break;
        s.backToLobby();
        break;
    }
  }
}

const dot = (online: boolean) =>
  `<i class="dot ${online ? 'dot-on' : ''}" aria-hidden="true"></i>`;

let audio: AudioContext | undefined;

function playSiren(): void {
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  const start = audio.currentTime;
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(540, start);
  for (let i = 1; i <= 6; i++) {
    tone.frequency.linearRampToValueAtTime(i % 2 ? 1040 : 540, start + i * 0.26);
  }
  volume.gain.setValueAtTime(0.14, start);
  volume.gain.setValueAtTime(0.14, start + 1.45);
  volume.gain.linearRampToValueAtTime(0, start + 1.56);
  tone.connect(volume).connect(audio.destination);
  tone.start(start);
  tone.stop(start + 1.56);
}

function portraitInner(c: Character): string {
  const img = c.image
    ? `<img src="${esc(c.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()" />`
    : '';
  return `<span class="portrait"><span class="initials" aria-hidden="true">${esc(initials(c.name))}</span>${img}</span>`;
}

function portrait(c: Character, size: 'sm' | 'lg'): string {
  return portraitInner(c).replace('class="portrait"', `class="portrait portrait-${size}"`);
}

const MIN_BOARD = 4;

/** Boards up to this size are fitted to the screen; bigger ones scroll. */
const FIT_MAX = 50;
const FIT_MAX_CARD = 150;
const FIT_MAX_COLS = 30;
const COMPACT_CARD = 56;
const FIT_BOTTOM_PAD = 0; // the grid's own padding-bottom is part of its measured height

const rangePct = (value: number, min: number, max: number) => (max > min ? ((value - min) / (max - min)) * 100 : 100);

/** Characters that will be on the board: the limit, capped at what the categories hold. */
function boardSize(room: Room, total: number): number {
  return Math.min(room.limit ?? total, total);
}

/** How a board of `size` splits across categories, e.g. "15 from each category". */
function splitText(cats: Category[], size: number): string {
  if (cats.length < 2) return size === cats[0]?.characters.length ? 'Every character' : `${size} picked at random`;
  const counts = allocate(cats.map((c) => c.characters.length), size);
  if (counts.every((n) => n === counts[0])) return `${counts[0]} from each category, picked at random`;
  return cats.map((c, i) => `${c.name} ${counts[i]}`).join(' · ');
}

const prefetched = new Set<string>();
const PREFETCH_CAP = 120;

/** Warm the image cache while players wait in the lobby, so the grid appears instantly. */
function prefetch(cats: Category[]): void {
  const todo = cats.filter((c) => !prefetched.has(c.id));
  // Big mixes are mostly trimmed by the board size limit; don't download hundreds of images.
  if (!todo.length || todo.reduce((n, c) => n + c.characters.length, 0) > PREFETCH_CAP) return;
  for (const c of todo) prefetched.add(c.id);
  const run = () => {
    for (const c of todo.flatMap((cat) => cat.characters)) {
      if (!c.image) continue;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.src = c.image;
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run);
  else setTimeout(run, 200);
}

async function copyInvite(btn: HTMLElement, code: string): Promise<void> {
  const url = `${location.origin}${location.pathname}?join=${code}`;
  const label = btn.querySelector('span') ?? btn;
  try {
    await navigator.clipboard.writeText(url);
    label.textContent = 'Copied';
  } catch {
    label.textContent = url;
  }
  setTimeout(() => (label.textContent = 'Copy invite link'), 1800);
}
