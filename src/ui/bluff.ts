/**
 * Bluff screens: lobby, intro, the private reveal, turn order, clues,
 * voting, the vote reveal, the final guess and the results.
 * Built from the shared kit and motion module (see docs/UI.md); bluff.css
 * holds only the parts no other game has.
 *
 * Every timed step runs on the host's clock from the phase's start (`at`),
 * so all screens move together and a late screen joins partway through.
 */
import './bluff.css';
import { getCategories, lookupCharacter } from '../categories';
import { Client, type View } from '../bluff/client';
import { poolFor } from '../bluff/pool';
import * as R from '../bluff/rules';
import { INTRO, ORDER, REVEAL, TALLY, WORDS } from '../bluff/timing';
import { setBackdrop } from './backdrop';
import { fillGrid, portraitInner } from './grid';
import { renderHome } from './home';
import { icons } from './icons';
import * as kit from './kit';
import * as motion from './motion';
import { esc, initials, spellDuration } from './util';

const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;
const character = (key: string) => lookupCharacter(key);
const portrait = (key: string) => portraitInner(character(key)!);
const phone = matchMedia('(max-width: 640px)');

/** The impostor's mark: a figure with a question mark for a face. */
const MARK = `<svg class="bf-mark-svg" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="32" cy="22" r="13" fill="none" stroke="currentColor" stroke-width="4"/>
  <path d="M27.5 18.5a4.6 4.6 0 1 1 6.2 4.3c-1.3.5-1.7 1.3-1.7 2.6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
  <circle cx="32" cy="29.4" r="2" fill="currentColor"/>
  <path d="M9 60c0-14 10-23 23-23s23 9 23 23z" fill="currentColor"/>
</svg>`;

/** Cards in the roulette strip, and which of them is the secret. */
const REEL_CARDS = 30;
const REEL_TARGET = 25;

const SECONDS = (ms: number) => (ms ? `${ms / 1000} seconds` : 'Off');
const LOBBY_NOTE = `Everyone gets the same character except ${WORDS.role}.`;

type Snapshot = View['room'];
type Seat = Snapshot['players'][number];

export function bluff(root: HTMLElement): void {
  let v: View | undefined;
  /** 'lobby' or 'game'. */
  let layout = '';
  /** Which scene is on screen: phase plus whatever makes it a new scene. */
  let scene = '';
  let fading = false;
  let clock = 0;
  /** Timers belonging to the current scene; cleared when it changes. */
  let timers: number[] = [];
  /** The ballot pick before confirming, and the final guess before locking it in. */
  let pick = '';
  let guessPick = '';
  let search = '';
  let series = '';
  let said = '';

  const el = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const say = (text: string) => { const s = el('#bf-say'); if (s && said !== text) { said = text; s.textContent = text; } };
  const client = new Client(update, (message) => { const e = el('.bf-error'); if (e) e.textContent = message; }, home);
  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, Math.max(0, ms))); };
  /** performance.now() time of the current phase's start. */
  const origin = () => performance.now() + (v!.room.at - client.now());

  // ---------- home ----------

  function home(message = '') {
    layout = scene = '';
    clearInterval(clock);
    setBackdrop();
    const invite = new URLSearchParams(location.search).get('join');
    history.replaceState(null, '', '?game=bluff' + (invite ? '&join=' + encodeURIComponent(invite) : ''));
    const enter = (name: string, code?: string) => {
      root.querySelectorAll<HTMLButtonElement>('form button').forEach((b) => (b.disabled = true));
      const btn = el(code ? 'button[type=submit]' : '[data-act=create]');
      if (btn) btn.textContent = code ? 'Joining…' : 'Creating…';
      client.enter(name, code);
    };
    renderHome(root, {
      create: (name) => enter(name),
      join: (name, code) => {
        history.replaceState(null, '', '?game=bluff&join=' + code);
        enter(name, code);
      },
    }, message, 'bluff');
  }

  // ---------- helpers ----------

  const s = () => v!.room;
  const me = () => s().players.find((p) => p.id === v!.me)!;
  const isHost = () => s().players[0].id === v!.me;
  const seatOf = (id: string) => s().players.find((p) => p.id === id);
  const nameOf = (id: string) => (id === v!.me ? 'You' : esc(seatOf(id)?.name ?? ''));
  const named = (p: Seat) => esc(p.name) + (p.id === v!.me ? ' (you)' : '');
  const avatar = (p: Seat | undefined) => `<span class="bf-avatar" aria-hidden="true">${esc(initials(p?.name ?? '?'))}</span>`;
  const speakerId = () => {
    const r = s();
    const n = r.order.length;
    return n ? r.order[(r.turn + Math.floor(r.turn / n)) % n] : '';
  };
  /** This clue round's speaking order. */
  const roundOrder = () => {
    const r = s();
    const n = r.order.length;
    const k = Math.floor(r.turn / Math.max(1, n));
    return r.order.map((_, i) => r.order[(i + k) % n]);
  };

  // ---------- the frame ----------

  function update(next: View) {
    const prev = v;
    v = next;
    const want = next.room.phase === 'lobby' ? 'lobby' : 'game';
    if (want !== layout) {
      const from = layout;
      layout = want;
      // Into a round: the lobby (or last results) fades out before the intro.
      if (from === 'lobby' && want === 'game') return fadeInto(() => { shell(); render(); });
      shell();
    }
    if (fading) return;
    render(prev);
  }

  function fadeInto(next: () => void) {
    const old = root.querySelector('main');
    fading = true;
    const go = () => { fading = false; next(); };
    if (!old) return go();
    void motion.exit(old, { toward: 'none', scale: 0.985, duration: INTRO.fadeOut }).then(go);
  }

  function shell() {
    scene = '';
    clearInterval(clock);
    timers.forEach(clearTimeout);
    timers = [];
    root.innerHTML = `<main class="bluff room">
      ${layout === 'lobby' ? '' : kit.gameBar('bluff',
        `<span class="bar-code" title="Lobby code">${esc(s().code)}</span>${kit.countdown()}`,
        `<div class="bar-players" id="bf-players"></div>${kit.barLeave(act)}`)}
      <div class="bf-error" role="alert"></div>
      <div id="bf-content"></div>
      <div class="bf-peek-card" id="bf-peek" hidden></div>
      <dialog class="dialog"></dialog>
      <p class="sr-only" role="status" id="bf-say"></p>
    </main>`;
    window.scrollTo(0, 0);
    if (layout === 'game') clock = window.setInterval(tick, 100);
  }

  function render(prev?: View) {
    history.replaceState(null, '', '?game=bluff');
    setBackdrop(s().series);
    if (layout === 'lobby') return lobbyView();
    bar();
    const key = sceneKey();
    if (key !== scene) return switchScene(key, !!prev && prev.room.round === s().round);
    refresh();
  }

  /** A new scene when the phase changes, or the vote stage, or (in clues) never: turns update in place. */
  const sceneKey = () => {
    const r = s();
    const roleIn = r.phase === 'reveal' ? (v!.role ? 'r' : 'w') + (me().ack ? 'a' : '') : '';
    return `${r.round}:${r.phase}:${r.stage}:${roleIn}`;
  };

  function switchScene(key: string, animate: boolean) {
    const content = el('#bf-content');
    if (!content) return;
    timers.forEach(clearTimeout);
    timers = [];
    hidePeek();
    const old = content.firstElementChild;
    const build = () => {
      scene = key;
      pick = guessPick = '';
      content.innerHTML = view();
      mount();
      refresh();
    };
    // The intro and reveal set up their own entrances; other scenes slide up into place.
    if (old && animate) {
      fading = true;
      void motion.exit(old, { toward: 'up', duration: motion.DURATION.quick }).then(() => {
        fading = false;
        build();
        const next = content.firstElementChild;
        if (next && !['intro', 'reveal'].includes(s().phase)) motion.enter(next, { toward: 'up' });
      });
    } else build();
  }

  function bar() {
    const r = s();
    const list = el('#bf-players');
    const top = el('.bar');
    if (top) top.style.opacity = r.phase === 'intro' || r.phase === 'reveal' ? '0' : '';
    if (!list) return;
    list.innerHTML = r.players.map((p) => {
      const state = p.away ? 'Offline' : !p.playing ? '' :
        r.phase === 'reveal' ? (p.ack ? 'Ready' : '') :
        r.phase === 'clues' ? (r.settings.mode === 'text' && p.id === speakerId() ? 'Speaking' : p.ready ? 'Ready' : '') :
        r.phase === 'vote' ? (p.voted ? 'Voted' : '') : '';
      const done = state === 'Ready' || state === 'Voted';
      const shown = phone.matches ? (done ? icons.check : p.away ? state : '') : state;
      return `<span class="pl"><span class="dot ${p.away ? '' : 'dot-on'}" aria-hidden="true"></span><span class="pl-name">${named(p)}</span>` +
        `<span class="pl-score" title="Points" aria-label="${p.points} ${p.points === 1 ? 'point' : 'points'}">${p.points}</span>` +
        (shown ? `<span class="pl-state ${done ? 'is-locked' : ''}" aria-label="${state}">${shown}</span>` : '') + '</span>';
    }).join('');
  }

  /** The bar's timer: the phase's limit, if it has one. */
  function timer() {
    const r = s();
    const t = el('#countdown');
    if (!t) return;
    const now = client.now();
    const limit =
      r.phase === 'clues' && r.settings.turnMs ? [r.turnAt + r.settings.turnMs, r.settings.turnMs] :
      r.phase === 'tiebreak' ? [r.at + R.TIEBREAK_MS, R.TIEBREAK_MS] :
      r.phase === 'guess' ? [r.at + R.GUESS_MS, R.GUESS_MS] : null;
    t.hidden = !limit;
    if (limit) kit.showCountdown(t, limit[0] - now, limit[1]);
  }

  function tick() {
    if (!v || fading || layout !== 'game') return;
    timer();
    const r = s();
    if (r.phase === 'order') orderCount();
  }

  // ---------- lobby ----------

  function lobbyView() {
    const r = s();
    const host = isHost();
    const focused = document.activeElement as HTMLElement | null;
    const restore = focused?.id ? '#' + focused.id : focused?.dataset.value ? `[data-value="${CSS.escape(focused.dataset.value)}"]` : '';
    const st = r.settings;
    const opts = <T,>(values: readonly T[], label: (x: T) => string, current: T) =>
      values.map((x) => ({ value: String(x), label: label(x), selected: x === current }));
    const onOff = (on: boolean) => [{ value: 'on', label: 'On', selected: on }, { value: 'off', label: 'Off', selected: !on }];
    const modes = [{ value: 'voice', label: 'Voice chat', selected: st.mode === 'voice' }, { value: 'text', label: 'Text chat', selected: st.mode === 'text' }];
    const grid = kit.settingsGrid([
      kit.selectField('mode', 'Mode', modes, host, true),
      kit.selectField('hint', 'Impostor hint', onOff(st.hint), host, true),
      // The game only runs turns in text mode; in voice mode players keep the order themselves.
      ...(st.mode === 'text' ? [kit.selectField('turnMs', 'Turn timer', opts(R.SETTINGS.turnMs, SECONDS, st.turnMs), host, true)] : []),
    ]);
    const count = r.players.length;
    const ready = count >= R.MIN_PLAYERS && !r.players.some((p) => p.away);
    const note = count < R.MIN_PLAYERS ? `Bluff needs at least ${R.MIN_PLAYERS} players.` : LOBBY_NOTE;
    const setup = host
      ? kit.categoryPicker(r.series, act, (c) => r.series.length === 1 && r.series.includes(c.id)) +
        kit.startControls(grid, note, kit.startButton(act('start'), ready))
      : `<div class="lobby-summary">${kit.categorySummary(getCategories(r.series))}
          <div class="lobby-block">${grid}<p class="hint">${note}</p></div>
        </div>${kit.waitingFor(r.players[0].name)}`;
    const seats = r.players.map((p, i): kit.Seat => ({
      name: p.name, online: !p.away, role: (i === 0 ? 'Host' : 'Player') + (p.id === v!.me ? ' (you)' : ''),
      status: p.away ? 'Reconnecting…' : 'Connected',
    }));
    const extra = `<div class="lobby-extra"><span></span><button class="link" data-do="rules">How to play</button></div>` +
      (r.notice ? `<p class="warn" role="status">${esc(r.notice)}</p>` : '');
    el('#bf-content')!.innerHTML = kit.lobbyLayout({
      game: 'bluff', act, selected: r.series.length, setup,
      info: kit.invite(r.code, act) + kit.seats(seats, R.MAX_PLAYERS, 'Waiting for players…', extra),
    });
    if (restore) el(restore)?.focus({ preventScroll: true });
    kit.fitLobby(el('.lobby'));
  }

  // ---------- scenes ----------

  function view(): string {
    const r = s();
    switch (r.phase) {
      case 'intro': return `<section class="bf-scene bf-intro">
        <div class="bf-mark">${MARK}</div><h1 class="bf-line">${WORDS.intro}</h1></section>`;
      case 'reveal': return revealView();
      case 'order': return `<section class="bf-scene">
        <p class="bf-title">Turn order</p>
        <ol class="bf-order">${shuffled(r.order).map((id) => orderRow(id)).join('')}</ol>
        <p class="bf-starts" hidden>${nameOf(r.order[0])} ${r.order[0] === v!.me ? 'start' : 'starts'}!</p>
        <p class="bf-count" aria-hidden="true"></p></section>`;
      case 'clues': return r.settings.mode === 'voice' ? `<section class="bf-scene">
        <p class="bf-title">Clues</p>
        <h1 class="bf-big">Go in this order</h1>
        <p class="hint">Give a one-word clue out loud, then the next player goes. Keep going round until most of you are ready to vote.</p>
        <ol class="bf-chips" id="bf-chips"></ol>
        <div class="bf-meter" id="bf-meter" role="status"></div>
        <div class="bf-actions" id="bf-ready"></div>
        ${peekButton()}</section>` : `<section class="bf-scene bf-text">
        <p class="bf-title" id="bf-round"></p>
        <ol class="bf-chips" id="bf-chips"></ol>
        ${chatBox()}
        <div class="bf-actions" id="bf-actions"></div>
        <div class="bf-meter" id="bf-meter" role="status"></div>
        <div class="bf-actions" id="bf-ready"></div>
        ${peekButton()}</section>`;
      case 'vote': return `<section class="bf-scene">
        <p class="bf-title">${r.stage === 2 ? 'Tie-break vote' : 'Vote'}</p>
        <h1 class="bf-big">Who’s ${WORDS.role}?</h1>
        ${r.stage === 2 ? `<p class="hint">Vote between ${r.candidates.map(nameOf).join(' and ')}.</p>` : '<p class="hint">Your vote stays secret until everyone has voted.</p>'}
        <div class="bf-ballot" id="bf-ballot" role="group" aria-label="Players"></div>
        <div class="bf-actions" id="bf-actions"></div>
        <p class="hint" id="bf-voted" role="status"></p>
        ${peekButton()}</section>`;
      case 'tiebreak': return `<section class="bf-scene">
        <p class="bf-title">It’s a tie</p>
        <h1 class="bf-big">${r.candidates.map(nameOf).join(' or ')}?</h1>
        <p class="hint">Talk it over. You’ll vote between them when the timer runs out.</p>
        ${r.settings.mode === 'text' ? chatBox() : ''}
        ${peekButton()}</section>`;
      case 'tally': return tallyView();
      case 'guess': return guessView();
      case 'results': return resultsView();
      default: return '';
    }
  }

  /** Attach a scene's timed steps after it's in the page. */
  function mount() {
    const r = s();
    const o = origin();
    const at = (ms: number) => o + ms - performance.now();
    if (r.phase === 'intro') {
      const late = at(INTRO.out) < 0;
      const mark = el('.bf-mark')!;
      const line = el('.bf-line')!;
      if (late) return;
      motion.enter(mark, { toward: 'up', scale: 0.85, delay: Math.max(0, at(INTRO.mark)), duration: motion.DURATION.enter });
      motion.enter(line, { toward: 'up', delay: Math.max(0, at(INTRO.line)) });
      later(at(INTRO.out), () => {
        void motion.exit(el('.bf-intro') ?? line, { toward: 'none', duration: 400 });
      });
      later(at(INTRO.line), () => say(WORDS.intro));
    }
    if (r.phase === 'reveal') mountReveal(at);
    if (r.phase === 'order') mountOrder(at);
    if (r.phase === 'tally') mountTally(at);
    if (r.phase === 'guess') mountGuess();
    if (r.phase === 'results') {
      const parts = root.querySelectorAll('.bf-results > *');
      motion.stagger(parts, { step: 70 });
    }
  }

  /** Update the live parts of the current scene. */
  function refresh() {
    const r = s();
    timer();
    if (r.phase === 'reveal') revealWaiting();
    if (r.phase === 'clues') cluesParts();
    if (r.phase === 'tiebreak' && r.settings.mode === 'text') chatParts();
    if (r.phase === 'vote') voteParts();
    if (r.phase === 'guess') guessParts();
  }

  // ---------- the private reveal ----------
  //
  // Both versions have the same layout, the same steps on the same timeline
  // (bluff/timing.ts) and "Got it" in the same place, so neither the screen
  // nor the timing gives the impostor away.

  function revealView(): string {
    const role = v!.role;
    if (me().ack) return `<section class="bf-scene"><p class="bf-title">Got it</p>
      <h1 class="bf-big">Waiting for everyone</h1><p class="hint" id="bf-waiting" role="status"></p></section>`;
    if (!role) return `<section class="bf-scene"><p class="bf-title">Dealing</p><h1 class="bf-big">Getting your role…</h1></section>`;
    const r = s();
    if (role.bluffer) {
      const hint = role.hint ? getCategories([role.hint])[0]?.name ?? '' : '';
      return `<section class="bf-scene bf-reveal">
        <p class="bf-title">You are</p>
        <div class="bf-stage"><div class="bf-secret"><div class="bf-face bf-back"></div><div class="bf-face bf-front">${MARK}</div></div></div>
        <h2 class="bf-name">${WORDS.Role}</h2>
        <p class="bf-sub">Blend in. Don’t get caught.</p>
        <p class="bf-note">${hint ? `<span class="bf-hint">Hint · ${esc(hint)}</span>` : 'No hint this round.'}</p>
        <button class="btn btn-primary bf-got" data-do="ack">Got it</button></section>`;
    }
    const pool = poolFor(r.series).filter((k) => k !== role.secret);
    const strip = Array.from({ length: REEL_CARDS }, (_, i) => i === REEL_TARGET ? role.secret : pool[Math.floor(Math.random() * pool.length)]);
    const c = character(role.secret)!;
    return `<section class="bf-scene bf-reveal">
      <p class="bf-title">The character is…</p>
      <div class="bf-stage"><div class="bf-reel"><div class="bf-strip">${strip.map((k, i) =>
        `<div class="bf-reel-card${i === REEL_TARGET ? ' is-target' : ''}">${portrait(k)}</div>`).join('')}</div></div></div>
      <h2 class="bf-name">${esc(c.name)}</h2>
      <p class="bf-sub">${esc(c.category.name)}</p>
      <p class="bf-note">Find ${WORDS.role}.</p>
      <button class="btn btn-primary bf-got" data-do="ack">Got it</button></section>`;
  }

  function mountReveal(at: (ms: number) => number) {
    const sec = el('.bf-reveal');
    if (!sec) return;
    const parts = ['.bf-title', '.bf-name', '.bf-sub', '.bf-note', '.bf-got'].map((q) => sec.querySelector<HTMLElement>(q));
    const [title, name, sub, note, got] = parts;
    const late = at(REVEAL.land) < 0;
    // Load every picture in the strip before it rolls.
    sec.querySelectorAll('img').forEach((img) => (img.loading = 'eager'));
    if (late) {
      sec.querySelector('.bf-secret')?.classList.add('is-flipped');
      landReel(sec, false);
      return;
    }
    [name, sub, note, got].forEach((p) => p && (p.style.opacity = '0'));
    if (title) motion.enter(title, { delay: Math.max(0, at(REVEAL.title)) });
    const reel = sec.querySelector<HTMLElement>('.bf-reel');
    const strip = sec.querySelector<HTMLElement>('.bf-strip');
    const secret = sec.querySelector<HTMLElement>('.bf-secret');
    if (reel && strip) {
      // The strip slides so the secret ends in the middle, slowing as it goes.
      const cards = strip.children;
      const card = cards[REEL_TARGET] as HTMLElement;
      const step = (cards[1] as HTMLElement).offsetLeft - (cards[0] as HTMLElement).offsetLeft;
      const centre = reel.clientWidth / 2 - card.offsetWidth / 2;
      const from = centre - 2 * step;
      const to = centre - card.offsetLeft;
      strip.style.transform = `translateX(${from}px)`;
      strip.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], {
        duration: motion.calm() ? 1 : REVEAL.roll.duration, delay: Math.max(0, at(REVEAL.roll.at)),
        easing: 'cubic-bezier(0.1, 0.7, 0.12, 1)', fill: 'forwards',
      });
    }
    if (secret) {
      // The face-down card builds up: a growing glow and a small, quickening shake.
      secret.animate([
        { transform: 'rotate(0deg)', boxShadow: '0 0 0 0 transparent' },
        { transform: 'rotate(-2deg)', offset: 0.55 }, { transform: 'rotate(2deg)', offset: 0.65 },
        { transform: 'rotate(-3deg)', offset: 0.75 }, { transform: 'rotate(3deg)', offset: 0.85 },
        { transform: 'rotate(-2deg)', offset: 0.93 },
        { transform: 'rotate(0deg)', boxShadow: '0 0 60px 6px color-mix(in srgb, var(--accent) 45%, transparent)' },
      ], { duration: motion.calm() ? 1 : REVEAL.roll.duration, delay: Math.max(0, at(REVEAL.roll.at)), easing: 'ease-in', fill: 'forwards' });
    }
    later(at(REVEAL.land), () => {
      secret?.classList.add('is-flipped');
      if (sec) landReel(sec, true);
    });
    [name, sub, note].forEach((p, i) => p && later(at(REVEAL.text) + i * 90, () => { p.style.opacity = ''; motion.enter(p); }));
    if (got) later(at(REVEAL.button), () => { got.style.opacity = ''; motion.enter(got, { scale: 0.96 }); });
    later(at(REVEAL.text), () => say(v!.role?.bluffer ? `You are ${WORDS.role}.` : `The character is ${el('.bf-name')?.textContent ?? ''}.`));
  }

  function landReel(sec: HTMLElement, animate: boolean) {
    const strip = sec.querySelector<HTMLElement>('.bf-strip');
    if (!strip) return;
    if (!animate) {
      const reel = sec.querySelector<HTMLElement>('.bf-reel')!;
      const card = strip.children[REEL_TARGET] as HTMLElement;
      strip.style.transform = `translateX(${reel.clientWidth / 2 - card.offsetWidth / 2 - card.offsetLeft}px)`;
    }
    strip.classList.add('is-landed');
  }

  function revealWaiting() {
    const w = el('#bf-waiting');
    if (!w) return;
    const r = s();
    const all = r.players.filter((p) => p.playing);
    w.textContent = `${all.filter((p) => p.ack).length} of ${all.length} ready`;
  }

  // ---------- turn order ----------

  const shuffled = (ids: string[]) => [...ids].sort(() => Math.random() - 0.5);
  const orderRow = (id: string) => `<li class="bf-order-row" data-id="${esc(id)}"><span class="bf-num"></span>${avatar(seatOf(id))}
    <span class="bf-who">${esc(seatOf(id)?.name ?? '')}</span>${id === v!.me ? '<span class="bf-you">You</span>' : ''}</li>`;

  function mountOrder(at: (ms: number) => number) {
    const list = el('.bf-order');
    if (!list) return;
    const rows = [...list.children] as HTMLElement[];
    const order = s().order;
    const settle = () => {
      // Names glide from their shuffled spots into the real order.
      const before = new Map(rows.map((row) => [row, row.getBoundingClientRect().top]));
      order.forEach((id) => list.append(rows.find((row) => row.dataset.id === id)!));
      rows.forEach((row) => {
        const dy = before.get(row)! - row.getBoundingClientRect().top;
        if (dy) row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: motion.calm() ? 1 : 450, easing: motion.EASE.move });
      });
      [...list.children].forEach((row, i) => later(i * ORDER.step + 300, () => {
        const num = row.querySelector<HTMLElement>('.bf-num')!;
        num.textContent = String(i + 1).padStart(2, '0');
        motion.enter(num, { toward: 'left', scale: 0.8 });
        if (i === 0) row.classList.add('is-first');
      }));
    };
    if (at(ORDER.shuffle) < 0) {
      settle();
      return;
    }
    motion.stagger(rows, { toward: 'up', step: 70 });
    later(at(ORDER.shuffle), settle);
    later(at(ORDER.shuffle + order.length * ORDER.step + 300), () => {
      const starts = el('.bf-starts');
      if (starts) {
        starts.hidden = false;
        motion.enter(starts, { scale: 0.95 });
        say(starts.textContent ?? '');
      }
    });
  }

  function orderCount() {
    const r = s();
    const c = el('.bf-count');
    if (!c) return;
    const left = r.at + R.orderMs(r.order.length) - client.now();
    const n = Math.ceil(left / 1000);
    const text = left > 0 && left <= ORDER.countdown ? String(n) : '';
    if (c.textContent !== text) {
      c.textContent = text;
      if (text) motion.enter(c, { toward: 'none', scale: 1.25, duration: motion.DURATION.quick });
    }
  }

  // ---------- clues ----------

  function cluesParts() {
    const r = s();
    if (r.settings.mode === 'voice') return voiceParts();
    const n = r.order.length;
    const round = Math.floor(r.turn / Math.max(1, n));
    const speaker = speakerId();
    const mine = speaker === v!.me;
    el('#bf-round')!.textContent = `Clue round ${round + 1}`;
    // The speaker block changes with a quick slide when the turn moves on.
    const away = seatOf(speaker)?.away;
    setHtml('#bf-actions', isHost() && away && !mine ? `<button class="btn btn-sm btn-ghost" data-do="skip">Skip ${esc(seatOf(speaker)?.name ?? '')}</button>` : '');
    const block = el('#bf-log')!;
    if (block.dataset.turn !== String(r.turn)) {
      block.dataset.turn = String(r.turn);
      say(mine ? 'Your turn. Type your clue.' : `${seatOf(speaker)?.name ?? ''} is typing a clue.`);
    }
    chatParts();
    const order = roundOrder();
    const at = order.indexOf(speaker);
    setHtml('#bf-chips', order.map((id, i) => {
      const p = seatOf(id);
      const state = i < at ? 'is-done' : i === at ? 'is-now' : '';
      const label = i < at ? `${icons.check}` : i === at ? 'Speaking' : i === at + 1 ? 'Next' : '';
      return `<li class="bf-chip ${state}"><span class="bf-chip-num">${i + 1}</span>${avatar(p)}<span class="bf-chip-name">${id === v!.me ? 'You' : esc(p?.name ?? '')}</span><span class="bf-chip-state">${label}</span></li>`;
    }).join(''));
    readyParts();
  }

  /** Voice mode: just the speaking order, who's ready, and the ready button. */
  function voiceParts() {
    const r = s();
    setHtml('#bf-chips', r.order.map((id, i) => {
      const p = seatOf(id);
      return `<li class="bf-chip ${p?.ready ? 'is-done' : ''}"><span class="bf-chip-num">${i + 1}</span>${avatar(p)}<span class="bf-chip-name">${id === v!.me ? 'You' : esc(p?.name ?? '')}</span><span class="bf-chip-state" aria-label="${p?.ready ? 'Ready to vote' : ''}">${p?.ready ? icons.check : ''}</span></li>`;
    }).join(''));
    readyParts(true);
  }

  // ---------- chat (text mode) ----------

  const chatBox = () => `<div class="bf-chat panel">
    <div class="bf-log" id="bf-log" role="log" aria-label="Chat"></div>
    <form class="bf-send" id="bf-form"><input class="field" id="bf-msg" maxlength="${R.CHAT_MAX}" autocomplete="off" enterkeyhint="send" aria-label="Message" />
    <button class="btn" type="submit" id="bf-send">Send</button></form>
    <p class="hint" id="bf-turn"></p></div>`;

  function chatParts() {
    const r = s();
    const log = el('#bf-log');
    if (!log) return;
    const clueTime = r.phase === 'clues';
    const mine = clueTime && speakerId() === v!.me;
    const pending = (client.sent.says ?? []).filter((m) => m.round === r.round && !r.chat.some((c) => c.id === m.id));
    const rows = [...r.chat.map((m) => ({ ...m, waiting: false })), ...pending.map((m) => ({ id: m.id, from: v!.me, text: m.text, clue: false, waiting: true }))];
    const html = rows.length ? rows.map((m) => `<p class="bf-msg ${m.clue ? 'is-clue' : ''} ${m.waiting ? 'is-waiting' : ''}">
      <b>${nameOf(m.from)}</b>${m.clue ? '<span class="bf-tag">Clue</span>' : ''}<span>${esc(m.text)}</span></p>`).join('') :
      '<p class="hint bf-empty">No messages yet.</p>';
    if (log.dataset.html !== html) {
      const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      log.dataset.html = html;
      log.innerHTML = html;
      if (atEnd || rows.at(-1)?.from === v!.me) log.scrollTop = log.scrollHeight;
    }
    const input = el<HTMLInputElement>('#bf-msg')!;
    const button = el('#bf-send')!;
    input.placeholder = mine ? 'Type your clue' : 'Message';
    button.className = mine ? 'btn btn-primary' : 'btn';
    button.textContent = mine ? 'Send clue' : 'Send';
    const speaker = seatOf(speakerId());
    el('#bf-turn')!.textContent = !clueTime ? 'Talk it over before the vote.' :
      mine ? 'Your turn: your next message is your clue. Don’t say the name.' : `${speaker?.name ?? ''}’s next message is their clue.`;
  }

  /** Replace markup only when it changed, so focus and transitions survive updates. */
  function setHtml(sel: string, html: string) {
    const node = el(sel);
    if (node && node.dataset.html !== html) {
      node.dataset.html = html;
      node.innerHTML = html;
    }
  }

  // ---------- ready to vote ----------

  /** Clues go round until most players are ready to vote. */
  function readyParts(main = false) {
    const r = s();
    const players = r.players.filter((p) => p.playing);
    const needed = R.neededToVote(r as unknown as R.Room);
    const ready = players.filter((p) => p.ready).length;
    // The meter: one slot per vote needed, filling as players get ready.
    setHtml('#bf-meter', `<div class="bf-slots" aria-hidden="true">${Array.from({ length: needed }, (_, i) =>
      `<span class="${i < ready ? 'is-on' : ''}"></span>`).join('')}</div>
      <p><b>${Math.min(ready, needed)}</b> of <b>${needed}</b> needed to vote${ready > needed ? ` · ${ready} ready` : ''}</p>`);
    const mine = me().ready;
    setHtml('#bf-ready', `<button class="btn ${main && !mine ? 'btn-primary' : ''}" data-do="ready" aria-pressed="${mine}">${mine ? 'Not ready' : 'Ready to vote'}</button>` +
      (isHost() ? '<button class="link" data-do="callVote">Vote now</button>' : ''));
  }

  // ---------- voting ----------

  function voteParts() {
    const r = s();
    const mine = me();
    const sent = client.sent.vote;
    const locked = mine.voted || !!sent;
    const options = r.players.filter((p) => p.playing && p.id !== v!.me && (!r.candidates.length || r.candidates.includes(p.id)));
    if (sent && !pick) pick = sent.target;
    setHtml('#bf-ballot', options.map((p) =>
      `<button class="bf-pick" data-do="pick" data-value="${esc(p.id)}" aria-pressed="${pick === p.id}" ${locked ? 'disabled' : ''}>
        ${avatar(p)}<span>${esc(p.name)}</span></button>`).join(''));
    setHtml('#bf-actions', locked ? '<p class="bf-locked">Vote locked. Waiting for the others…</p>' :
      `<button class="btn btn-primary" data-do="confirm" ${pick ? '' : 'disabled'}>Confirm vote</button>`);
    const players = r.players.filter((p) => p.playing);
    el('#bf-voted')!.textContent = `${players.filter((p) => p.voted).length} of ${players.length} voted`;
  }

  // ---------- the vote reveal ----------

  function tallyView(): string {
    const r = s();
    const players = r.players.filter((p) => p.playing);
    return `<section class="bf-scene bf-tally">
      <p class="bf-title">The votes are in…</p>
      <div class="bf-columns">${players.map((p) => `<div class="bf-column" data-id="${esc(p.id)}">
        <div class="bf-dots"></div>${avatar(p)}<span class="bf-column-name">${p.id === v!.me ? 'You' : esc(p.name)}</span>
        <b class="bf-column-n">0</b></div>`).join('')}</div>
      <div class="bf-verdict" role="status"><p class="bf-big" hidden></p><p class="bf-sub" hidden></p></div></section>`;
  }

  function mountTally(at: (ms: number) => number) {
    const r = s();
    const votes = Object.entries(r.votes);
    const cols = new Map([...root.querySelectorAll<HTMLElement>('.bf-column')].map((c) => [c.dataset.id!, c]));
    const late = at(TALLY.lead + votes.length * TALLY.step) < 0;
    // Votes land one at a time, each as a dot with the voter's initials.
    votes.forEach(([voter, target], i) => later(late ? 0 : at(TALLY.lead + i * TALLY.step), () => {
      const col = cols.get(target);
      if (!col) return;
      const dot = document.createElement('span');
      dot.className = 'bf-dot';
      dot.textContent = initials(seatOf(voter)?.name ?? '?');
      dot.title = seatOf(voter)?.name ?? '';
      col.querySelector('.bf-dots')!.append(dot);
      const n = col.querySelector<HTMLElement>('.bf-column-n')!;
      n.textContent = String(Number(n.textContent) + 1);
      if (!late) motion.enter(dot, { toward: 'down', scale: 0.6, duration: 260 });
    }));
    const counted = TALLY.lead + votes.length * TALLY.step + 200;
    const big = el('.bf-verdict .bf-big')!;
    const sub = el('.bf-verdict .bf-sub')!;
    const show = (node: HTMLElement, text: string) => { node.textContent = text; node.hidden = false; if (!late) motion.enter(node, { scale: 0.96 }); };
    later(late ? 0 : at(counted), () => {
      // The most-voted player steps forward; everyone else fades back.
      const top = r.accused ? [r.accused] : r.candidates;
      cols.forEach((col, id) => col.classList.toggle(top.includes(id) ? 'is-top' : 'is-back', true));
      if (r.accused) {
        const n = votes.filter(([, t]) => t === r.accused).length;
        show(big, `${nameOf(r.accused)} ${r.accused === v!.me ? 'get' : 'got'} ${n} ${n === 1 ? 'vote' : 'votes'}.`);
        show(sub, `Were they ${WORDS.role}?`);
      } else show(big, `It’s a tie between ${r.candidates.map(nameOf).join(' and ')}.`);
      say(big.textContent ?? '');
    });
    later(late ? 0 : at(counted + TALLY.pause), () => {
      if (!r.accused) return show(sub, r.stage === 2 ? `Another tie. ${WORDS.Role} gets away.` : 'Talk it over, then vote between them.');
      const caught = r.caught;
      el('.bf-tally')?.classList.add(caught ? 'is-caught' : 'is-wrong');
      show(big, caught ? `${WORDS.Role} is caught!` : 'Wrong person.');
      show(sub, caught ? `${nameOf(r.accused)} ${r.accused === v!.me ? 'were' : 'was'} bluffing. One last chance to steal the win…`
        : `${nameOf(r.accused)} ${r.accused === v!.me ? 'were' : 'was'} innocent. ${WORDS.Role} got away.`);
      say(`${big.textContent} ${sub.textContent}`);
    });
  }

  // ---------- the final guess ----------

  const guessing = () => v!.role?.bluffer === true;

  function guessView(): string {
    const r = s();
    if (!guessing()) {
      return `<section class="bf-scene"><p class="bf-title">Last chance</p>
        <h1 class="bf-big">${nameOf(r.accused)} ${r.accused === v!.me ? 'are' : 'is'} guessing the character…</h1>
        <p class="hint">A right guess steals the win. ${poolFor(r.series).length} characters to pick from.</p>${peekButton()}</section>`;
    }
    const cats = getCategories(r.series);
    return `<section class="bf-scene bf-guess">
      <p class="bf-title">Last chance</p>
      <h1 class="bf-big">Guess the character to steal the win</h1>
      <div class="bf-filter">
        <input class="field" type="search" id="bf-search" maxlength="40" placeholder="Search characters" aria-label="Search characters">
        ${cats.length > 1 ? `<select class="field" id="bf-series" aria-label="Filter series"><option value="">All series</option>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>` : ''}
      </div>
      <div class="grid bf-grid" role="group" aria-label="Characters"></div>
      <div class="bf-guess-bar"><span id="bf-guess-pick" class="hint">Pick a character</span>
        <button class="btn btn-primary" data-do="lock" disabled>Lock in guess</button></div></section>`;
  }

  const guessCards = new Map<string, HTMLButtonElement>();

  function mountGuess() {
    const grid = el('.bf-grid');
    if (!grid) return;
    search = series = '';
    guessCards.clear();
    fillGrid(grid, guessCards, poolFor(s().series));
    motion.enter(grid);
  }

  function guessParts() {
    if (!guessing()) return;
    const sent = client.sent.guess;
    const q = search.trim().toLowerCase();
    for (const [key, card] of guessCards) {
      const c = character(key)!;
      card.hidden = (!!q && !c.name.toLowerCase().includes(q)) || (!!series && c.category.id !== series);
      card.classList.toggle('is-picked', key === guessPick);
      card.setAttribute('aria-pressed', String(key === guessPick));
      card.disabled = !!sent;
    }
    root.querySelectorAll<HTMLElement>('.bf-grid .grid-group').forEach((h) => {
      let next = h.nextElementSibling;
      while (next?.matches('.card[hidden]')) next = next.nextElementSibling;
      h.hidden = !next?.matches('.card');
    });
    const label = el('#bf-guess-pick')!;
    label.textContent = sent ? 'Guess locked in.' : guessPick ? character(guessPick)!.name : 'Pick a character';
    const lock = el<HTMLButtonElement>('[data-do=lock]');
    if (lock) lock.disabled = !guessPick || !!sent;
  }

  // ---------- results ----------

  function resultsView(): string {
    const r = s();
    const won = R.blufferWon(r.outcome);
    const c = character(r.secret);
    const b = seatOf(r.bluffer);
    const reason = {
      caught: `${nameOf(r.bluffer)} ${r.bluffer === v!.me ? 'were' : 'was'} caught.`,
      escaped: `${nameOf(r.bluffer)} ${r.bluffer === v!.me ? 'were' : 'was'} never caught.`,
      stole: `${nameOf(r.bluffer)} ${r.bluffer === v!.me ? 'were' : 'was'} caught, but guessed the character.`,
      missed: r.guessed ? `${nameOf(r.bluffer)} guessed ${esc(character(r.guessed)?.name ?? '')}. Wrong.` : `${nameOf(r.bluffer)} ran out of time to guess.`,
      tied: `Two tied votes in a row. ${WORDS.Role} got away.`,
      '': '',
    }[r.outcome];
    const votes = Object.entries(r.votes);
    const scores = [...r.players].sort((a, b2) => b2.points - a.points);
    const host = isHost();
    const ready = r.players.length >= R.MIN_PLAYERS && !r.players.some((p) => p.away);
    return `<section class="bf-scene bf-results ${won ? 'is-bluffer' : 'is-players'}">
      <p class="bf-title">${esc(reason)}</p>
      <h1 class="bf-big">${won ? `${WORDS.Role} wins` : 'The players win'}</h1>
      <div class="bf-pair">
        <figure>${c ? portrait(r.secret) : ''}<figcaption><strong>${esc(c?.name ?? '')}</strong><small>${esc(c?.category.name ?? '')}</small></figcaption></figure>
        <figure class="bf-bluffer"><div class="bf-secret is-flipped is-static"><div class="bf-face bf-front">${MARK}</div></div>
          <figcaption><strong>${b ? named(b) : ''}</strong><small>${WORDS.Role}</small></figcaption></figure>
      </div>
      <div class="bf-tables">
        ${votes.length ? `<div><p class="label">Votes</p><ul class="bf-list">${votes.map(([from, to]) =>
          `<li><span>${nameOf(from)}</span><span aria-hidden="true">→</span><span class="${to === r.bluffer ? 'is-hit' : ''}">${nameOf(to)}</span></li>`).join('')}</ul></div>` : ''}
        <div><p class="label">Points</p><ul class="bf-list">${scores.map((p) =>
          `<li><span>${named(p)}</span><b>${p.points}</b></li>`).join('')}</ul></div>
      </div>
      ${host ? `<div class="bf-next">${kit.startButton(act('start'), ready, 'Play again')}
        <button class="btn" data-do="settings">Change settings</button>${kit.leaveButton(act('end'), 'End game')}</div>`
        : kit.waitingFor(r.players[0].name)}
    </section>`;
  }

  // ---------- hold to peek ----------

  const peekButton = () => `<button class="btn btn-wide bf-peek" data-peek>Hold to peek</button>`;

  function showPeek() {
    const role = v?.role;
    const card = el('#bf-peek');
    if (!role || !card) return;
    card.innerHTML = role.bluffer
      ? `<div class="bf-secret is-flipped is-static"><div class="bf-face bf-front">${MARK}</div></div><strong>You’re ${WORDS.role}</strong>
         <small>${role.hint ? `Hint · ${esc(getCategories([role.hint])[0]?.name ?? '')}` : 'No hint this round.'}</small>`
      : `${portrait(role.secret)}<strong>${esc(character(role.secret)?.name ?? '')}</strong><small>${esc(character(role.secret)?.category.name ?? '')}</small>`;
    card.hidden = false;
  }

  function hidePeek() {
    const card = el('#bf-peek');
    if (card) card.hidden = true;
  }

  root.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('[data-peek]')) showPeek();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
    root.addEventListener(type, (e) => { if ((e.target as Element).closest?.('[data-peek]') || type === 'pointerup') hidePeek(); }, true);
  }
  root.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && (e.target as Element).closest('[data-peek]')) {
      e.preventDefault();
      showPeek();
    }
  });
  root.addEventListener('keyup', (e) => { if ((e.target as Element).closest('[data-peek]')) hidePeek(); });
  addEventListener('blur', hidePeek);
  document.addEventListener('visibilitychange', hidePeek);

  // ---------- input ----------

  function dialog(content: string) {
    const d = el<HTMLDialogElement>('dialog')!;
    d.innerHTML = content + '<button class="btn btn-wide" data-do="close">Close</button>';
    d.setAttribute('aria-label', d.querySelector('h2')?.textContent ?? '');
    if (!d.open) d.showModal();
  }

  root.addEventListener('click', (e) => {
    const target = e.target as Element;
    const card = target.closest<HTMLButtonElement>('.bf-grid .card');
    if (card && !card.disabled) {
      guessPick = card.dataset.id!;
      return guessParts();
    }
    const button = target.closest<HTMLButtonElement>('button[data-do]');
    if (!button || button.disabled || button.ariaDisabled === 'true' || !v) return;
    const { do: action, value = '' } = button.dataset;
    switch (action) {
      case 'copy': return void kit.copyInvite(button, `${location.origin}${location.pathname}?game=bluff&join=${s().code}`);
      case 'rules': return dialog(`<h2>How to play</h2>
        <p>Everyone gets the same secret character, except one player: ${WORDS.role}. ${WORDS.Role} only learns the series, if hints are on.</p>
        <p>Take turns giving a one-word clue in the order shown, round after round: out loud in voice chat mode, or typed in the chat in text chat mode. Don’t say the name, and don’t make it too obvious.</p>
        <p>Talk it over as you go. When most of you are ready to vote, everyone votes in secret for who they think is bluffing.</p>
        <p>If ${WORDS.role} escapes the vote, they win. If they’re caught, they get ${spellDuration(R.GUESS_MS)} to guess the character and steal the win.</p>`);
      case 'close': return el<HTMLDialogElement>('dialog')!.close();
      case 'leave':
        if (layout !== 'lobby' && !confirm('Leave this room? The round will end for everyone.')) return;
        return client.leave();
      case 'category': return client.series(value);
      case 'start': return client.begin();
      case 'ack': return client.ack();
      case 'skip': return client.skip();
      case 'ready': return client.ready(!me().ready);
      case 'callVote': return client.callVote();
      case 'pick':
        pick = value;
        return voteParts();
      case 'confirm':
        if (pick) client.vote(pick);
        return voteParts();
      case 'lock':
        if (guessPick) client.guess(guessPick);
        return guessParts();
      case 'settings': return client.lobby(false);
      case 'end':
        if (confirm('End the game? Everyone goes back to the lobby and the points reset.')) client.lobby(true);
        return;
    }
  });
  root.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement;
    if (form.id !== 'bf-form') return;
    e.preventDefault();
    const input = el<HTMLInputElement>('#bf-msg')!;
    const text = R.cleanChat(input.value);
    if (!text) return;
    client.say(text);
    input.value = '';
    chatParts();
  });
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'bf-search') {
      search = t.value.replace(/[\p{Cc}\p{Cf}<>]/gu, '').slice(0, 40);
      guessParts();
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.id === 'bf-series') { series = t.value; return guessParts(); }
    const on = t.value === 'on';
    if (t.id === 'mode') client.settings({ mode: t.value === 'text' ? 'text' : 'voice' });
    if (t.id === 'turnMs') client.settings({ turnMs: Number(t.value) });
    if (t.id === 'hint') client.settings({ hint: on });
  });
  let resizeFrame = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { if (layout === 'lobby') kit.fitLobby(el('.lobby')); });
  });
  root.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement) e.target.remove();
  }, true);

  if (!location.search.includes('join=') && client.resume()) {
    root.innerHTML = '<main class="home bluff"><p class="hint">Reconnecting…</p></main>';
  } else home();
}
