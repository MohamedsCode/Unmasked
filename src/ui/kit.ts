/**
 * The shared UI kit. Every game builds its screens from these pieces, so all
 * games look and behave the same. Unmasked is the reference design.
 *
 * Read docs/UI.md before changing or adding any screen. In short:
 * - Markup for the top bar, lobby, panels, headings, seats, category tiles,
 *   sliders and buttons comes from this file. Don't hand-write it in a game.
 * - Styles live in src/styles.css. A game's own stylesheet may only set the
 *   accent tokens on its root class and style parts no other game has.
 * - Colors come from tokens (var(--accent) etc.). Never hardcode the accent.
 */
import { categoryGroups, categoryPoster, type Category } from '../categories';
import { icons } from './icons';
import { esc, initials } from './util';

export type Game = 'unmasked' | 'trace' | 'lineup' | 'bluff' | 'matchup' | 'sold';

/**
 * Builds the attributes that wire a control to its game's click handler,
 * e.g. `data-act="copy"` in Unmasked or `data-do="copy"` in Trace.
 */
export type Act = (action: string, value?: string) => string;

export const wordmark = (game: Game) =>
  `<span class="bar-mark">${game}<span class="wordmark-dot">.</span></span>`;

/** Leave button for the lobby header: red, labelled "Leave lobby" (or e.g. "Exit" in a one-player game). */
export const lobbyLeave = (act: Act, label = 'Leave lobby') =>
  `<button class="btn btn-sm lobby-leave" ${act('leave')}>${icons.leave}${label}</button>`;

/**
 * The same red button as "Leave lobby", for anything else that ends or leaves
 * something for everyone (e.g. Lineup's End game). Full size, not btn-sm.
 */
export const leaveButton = (attrs: string, label: string) =>
  `<button class="btn lobby-leave" ${attrs}>${icons.leave}${label}</button>`;

/** Leave button for the in-game bar: ghost, labelled "Leave". */
export const barLeave = (act: Act) =>
  `<button class="btn btn-sm btn-ghost bar-leave" ${act('leave')}>${icons.leave}Leave</button>`;

/** The sticky in-game top bar: wordmark, then `middle`, then `end` (buttons). */
export const gameBar = (game: Game, middle: string, end: string) =>
  `<header class="bar">${wordmark(game)}${middle}${end}</header>`;

/** Panel heading: a title on the left, a short muted count on the right. */
export const heading = (title: string, meta = '') =>
  `<div class="lobby-heading"><h2>${title}</h2>${meta ? `<span>${meta}</span>` : ''}</div>`;

/** Lobby code and invite button. */
export const invite = (code: string, act: Act, extra = '') => `<div class="lobby-invite">
    <p class="label">Lobby code</p>
    <p class="lobby-code" aria-label="Lobby code ${esc(code.split('').join(' '))}">${esc(code)}</p>
    <button class="btn btn-wide" ${act('copy')}>${icons.copy}<span aria-live="polite">Copy invite link</span></button>
    ${extra}
  </div>`;

/** The invite button's click: copy the link, say "Copied", then restore the label. */
export async function copyInvite(button: HTMLElement, url: string): Promise<void> {
  const label = button.querySelector('span') ?? button;
  try {
    await navigator.clipboard.writeText(url);
    label.textContent = 'Copied';
  } catch {
    label.textContent = url;
  }
  setTimeout(() => (label.textContent = 'Copy invite link'), 1800);
}

export interface Seat {
  name: string;
  /** Shown under the name, e.g. "Host (you)". */
  role: string;
  online: boolean;
  /** Shown beside the dot, e.g. "Connected" or "Clue giver". */
  status: string;
}

const dot = (on: boolean) => `<span class="dot ${on ? 'dot-on' : ''}" aria-hidden="true"></span>`;

/** Player list with a heading. `empty` fills one open seat while there is room. */
export const seats = (list: Seat[], max: number, empty: string, extra = '') => `<div class="lobby-seats">
    ${heading('Players', `${list.filter((s) => s.online).length} / ${max}`)}
    <ul class="lobby-players" aria-live="polite">
      ${list.map((s) => `<li>
        <span class="seat-avatar" aria-hidden="true">${esc(initials(s.name))}</span>
        <div class="seat-info"><strong>${esc(s.name)}</strong><small>${esc(s.role)}</small></div>
        <span class="seat-status">${dot(s.online)}${esc(s.status)}</span>
      </li>`).join('')}
      ${list.length < max ? `<li class="lobby-empty"><span class="seat-avatar">${icons.player}</span>${esc(empty)}</li>` : ''}
    </ul>
    ${extra}
  </div>`;

/**
 * Category tiles, grouped (Anime, Games, ...). Each is a checkbox-style toggle.
 * `locked` marks tiles that can't be turned off (e.g. the last one selected).
 */
export function categoryPicker(selected: string[], act: Act, locked: (c: Category) => boolean = () => false): string {
  const groups = Object.entries(categoryGroups).map(([label, group]) => {
    if (!group.length) return '';
    const tiles = group.map((c) => {
      const on = selected.includes(c.id);
      const poster = categoryPoster(c);
      return `<button class="toggle" ${act('category', c.id)} role="checkbox" aria-checked="${on}" aria-label="${esc(c.name)}, ${c.characters.length} characters" ${locked(c) ? 'aria-disabled="true"' : ''}>
          ${poster ? `<img class="toggle-poster" src="${esc(poster)}" alt="" referrerpolicy="no-referrer" />` : ''}
          <span class="toggle-copy">
            <span class="toggle-name">${esc(c.name)}</span>
            <span class="toggle-count">${icons.player}${c.characters.length} <span>characters</span></span>
          </span>
          <span class="check">${on ? icons.check : ''}</span>
        </button>`;
    }).join('');
    return `<fieldset class="category-group"><legend class="label">${esc(label)}</legend><div class="toggles">${tiles}</div></fieldset>`;
  }).join('');
  return `<div class="category-picker" role="group" aria-label="Categories">${groups}</div>`;
}

/** What a guest sees instead of the tiles: the chosen categories as a list. */
export const categorySummary = (chosen: Category[]) =>
  `<p class="label">Categories</p><ul class="toggles">${chosen.map((c) => `<li>${icons.check}${esc(c.name)}</li>`).join('')}</ul>`;

const pct = (value: number, min: number, max: number) => (max > min ? ((value - min) / (max - min)) * 100 : 100);

export interface SliderOptions {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  /** Only the host may move it; everyone else sees the label and value. */
  editable: boolean;
}

/** Label with "value of max", then the range input. */
export function slider(o: SliderOptions): string {
  const head = o.editable
    ? `<div class="limit-head"><label for="${o.id}">${o.label}</label><span class="limit-value"><strong>${o.value}</strong> of ${o.max}</span></div>`
    : `<div class="limit-head">${o.label} <span class="limit-value"><strong>${o.value}</strong> of ${o.max}</span></div>`;
  return o.editable
    ? `${head}<input id="${o.id}" class="range" type="range" min="${o.min}" max="${o.max}" value="${o.value}" style="--pct: ${pct(o.value, o.min, o.max)}%" />`
    : head;
}

/** Show a slider's value while it moves (fill and number). */
export function showSlider(input: HTMLInputElement, value = Number(input.value)): void {
  input.style.setProperty('--pct', `${pct(value, Number(input.min), Number(input.max))}%`);
  const shown = input.parentElement?.querySelector('.limit-value strong');
  if (shown) shown.textContent = String(value);
}

/**
 * Makes a slider catch on multiples of `every` while it is dragged. A mark
 * catches when the thumb comes within a few values of it and holds until the
 * thumb leaves; each mark catches once per drag. Keyboard steps never snap.
 * Returns whether a drag is in progress (so a re-render can keep the value).
 */
export function snapSlider(root: HTMLElement, id: string, every: number): () => boolean {
  let dragging = false;
  let holding = 0;
  const caught = new Set<number>();
  root.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).id !== id) return;
    dragging = true;
    holding = 0;
    caught.clear();
  });
  const release = () => { dragging = false; };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  // Capture phase, so the game's own input handler sees the snapped value.
  root.addEventListener('input', (e) => {
    const field = e.target as HTMLInputElement;
    if (field.id !== id || !dragging) return;
    const min = Number(field.min), max = Number(field.max);
    const n = Number(field.value);
    // Near = within ~8px of the mark, but at least 2 and at most 3 values.
    const near = Math.min(3, Math.max(2, Math.round((8 * (max - min)) / (field.clientWidth || 1))));
    const mark = Math.round(n / every) * every;
    const inZone = Math.abs(n - mark) <= near && mark >= min && mark <= max;
    if (holding && (!inZone || mark !== holding)) holding = 0;
    if (inZone && !caught.has(mark)) {
      caught.add(mark);
      holding = mark;
    }
    if (holding) field.value = String(holding);
  }, true);
  return () => dragging;
}

/** The note under a board size slider. Boards are drawn by src/game/board.ts. */
export const BOARD_NOTE = 'Picked at random, evenly from each category.';

/** Slider, a short note and the start button, laid out like Unmasked's. */
export const startControls = (sliderHtml: string, note: string, button: string) =>
  `<div class="lobby-block lobby-controls">${sliderHtml}<p class="hint limit-split">${note}</p>${button}</div>`;

/**
 * A game's settings in the lobby: a grid of inline selectField()s. Pass it to
 * startControls() in place of a slider.
 */
export const settingsGrid = (fields: string[]) => `<div class="lobby-settings">${fields.join('')}</div>`;

export interface Option {
  value: string;
  label: string;
  selected: boolean;
  /** Options with the same group are listed together under its name (consecutive ones only). */
  group?: string;
}

/** Options as markup, with consecutive options of one group inside an <optgroup>. */
function optionList(options: Option[]): string {
  let html = '';
  let open = '';
  for (const o of options) {
    const group = o.group ?? '';
    if (group !== open) {
      if (open) html += '</optgroup>';
      if (group) html += `<optgroup label="${esc(group)}">`;
      open = group;
    }
    html += `<option value="${esc(o.value)}" ${o.selected ? 'selected' : ''}>${esc(o.label)}</option>`;
  }
  return open ? html + '</optgroup>' : html;
}

/**
 * A row of mutually exclusive choices (e.g. tournament sizes). `act(name, value)`
 * wires each one; a disabled option stays visible so it's clear it exists.
 */
export const segmented = (name: string, label: string, options: (Option & { disabled?: boolean })[], act: Act) =>
  `<div class="segmented" role="radiogroup" aria-label="${esc(label)}">${options.map((o) =>
    `<button class="segment" role="radio" aria-checked="${o.selected}" ${act(name, o.value)} ${o.disabled ? 'disabled' : ''}>${esc(o.label)}</button>`).join('')}</div>`;

/** A labelled dropdown, e.g. Trace's clue giver. `inline` puts the label beside it. */
export const selectField = (id: string, label: string, options: Option[], enabled: boolean, inline = false) =>
  `<label class="select-field${inline ? ' is-inline' : ''}">${label}<select class="field" id="${id}" ${enabled ? '' : 'disabled'}>${optionList(options)}</select></label>`;

/**
 * A labelled text box, styled like selectField(). `attrs` adds maxlength, placeholder and so on;
 * `type` is e.g. 'search' or 'password'.
 */
export const textField = (id: string, label: string, value: string, attrs = '', type = 'text') =>
  `<label class="select-field">${label}<input class="field" id="${id}" type="${type}" value="${esc(value)}" spellcheck="false" ${attrs} /></label>`;

/** The primary start button. `attrs` wires it up, e.g. act('start'). */
export const startButton = (attrs: string, enabled: boolean, label = 'Start game') =>
  `<button class="btn btn-primary btn-wide" ${attrs} ${enabled ? '' : 'disabled'}>${label} ${icons.arrow}</button>`;

/** What a guest sees where the start button would be. */
export const waitingFor = (host: string) =>
  `<p class="lobby-action hint" role="status">Waiting for ${esc(host)} to start.</p>`;

export interface LobbyOptions {
  game: Game;
  act: Act;
  /** Left panel: invite() then seats(), plus any game-specific rows. */
  info: string;
  /** Right panel body, under the "Game setup" heading. */
  setup: string;
  selected: number;
  /** The header's leave button label (default "Leave lobby"). */
  leave?: string;
  /** The info panel's label for screen readers (default "Lobby"). */
  infoLabel?: string;
}

/** The whole lobby: header, info panel, setup panel. Call fitLobby() after rendering. */
export const lobbyLayout = (o: LobbyOptions) => `<div class="lobby">
    <header class="lobby-header">${wordmark(o.game)}${lobbyLeave(o.act, o.leave)}</header>
    <section class="panel lobby-info" aria-label="${o.infoLabel ?? 'Lobby'}">${o.info}</section>
    <section class="panel lobby-setup" aria-label="Game setup">
      ${heading('Game setup', `${o.selected} selected`)}
      ${o.setup}
    </section>
  </div>`;

/**
 * A round timer: m:ss, centered at the top of the game bar. Update it with
 * showCountdown(). Over the last 30 seconds it shifts gradually to red.
 */
export const countdown = (id = 'countdown') =>
  `<div class="countdown" id="${id}" role="timer" aria-label="Time left"><span class="countdown-time">0:00</span></div>`;

/** How long before the end the timer starts turning red. */
const COUNTDOWN_RED_MS = 30_000;

/**
 * `urgent: false` keeps it neutral, for counting down to something that isn't a deadline.
 * `redMs` is how long before the end it starts turning red (shorter for short timers, e.g. Sold's bids).
 */
export function showCountdown(el: HTMLElement, msLeft: number, totalMs: number, urgent = true, redMs = COUNTDOWN_RED_MS): void {
  const left = Math.max(0, Math.min(msLeft, totalMs));
  const s = Math.ceil(left / 1000);
  el.querySelector('.countdown-time')!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  el.style.setProperty('--red', urgent ? `${Math.round((1 - Math.min(1, left / redMs)) * 100)}%` : '0%');
}

/**
 * Find the largest value of a CSS variable (between lo and hi) at which the
 * page doesn't scroll, and set it. Returns false if even `lo` doesn't fit.
 */
export function fitValue(el: HTMLElement, prop: string, lo: number, hi: number): boolean {
  const page = document.documentElement;
  const set = (n: number) => el.style.setProperty(prop, `${n}px`);
  const fits = () => page.scrollHeight <= innerHeight;
  set(hi);
  if (fits()) return true;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    set(mid);
    if (fits()) lo = mid;
    else hi = mid;
  }
  set(lo);
  return fits();
}

/** Category tiles shrink toward this height to fit the screen; 44px keeps them easy to tap. */
const TILE_MAX = 102;
const TILE_MIN = 44;

/**
 * Keep the whole lobby on one screen. Step by step, until the page no longer
 * scrolls: shrink the category tiles (down to TILE_MIN), then tighten the
 * spacing, then drop the character counts inside the tiles, then the setup
 * title. If nothing fits, the page scrolls at the most compact step.
 * Call after every lobby render and on resize.
 */
export function fitLobby(lobby: HTMLElement | null): void {
  if (!lobby) return;
  for (const step of [0, 1, 2, 3]) {
    lobby.classList.toggle('is-tight', step >= 1);
    lobby.classList.toggle('is-tighter', step >= 2);
    lobby.classList.toggle('is-tightest', step >= 3);
    if (fitValue(lobby, '--tile', TILE_MIN, TILE_MAX)) return;
  }
}
