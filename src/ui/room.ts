import { categories, getCategory, type Category, type Character } from '../categories';
import type { Player, Room } from '../game/room';
import { canStartPicking, canStartPlaying } from '../game/room';
import type { AnySession, View } from '../game/session';
import { esc, initials } from './util';

/**
 * The room screen. The top section is re-rendered from the view on every
 * change; the character grid is built once per category and only has its
 * state classes toggled, so images never reload or flicker.
 */
export class RoomScreen {
  private top: HTMLElement;
  private gridEl: HTMLElement;
  private gridFor = '';
  private cards = new Map<string, HTMLButtonElement>();

  constructor(
    root: HTMLElement,
    private session: AnySession,
  ) {
    root.innerHTML = `<div class="room"><div class="room-top"></div><div class="grid" role="group" aria-label="Characters"></div></div>`;
    this.top = root.querySelector('.room-top')!;
    this.gridEl = root.querySelector('.grid')!;
    root.addEventListener('click', (e) => this.onClick(e));
  }

  update(): void {
    const v = this.session.view;
    const room = v.room;
    this.top.innerHTML = room ? this.renderTop(v, room) : this.renderWaiting(v);
    if (room?.phase === 'lobby') prefetch(getCategory(room.categoryId));
    this.updateGrid(v, room);
  }

  // ---------- top section ----------

  private renderWaiting(v: View): string {
    return `
      <div class="center">
        <p class="eyebrow">Lobby ${esc(v.code)}</p>
        <p class="status-line">${v.link === 'connecting' ? 'Connecting…' : 'Reconnecting…'}</p>
        <button class="link" data-act="leave">Cancel</button>
      </div>`;
  }

  private renderTop(v: View, room: Room): string {
    if (room.phase === 'lobby') return this.renderLobby(v, room);
    const cat = getCategory(room.categoryId);
    return `
      <header class="bar">
        <span class="bar-mark">unmasked<span class="wordmark-dot">.</span></span>
        <span class="bar-code" title="Lobby code">${esc(room.code)}</span>
        <div class="bar-players">${this.players(v, room)}</div>
        <button class="link bar-leave" data-act="leave">Leave</button>
      </header>
      ${this.linkWarning(v)}
      <section class="stage">${this.stage(v, room, cat)}</section>`;
  }

  private renderLobby(v: View, room: Room): string {
    const isHost = v.role === 'host';
    const catChoice =
      isHost && categories.length > 1
        ? `<div class="lobby-block">
             <p class="label">Characters</p>
             <div class="choices">${categories
               .map(
                 (c) =>
                   `<button class="choice" data-act="category" data-id="${esc(c.id)}" aria-pressed="${c.id === room.categoryId}">${esc(c.name)}</button>`,
               )
               .join('')}</div>
           </div>`
        : `<p class="muted">${esc(getCategory(room.categoryId).name)}</p>`;

    const action = isHost
      ? `<button class="btn btn-primary btn-wide" data-act="start-picking" ${canStartPicking(room) ? '' : 'disabled'}>Start game</button>
         ${room.guest ? '' : '<p class="hint">Waiting for a second player to join.</p>'}
         ${room.guest && !room.guest.connected ? '<p class="hint">Waiting for the other player to reconnect.</p>' : ''}`
      : `<p class="hint">Waiting for ${esc(room.host.name)} to start.</p>`;

    return `
      <div class="lobby">
        <button class="link lobby-leave" data-act="leave">Leave</button>
        <p class="label">Lobby code</p>
        <p class="lobby-code" aria-label="Lobby code ${room.code.split('').join(' ')}">${esc(room.code)}</p>
        <button class="link" data-act="copy">Copy invite link</button>
        ${this.linkWarning(v)}
        <ul class="lobby-players">${this.lobbyPlayer(v, room.host)}${
          room.guest ? this.lobbyPlayer(v, room.guest) : '<li class="lobby-empty">Open seat</li>'
        }</ul>
        ${catChoice}
        <div class="lobby-action">${action}</div>
      </div>`;
  }

  private lobbyPlayer(v: View, p: Player): string {
    const online = this.isOnline(v, p);
    return `<li>${dot(online)}<span>${esc(p.name)}</span>${p.id === v.meId ? '<span class="muted">you</span>' : ''}${
      online ? '' : '<span class="muted">offline</span>'
    }</li>`;
  }

  private players(v: View, room: Room): string {
    const list = [room.host, room.guest].filter((p): p is Player => !!p);
    return list
      .map((p) => {
        const online = this.isOnline(v, p);
        let state = '';
        if (!online) state = 'Offline';
        else if (room.phase === 'picking') state = p.locked ? 'Locked in' : 'Choosing';
        return `<span class="pl">${dot(online)}<span class="pl-name">${esc(p.name)}${
          p.id === v.meId ? ' <span class="muted">(you)</span>' : ''
        }</span>${state ? `<span class="pl-state ${p.locked && online ? 'is-locked' : ''}">${state}</span>` : ''}</span>`;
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

  private stage(v: View, room: Room, cat: Category): string {
    const isHost = v.role === 'host';
    const me = room.host.id === v.meId ? room.host : room.guest;
    const opp = room.host.id === v.meId ? room.guest : room.host;
    const pick = v.pick ? cat.characters.find((c) => c.id === v.pick) : undefined;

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
          <div class="stage-actions">${lockBtn}${hostBtn}</div>
        </div>`;
    }

    if (room.phase === 'playing') {
      const left = cat.characters.length - v.eliminated.size;
      return `
        <div class="stage-row">
          ${pick ? portrait(pick, 'sm') : ''}
          <div class="stage-text">
            <p class="eyebrow">Your character</p>
            <p class="stage-name">${esc(pick?.name ?? 'None picked')}</p>
          </div>
          <p class="count"><strong>${left}</strong> of ${cat.characters.length} left</p>
          ${isHost ? '<div class="stage-actions"><button class="btn btn-primary" data-act="reveal">Reveal</button></div>' : ''}
        </div>`;
    }

    // reveal
    const reveal = (p: Player | null) => {
      if (!p) return '';
      const c = cat.characters.find((x) => x.id === room.reveal[p.id]);
      return `
        <figure class="reveal-card">
          ${c ? portrait(c, 'lg') : '<div class="portrait portrait-lg portrait-wait"></div>'}
          <figcaption>
            <span class="eyebrow">${esc(p.name)}${p.id === v.meId ? ' (you)' : ''}</span>
            <span class="stage-name">${c ? esc(c.name) : 'Waiting…'}</span>
          </figcaption>
        </figure>`;
    };
    return `
      <div class="reveal">
        ${reveal(me)}${reveal(opp)}
      </div>
      ${isHost ? '<div class="reveal-actions"><button class="btn" data-act="back-to-lobby">Change category</button><button class="btn btn-primary" data-act="play-again">Play again</button></div>' : ''}`;
  }

  // ---------- grid ----------

  private updateGrid(v: View, room: Room | null): void {
    const show = !!room && room.phase !== 'lobby';
    this.gridEl.hidden = !show;
    if (!show || !room) return;

    const cat = getCategory(room.categoryId);
    if (this.gridFor !== cat.id) this.buildGrid(cat);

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

  private buildGrid(cat: Category): void {
    this.gridFor = cat.id;
    this.cards.clear();
    const frag = document.createDocumentFragment();
    for (const c of cat.characters) {
      const el = document.createElement('button');
      el.className = 'card';
      el.dataset.id = c.id;
      el.innerHTML = `${portraitInner(c)}<span class="card-name">${esc(c.name)}</span>`;
      this.cards.set(c.id, el);
      frag.append(el);
    }
    this.gridEl.replaceChildren(frag);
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
      case 'leave':
        if (confirm('Leave this lobby?')) s.leave();
        break;
      case 'copy':
        copyInvite(btn, s.view.code);
        break;
      case 'lock':
        s.setLocked(true);
        break;
      case 'unlock':
        s.setLocked(false);
        break;
    }
    if (s.role !== 'host') return;
    switch (btn.dataset.act) {
      case 'category':
        s.setCategory(btn.dataset.id!);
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
        s.backToLobby();
        break;
    }
  }
}

const dot = (online: boolean) =>
  `<i class="dot ${online ? 'dot-on' : ''}" aria-hidden="true"></i>`;

function portraitInner(c: Character): string {
  const img = c.image
    ? `<img src="${esc(c.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()" />`
    : '';
  return `<span class="portrait"><span class="initials" aria-hidden="true">${esc(initials(c.name))}</span>${img}</span>`;
}

function portrait(c: Character, size: 'sm' | 'lg'): string {
  return portraitInner(c).replace('class="portrait"', `class="portrait portrait-${size}"`);
}

const prefetched = new Set<string>();

/** Warm the image cache while players wait in the lobby, so the grid appears instantly. */
function prefetch(cat: Category): void {
  if (prefetched.has(cat.id)) return;
  prefetched.add(cat.id);
  const run = () => {
    for (const c of cat.characters) {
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
  try {
    await navigator.clipboard.writeText(url);
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = url;
  }
  setTimeout(() => (btn.textContent = 'Copy invite link'), 1800);
}
