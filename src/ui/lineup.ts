/**
 * Lineup screens: lobby, ordering the cards, and the reveal.
 * Built from the shared kit (see docs/UI.md); lineup.css holds only the parts
 * no other game has (the card track and the flip cards).
 */
import './lineup.css';
import { getCategories, lookupCharacter } from '../categories';
import { Client, type View } from '../lineup/client';
import { prompts } from '../lineup/prompts';
import * as R from '../lineup/rules';
import { setBackdrop } from './backdrop';
import { portraitInner } from './grid';
import { renderHome } from './home';
import { icons } from './icons';
import * as kit from './kit';
import * as motion from './motion';
import { esc, spellDuration } from './util';
import { INTRO, INTRO_LEAD } from '../lineup/intro';

const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;
const nameOf = (key: string) => lookupCharacter(key)?.name ?? '';
const portrait = (key: string) => portraitInner(lookupCharacter(key)!);
const LOBBY_NOTE = `Everyone orders the same cards. The Judge starts ${spellDuration(R.JUDGE_HEADSTART_MS)} early.`;
const phone = matchMedia('(max-width: 640px)');
/** How far through a flip the card faces up (matches --land in lineup.css). */
const LAND_AT = 0.55;
const GRIP = '<svg width="14" height="18" viewBox="0 0 14 18" fill="currentColor"><circle cx="4" cy="3" r="1.6"/><circle cx="10" cy="3" r="1.6"/><circle cx="4" cy="9" r="1.6"/><circle cx="10" cy="9" r="1.6"/><circle cx="4" cy="15" r="1.6"/><circle cx="10" cy="15" r="1.6"/></svg>';

type Snapshot = View['room'];
type Seat = Snapshot['players'][number];

export function lineup(root: HTMLElement): void {
  let v: View | undefined;
  let layout = '';
  /** The round the card track was built for, and the stage key of the reveal. */
  let trackRound = -1;
  let stageKey = '';
  let order: string[] = [];
  let fixed = new Set<string>();
  let selected = '';
  let held = '';
  let heldStart: string[] = [];
  let said = Infinity;
  let skipped = false;
  let flipped = 0;
  let done = false;
  let clock = 0;
  /** Whether the bar last showed guessers as waiting for the Judge's head start. */
  let barWaiting = false;
  let drag: {
    key: string; id: number; x0: number; y0: number; gx: number; gy: number; on: boolean; tapOnly?: boolean;
  } | null = null;

  const el = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const say = (text: string) => { const s = el('#ln-say'); if (s) s.textContent = text; };
  const client = new Client(update, (message) => { const e = el('.ln-error'); if (e) e.textContent = message; }, home);

  // ---------- home ----------

  function home(message = '') {
    layout = '';
    clearInterval(clock);
    setBackdrop();
    const invite = new URLSearchParams(location.search).get('join');
    history.replaceState(null, '', '?game=lineup' + (invite ? '&join=' + encodeURIComponent(invite) : ''));
    const enter = (name: string, code?: string) => {
      root.querySelectorAll<HTMLButtonElement>('form button').forEach((b) => (b.disabled = true));
      const btn = el(code ? 'button[type=submit]' : '[data-act=create]');
      if (btn) btn.textContent = code ? 'Joining…' : 'Creating…';
      client.enter(name, code);
    };
    renderHome(root, {
      create: (name) => enter(name),
      join: (name, code) => {
        history.replaceState(null, '', '?game=lineup&join=' + code);
        enter(name, code);
      },
    }, message, 'lineup');
  }

  // ---------- rendering ----------

  const me = (s = v!.room) => s.players.find((p) => p.id === v!.me)!;
  const isHost = () => v!.room.players[0].id === v!.me;
  const named = (p: Seat) => esc(p.name) + (p.id === v!.me ? ' (you)' : '');
  const judgeSeat = () => v!.room.players.find((p) => p.id === v!.room.judge);

  function update(next: View) {
    v = next;
    const s = next.room;
    const want = s.phase === 'lobby' ? 'lobby' : s.phase === 'rank' ? 'rank' : 'reveal';
    if (want !== layout) {
      const from = layout;
      layout = want;
      // A round that hasn't started its clock yet opens with the word reveal.
      if (want === 'rank' && client.now() < s.started - 300) return intro();
      // Time's up: the lineups slide off to the left and the reveal comes in from the right.
      if (from === 'rank' && want === 'reveal') return slideToReveal();
      shell();
    }
    // The previous screen is still fading out; the intro renders when it's gone.
    if (fading) return;
    render();
  }

  function render() {
    const s = v!.room;
    history.replaceState(null, '', '?game=lineup');
    setBackdrop(s.series);
    if (layout === 'lobby') return lobbyView();
    if (layout === 'rank') rankView();
    else revealView();
    bar();
    // The bar's height can change with the player list, so fit after it.
    if (layout === 'rank' && !drag) fitRank();
    if (layout === 'reveal') fitReveal();
  }

  function shell() {
    trackRound = -1;
    stageKey = '';
    clearInterval(clock);
    root.innerHTML = `<main class="lineup room">
      ${layout === 'lobby' ? '' : kit.gameBar('lineup',
        (layout === 'rank' && phone.matches ? '' : `<span class="bar-code" title="Lobby code">${esc(v!.room.code)}</span>`) +
          (layout === 'rank' ? kit.countdown() : ''),
        `<div class="bar-players" id="ln-players"></div>${kit.barLeave(act)}`)}
      <div class="ln-error" role="alert"></div>
      <div id="ln-content"></div>
      <dialog class="dialog"></dialog>
      <p class="sr-only" role="status" id="ln-say"></p>
    </main>`;
    window.scrollTo(0, 0);
    if (layout !== 'lobby') clock = window.setInterval(tick, 100);
  }

  function bar() {
    const s = v!.room;
    const list = el('#ln-players');
    if (!list) return;
    // Until the reveal finishes, show wins from before this round so the result isn't spoiled.
    const hide = s.phase === 'reveal' && !done;
    list.innerHTML = s.players.map((p) => {
      const wins = p.wins - (hide && s.winners.includes(p.id) ? 1 : 0);
      const state = p.away ? 'Offline' : s.phase !== 'rank' || !p.playing ? '' : p.ready ? 'Ready' : p.id === s.judge ? 'Judging' :
        client.now() < R.guesserStart(s) ? 'Waiting' : 'Ordering';
      // Phones show a check for Ready and nothing else, to keep the bar to two rows.
      const shown = phone.matches ? (p.ready && s.phase === 'rank' ? icons.check : p.away ? state : '') : state;
      return `<span class="pl"><span class="dot ${p.away ? '' : 'dot-on'}" aria-hidden="true"></span><span class="pl-name">${named(p)}</span>` +
        `<span class="pl-score" title="Rounds won" aria-label="${wins} ${wins === 1 ? 'win' : 'wins'}">${wins}</span>` +
        (shown ? `<span class="pl-state ${p.ready ? 'is-locked' : ''}" aria-label="${state}">${shown}</span>` : '') + '</span>';
    }).join('');
  }

  // ---------- lobby ----------

  function lobbyView() {
    const s = v!.room;
    const host = isHost();
    const focused = document.activeElement as HTMLElement | null;
    const restore = focused?.id ? '#' + focused.id : focused?.dataset.value ? `[data-value="${CSS.escape(focused.dataset.value)}"]` : '';
    const max = Math.min(R.MAX_CARDS, R.poolSize(s.series));
    const slider = kit.slider({ id: 'cards', label: 'Cards', value: Math.min(s.count, max), min: Math.min(R.MIN_CARDS, max), max, editable: host });
    const ready = s.players.length >= 2 && !s.players.some((p) => p.away);
    const chosen = s.series;
    const setup = host
      ? kit.categoryPicker(chosen, act, (c) => chosen.length === 1 && chosen.includes(c.id)) +
        kit.startControls(slider, LOBBY_NOTE, kit.startButton(act('start'), ready))
      : `<div class="lobby-summary">${kit.categorySummary(chosenCategories())}
          <div class="lobby-block">${slider}<p class="hint">${LOBBY_NOTE}</p></div>
        </div>${kit.waitingFor(s.players[0].name)}`;
    const seats = s.players.map((p, i): kit.Seat => ({
      name: p.name, online: !p.away,
      role: (i === 0 ? 'Host' : 'Player') + (p.id === v!.me ? ' (you)' : ''),
      status: p.away ? 'Reconnecting…' : p.id === s.next ? 'Judge' : 'Guesser',
    }));
    const judges = s.players.map((p) => ({ value: p.id, label: p.name, selected: p.id === s.next }));
    const extra = `<div class="lobby-extra">${kit.selectField('next', 'First Judge', judges, host, true)}<button class="link" data-do="rules">How to play</button></div>` +
      (s.notice ? `<p class="warn" role="status">${esc(s.notice)}</p>` : '');
    el('#ln-content')!.innerHTML = kit.lobbyLayout({
      game: 'lineup', act, selected: chosen.length, setup,
      info: kit.invite(s.code, act) + kit.seats(seats, R.MAX_PLAYERS, 'Waiting for players…', extra),
    });
    if (restore) el(restore)?.focus({ preventScroll: true });
    kit.fitLobby(el('.lobby'));
  }

  const chosenCategories = () => getCategories(v!.room.series);

  // ---------- the intro: the word reveal before each round ----------
  //
  // The steps and their timing live in lineup/intro.ts. The timeline starts at
  // started - INTRO_MS on the host's clock, so every screen plays it together
  // and a late screen joins partway through.

  let fading = false;

  /** performance.now() time at which this round's intro began. */
  const introOrigin = () => performance.now() + (v!.room.started - R.INTRO_MS - client.now());

  function intro() {
    const origin = introOrigin();
    const fade = Math.max(0, motion.timeline(origin).at(INTRO.fadeOut));
    const old = root.querySelector('main');
    fading = true;
    if (old && fade > 0) void motion.exit(old, { toward: 'none', scale: 0.985, duration: fade });
    setTimeout(() => {
      fading = false;
      if (layout !== 'rank' || !v) return;
      shell();
      render();
      stage(origin);
    }, fade);
  }

  function stage(origin: number) {
    const s = v!.room;
    const main = root.querySelector('main')!;
    const word = prompts[s.prompt].word;
    const { at, after } = motion.timeline(origin);
    const part = (sel: string) => main.querySelector<HTMLElement>(sel);
    const parts = {
      bar: part('.bar'), lead: part('.ln-prompt p'), head: part('.ln-prompt h1'),
      board: part('.ln-board'), foot: part('.ln-foot'), wait: part('.ln-headstart'),
    };
    const all = Object.values(parts).filter((p): p is HTMLElement => !!p);
    const show = (p: HTMLElement | null) => { if (p) p.style.opacity = ''; };
    all.forEach((p) => (p.style.opacity = '0'));

    // Past the glide already (a slow connection or a refresh): show the round as it is.
    if (at(INTRO.glide.at) < 0) return all.forEach(show);

    const layer = document.createElement('div');
    layer.className = 'ln-intro';
    layer.innerHTML = `<p class="ln-intro-lead">${esc(INTRO_LEAD)}</p><div class="ln-intro-word" aria-hidden="true"></div>`;
    main.append(layer);
    const lead = layer.querySelector<HTMLElement>('.ln-intro-lead')!;
    const box = layer.querySelector<HTMLElement>('.ln-intro-word')!;
    motion.enter(lead, { duration: INTRO.lead.duration, delay: Math.max(0, at(INTRO.lead.at)) });

    // The roll: quick at first, slowing to a stop on the real word.
    const r = INTRO.roll;
    const when = (i: number) => {
      const x = i / r.steps;
      return r.at + r.duration * (0.25 * x + 0.75 * x * x);
    };
    const others = prompts.map((p) => p.word).filter((w) => w !== word);
    let last = '';
    for (let i = 0; i <= r.steps; i++) {
      const final = i === r.steps;
      let next = word;
      if (!final) do next = others[Math.floor(Math.random() * others.length)]; while (next === last && others.length > 1);
      last = next;
      if (!final && at(when(i)) < -150) continue;
      const step = final ? r.land : Math.min(r.maxStep, (when(i + 1) - when(i)) * 0.85);
      after(when(i), () => roll(box, next, final, step));
    }
    after(r.at + r.duration, () => say(`${INTRO_LEAD} ${word}.`));

    // The glide: the word moves into the header's place and size, and the lead
    // crossfades into "Order them based on:" on the way.
    after(INTRO.glide.at, () => {
      if (!parts.head || !parts.lead) return;
      const g = INTRO.glide.duration;
      motion.glide(box, parts.head, { duration: g });
      motion.glide(lead, parts.lead, { duration: g, fade: true });
      show(parts.lead);
      motion.enter(parts.lead, { toward: 'none', duration: motion.DURATION.quick, delay: g * 0.55 });
      setTimeout(() => {
        show(parts.head);
        layer.remove();
      }, motion.calm() ? 0 : g);
    });

    // Under the settling word: the bar, then the cards, or for a guesser the Judge's head start.
    after(INTRO.board.at, () => {
      show(parts.bar);
      if (parts.bar) motion.enter(parts.bar, { toward: 'none' });
      if (waiting && parts.wait) {
        show(parts.wait);
        motion.stagger(parts.wait.children, { step: INTRO.board.step * 2 });
      } else enterBoard();
    });
  }

  /** The track and cards come in: the ends fade in, the arrow draws, the cards rise one by one, then Ready. */
  function enterBoard() {
    const board = el('.ln-board');
    const foot = el('.ln-foot');
    if (!board || !foot) return;
    board.style.opacity = '';
    foot.style.opacity = '';
    const settle = INTRO.board.step * 4;
    board.querySelectorAll('.ln-end').forEach((e) => motion.enter(e, { toward: 'none', delay: settle }));
    const arrow = board.querySelector('.ln-arrow');
    if (arrow) motion.draw(arrow, { delay: settle });
    const landed = motion.stagger(board.querySelectorAll('.ln-slot'), { scale: 0.96, step: INTRO.board.step });
    motion.enter(foot, { toward: 'none', delay: landed - settle });
  }

  /** Time's up: the lineups slide off to the left and the reveal comes in from the right. */
  function slideToReveal() {
    const old = root.querySelector('main');
    fading = true;
    const next = () => {
      fading = false;
      if (layout !== 'reveal' || !v) return;
      shell();
      render();
      const main = root.querySelector('main');
      if (main) motion.enter(main, { toward: 'left', distance: 48 });
    };
    if (!old) return next();
    void motion.exit(old, { toward: 'left', distance: 48 }).then(next);
  }

  /** One step of the roll: the old word leaves upward as the new one comes up from below. */
  function roll(box: HTMLElement, text: string, final: boolean, duration: number) {
    const calm = motion.calm();
    const out = box.querySelector<HTMLElement>('span:last-child');
    const span = document.createElement('span');
    span.textContent = text;
    box.append(span);
    if (out) {
      out.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: calm ? 'none' : 'translateY(-55%)' }],
        { duration, easing: motion.EASE.in, fill: 'forwards' }).finished.then(() => out.remove(), () => {});
    }
    // The last word overshoots a little and settles, so the stop feels deliberate.
    const frames: Keyframe[] = final && !calm
      ? [{ opacity: 0, transform: 'translateY(55%)' }, { opacity: 1, transform: 'translateY(-6%) scale(1.06)', offset: 0.6 }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 0, transform: calm ? 'none' : 'translateY(55%)' }, { opacity: 1, transform: 'none' }];
    span.animate(frames, { duration, easing: motion.EASE.out, fill: 'backwards' });
  }

  // ---------- ordering ----------

  const canEdit = () => {
    const s = v!.room;
    const mine = me();
    const now = client.now();
    return s.phase === 'rank' && mine.playing && !mine.ready && now >= R.startFor(s, v!.me) && now < R.deadline(s);
  };

  function promptHeader() {
    const p = prompts[v!.room.prompt];
    return `<header class="ln-prompt"><p>Order them based on:</p><h1 id="ln-word">${esc(p.word)}</h1></header>`;
  }

  function ends(inner: string) {
    const p = prompts[v!.room.prompt];
    return `<div class="ln-board" style="--n: ${v!.room.cards.length}">
      <p class="ln-end ln-low">${esc(p.low)}</p><span class="ln-arrow" aria-hidden="true"></span><p class="ln-end ln-high">${esc(p.high)}</p>
      ${inner}
    </div>`;
  }

  function rankView() {
    const s = v!.room;
    const mine = me();
    if (trackRound !== s.round) {
      trackRound = s.round;
      order = [...v!.order];
      fixed = new Set(R.fixedSlots(s.cards, prompts[s.prompt]).keys());
      selected = held = '';
      said = Infinity;
      const p = prompts[s.prompt];
      el('#ln-content')!.innerHTML = `<section class="ln-stage" aria-labelledby="ln-word">
        ${promptHeader()}
        ${ends(`<ol class="ln-track" aria-label="Your lineup, from ${esc(p.low)} to ${esc(p.high)}">${s.cards.map((_, i) =>
          `<li class="ln-slot"><span class="ln-num" aria-hidden="true">${i + 1}</span></li>`).join('')}</ol>`)}
        <div class="ln-foot"><p class="hint" id="ln-role"></p><button class="btn btn-primary" id="ln-ready" data-do="ready"></button></div>
        ${headstartPanel()}
      </section>`;
      const slots = [...root.querySelectorAll('.ln-slot')];
      order.forEach((key, i) => {
        slots[i].insertAdjacentHTML('beforeend', `<button class="ln-card" data-key="${esc(key)}" ${fixed.has(key) ? 'data-fixed' : ''}>
          ${portrait(key)}<span class="ln-name">${esc(nameOf(key))}</span><span class="ln-grip" aria-hidden="true">${GRIP}</span></button>`);
      });
      // Load every picture now, even while the cards are hidden (the intro or the
      // Judge's head start), so none come in blank.
      root.querySelectorAll<HTMLImageElement>('.ln-card img').forEach((img) => (img.loading = 'eager'));
      labelCards();
      bindTrack();
      fitRank();
      if (!mine.playing) el('#ln-ready')!.hidden = true;
      waiting = null;
    } else if (!drag && !held) {
      // Another browser tab (or a resume) may have the newer arrangement.
      if (v!.order.join() !== order.join()) place(v!.order, true);
    }
    status();
    headstart();
  }

  // ---------- the Judge's head start ----------
  //
  // The Judge starts ordering when the intro ends. Guessers see who the Judge is
  // and the head-start countdown in the top bar (the same timer as every round).
  // When it runs out, the panel leaves and the cards come in exactly as they do
  // after the intro. Everyone's time ends together.

  /** Whether this guesser is waiting out the head start; null until the round's first check. */
  let waiting: boolean | null = null;

  const inHeadstart = () => {
    const s = v!.room;
    return s.judge !== v!.me && me().playing && client.now() < R.guesserStart(s);
  };

  function headstartPanel() {
    const s = v!.room;
    const judge = judgeSeat();
    if (s.judge === v!.me || !me().playing || !judge) return '';
    return `<div class="ln-headstart" role="status">
      <p class="ln-hs-lead">The Judge</p>
      <p class="ln-hs-name">${esc(judge.name)}</p>
      <p class="ln-hs-lead">is ordering the cards.</p>
      <p class="hint">You’re up when the timer hits 0:00. Then order them the way you think ${esc(judge.name)} did.</p>
    </div>`;
  }

  /** Show the panel during the head start, and bring the cards in when it ends. */
  function headstart() {
    const stage = el('.ln-stage');
    const panel = el('.ln-headstart');
    if (!stage || !panel) return;
    const active = inHeadstart();
    if (active === waiting) return;
    const first = waiting === null;
    waiting = active;
    const judge = judgeSeat()?.name ?? 'The Judge';
    if (first) {
      stage.classList.toggle('is-waiting', active);
      panel.hidden = !active;
      if (active) say(`${judge} is the Judge and is ordering the cards. Your turn starts in ${spellDuration(R.guesserStart(v!.room) - client.now())}.`);
      fitRank();
      return;
    }
    if (active) return;
    say(`Your turn. You have ${spellDuration(R.RANK_MS)}.`);
    void motion.exit(panel, { toward: 'up' }).then(() => {
      panel.hidden = true;
      stage.classList.remove('is-waiting');
      fitRank();
      enterBoard();
    });
  }

  function status() {
    const s = v!.room;
    const mine = me();
    const judge = judgeSeat();
    const now = client.now();
    const over = now >= R.deadline(s);
    const button = el<HTMLButtonElement>('#ln-ready')!;
    const done = mine.ready || over;
    const others = s.players.filter((p) => p.playing && p.id !== v!.me && !p.ready && !p.away);
    let text: string;
    if (!mine.playing) text = 'You joined during this round. You’re in the next one.';
    else if (!done) text = mine.id === s.judge ? 'You’re the Judge. Order them your way.' : `Order them the way you think ${esc(judge?.name ?? 'the Judge')} will.`;
    else if (judge && judge.id !== v!.me && !judge.ready && !judge.away) text = `Waiting for ${esc(judge.name)} to finish.`;
    else if (others.length) text = 'Locked in. Waiting for everyone else.';
    else text = 'Locked in.';
    const role = el('#ln-role')!;
    if (role.innerHTML !== text) {
      role.innerHTML = text;
      fitRank();
    }
    button.textContent = over && !mine.ready ? 'Time’s up' : mine.ready ? 'Change' : 'Ready';
    button.className = mine.ready || over ? 'btn' : 'btn btn-primary';
    button.disabled = over;
    root.querySelector('.ln-track')?.classList.toggle('is-locked', done);
    for (const c of root.querySelectorAll<HTMLElement>('.ln-card')) c.ariaDisabled = String(done);
  }

  function labelCards() {
    const n = order.length;
    root.querySelectorAll<HTMLElement>('.ln-card').forEach((c) => {
      const key = c.dataset.key!;
      const i = order.indexOf(key);
      c.setAttribute('aria-label', `${nameOf(key)}, ${i + 1} of ${n}`);
      c.setAttribute('aria-pressed', String(key === selected || key === held));
      c.classList.toggle('is-selected', key === selected || key === held);
    });
  }

  /** Put the cards in `next` order, sliding the ones that moved (FLIP). */
  function place(next: string[], animate: boolean, still = '') {
    const cards = new Map([...root.querySelectorAll<HTMLElement>('.ln-card')].map((c) => [c.dataset.key!, c]));
    const before = new Map([...cards].map(([k, c]) => [k, c.getBoundingClientRect()]));
    const slots = [...root.querySelectorAll('.ln-slot')];
    next.forEach((k, i) => { if (cards.get(k)!.parentElement !== slots[i]) slots[i].append(cards.get(k)!); });
    order = next;
    labelCards();
    if (!animate) return;
    for (const [k, c] of cards) {
      if (k === still) continue;
      const a = before.get(k)!;
      const b = c.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (!dx && !dy) continue;
      c.style.transition = 'none';
      c.style.transform = `translate(${dx}px, ${dy}px)`;
      requestAnimationFrame(() => {
        c.style.transition = '';
        c.style.transform = '';
      });
    }
  }

  function commit(next: string[], message = '') {
    if (next !== order) place(next, true);
    client.arrange(order);
    if (message) say(message);
  }

  function stuck(card: HTMLElement) {
    card.classList.remove('is-stuck');
    void card.offsetWidth;
    card.classList.add('is-stuck');
  }

  function bindTrack() {
    const track = el('.ln-track')!;
    track.addEventListener('pointerdown', (e) => {
      const card = (e.target as Element).closest<HTMLElement>('.ln-card');
      if (!card || e.button > 0 || !canEdit()) return;
      if (e.pointerType !== 'touch') e.preventDefault();
      card.focus({ preventScroll: true });
      if (card.dataset.fixed !== undefined) return stuck(card);
      // On touch screens a drag starts from the grip, so the list can still scroll.
      if (e.pointerType === 'touch' && phone.matches && !(e.target as Element).closest('.ln-grip')) {
        drag = { key: card.dataset.key!, id: e.pointerId, x0: e.clientX, y0: e.clientY, gx: 0, gy: 0, on: false, tapOnly: true };
        return;
      }
      card.setPointerCapture(e.pointerId);
      const r = card.getBoundingClientRect();
      drag = { key: card.dataset.key!, id: e.pointerId, x0: e.clientX, y0: e.clientY,
        gx: e.clientX - (r.left + r.width / 2), gy: e.clientY - (r.top + r.height / 2), on: false };
    });
    track.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      // A finger that moves off a card is scrolling, not tapping.
      if (drag.tapOnly) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 10) drag = null;
        return;
      }
      const card = track.querySelector<HTMLElement>(`[data-key="${CSS.escape(drag.key)}"]`)!;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return;
        drag.on = true;
        selected = '';
        card.classList.add('is-dragging');
        labelCards();
      }
      // The slot under the pointer, skipping protected cards.
      const slots = [...track.querySelectorAll<HTMLElement>('.ln-slot')];
      let best = 0, dist = Infinity;
      slots.forEach((s, i) => {
        const r = s.getBoundingClientRect();
        const d = Math.hypot(e.clientX - drag!.gx - (r.left + r.width / 2), e.clientY - drag!.gy - (r.top + r.height / 2));
        if (d < dist) { dist = d; best = i; }
      });
      const from = order.indexOf(drag.key);
      if (best !== from && !fixed.has(order[best])) place(R.move(order, from, best, fixed), true, drag.key);
      // Keep the card under the pointer.
      const home = slots[order.indexOf(drag.key)].querySelector<HTMLElement>('.ln-card')!;
      home.style.transition = 'none';
      home.style.transform = '';
      const r = home.getBoundingClientRect();
      home.style.transform = `translate(${e.clientX - drag.gx - (r.left + r.width / 2)}px, ${e.clientY - drag.gy - (r.top + r.height / 2)}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const card = track.querySelector<HTMLElement>(`[data-key="${CSS.escape(drag.key)}"]`)!;
      const wasDrag = drag.on;
      drag = null;
      if (wasDrag) {
        card.classList.remove('is-dragging');
        card.style.transition = '';
        card.style.transform = '';
        commit(order, `${nameOf(card.dataset.key!)} moved to ${order.indexOf(card.dataset.key!) + 1} of ${order.length}.`);
      } else if (e.type === 'pointerup') tap(card);
    };
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', end);
    track.addEventListener('keydown', (e) => keys(e));
  }

  /** Tap a card, then tap where it should go. */
  function tap(card: HTMLElement) {
    const key = card.dataset.key!;
    if (!selected) selected = key;
    else if (selected === key) selected = '';
    else {
      const to = order.indexOf(key);
      commit(R.move(order, order.indexOf(selected), to, fixed), `${nameOf(selected)} moved to ${to + 1} of ${order.length}.`);
      selected = '';
    }
    labelCards();
  }

  /** Space picks a card up and drops it; the arrow keys move it (or move focus). */
  function keys(e: KeyboardEvent) {
    const card = (e.target as Element).closest<HTMLElement>('.ln-card');
    if (!card) return;
    const key = card.dataset.key!;
    const i = order.indexOf(key);
    const n = order.length;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!canEdit()) return;
      if (card.dataset.fixed !== undefined) return stuck(card);
      if (held === key) {
        held = '';
        say(`Dropped ${nameOf(key)} in ${i + 1} of ${n}.`);
      } else {
        held = key;
        selected = '';
        heldStart = [...order];
        say(`Picked up ${nameOf(key)}, ${i + 1} of ${n}. Use the arrow keys to move it, then Space to drop it.`);
      }
      return labelCards();
    }
    if (e.key === 'Escape' && held) {
      held = '';
      commit(heldStart, 'Move cancelled.');
      return labelCards();
    }
    const dir = ({ ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 } as Record<string, number>)[e.key];
    if (!dir) return;
    e.preventDefault();
    if (held === key && canEdit()) {
      let j = i + dir;
      while (j >= 0 && j < n && fixed.has(order[j])) j += dir;
      if (j < 0 || j >= n) return;
      commit(R.move(order, i, j, fixed), `${nameOf(key)}, ${j + 1} of ${n}.`);
      card.focus({ preventScroll: true });
    } else {
      root.querySelectorAll<HTMLElement>('.ln-slot')[i + dir]?.querySelector<HTMLElement>('.ln-card')?.focus();
    }
  }

  function fitRank() {
    const board = el('.ln-board');
    if (!board) return;
    if (phone.matches) kit.fitValue(board, '--row', 44, 76);
    else kit.fitValue(board, '--cw', 64, 168);
  }

  // ---------- reveal ----------

  function revealView() {
    const s = v!.room;
    const key = `${s.round}:${s.phase}`;
    const n = s.cards.length;
    if (stageKey !== key) {
      if (!stageKey.startsWith(s.round + ':')) {
        skipped = false;
        done = false;
      }
      flipped = 0;
      stageKey = key;
      const judge = judgeSeat();
      const rows = [judge, ...s.players.filter((p) => p.playing && p.id !== s.judge)].filter(Boolean) as Seat[];
      el('#ln-content')!.innerHTML = `<section class="ln-stage ln-reveal" aria-labelledby="ln-word" style="--flip-ms: ${R.FLIP_ANIM_MS}ms">
        <button class="btn btn-sm btn-ghost ln-skip" data-do="skip" ${s.phase === 'collect' ? 'hidden' : ''}>Skip</button>
        ${promptHeader()}
        ${ends(`<div class="ln-rows">${rows.map((p) => row(p, n)).join('')}</div>`)}
        <div class="ln-after" id="ln-after"></div>
      </section>`;
      fitReveal();
    }
    after();
  }

  function row(p: Seat, n: number) {
    const judge = p.id === v!.room.judge;
    const missing = v!.room.phase === 'reveal' && !p.order.length;
    const cells = Array.from({ length: n }, (_, i) => {
      const k = p.order[i];
      return `<li class="ln-cell${missing ? ' is-empty' : ''}"><div class="ln-flip">
        <div class="ln-face ln-back"></div>
        <div class="ln-face ln-front">${k ? `${portrait(k)}<span class="ln-name">${esc(nameOf(k))}</span>` : ''}</div>
      </div></li>`;
    }).join('');
    return `<div class="ln-row${judge ? ' is-judge' : ''}" data-id="${esc(p.id)}">
      <div class="ln-who"><strong>${named(p)}</strong>${judge ? '<span>Judge</span>' : missing ? '<span>No lineup</span>' : `<span><b class="ln-score">0</b>/${n}</span>`}</div>
      <ol class="ln-cells" aria-label="${esc(p.name)}’s lineup">${cells}</ol>
    </div>`;
  }

  function flip(j: number, animate: boolean) {
    const s = v!.room;
    const key = s.players.find((p) => p.id === s.judge)!.order;
    for (const rowEl of root.querySelectorAll<HTMLElement>('.ln-row')) {
      const cell = rowEl.querySelectorAll<HTMLElement>('.ln-cell')[j];
      if (!cell || cell.classList.contains('is-empty')) continue;
      cell.classList.toggle('is-instant', !animate);
      cell.classList.add('is-flipped');
      if (rowEl.classList.contains('is-judge')) continue;
      const seat = s.players.find((p) => p.id === rowEl.dataset.id)!;
      const hit = seat.order[j] === key[j];
      cell.classList.add(hit ? 'is-hit' : 'is-miss');
      if (hit) {
        // Count the point as the card lands, not as it starts to turn.
        const score = rowEl.querySelector<HTMLElement>('.ln-score')!;
        const add = () => {
          score.textContent = String(Number(score.textContent) + 1);
          if (!animate) return;
          score.classList.remove('is-pop');
          void score.offsetWidth;
          score.classList.add('is-pop');
        };
        if (animate) setTimeout(add, R.FLIP_ANIM_MS * LAND_AT);
        else add();
      }
    }
  }

  function tick() {
    const s = v?.room;
    // Between screens (a fade or slide) the next screen isn't built yet.
    if (!s || fading) return;
    const now = client.now();
    if (layout === 'rank') {
      const mine = me();
      const myEnd = R.deadline(s);
      const total = myEnd - R.startFor(s, v!.me);
      const timer = el('#countdown');
      if (timer && inHeadstart()) {
        // A guesser counts down the Judge's head start: the same timer, but not a deadline.
        kit.showCountdown(timer, R.guesserStart(s) - now, R.JUDGE_HEADSTART_MS, false);
        timer.setAttribute('aria-label', 'Time until your turn');
      } else if (timer) {
        kit.showCountdown(timer, Math.min(total, myEnd - now), total);
        timer.setAttribute('aria-label', 'Time left');
      }
      headstart();
      // Guessers go from Waiting to Ordering when the head start ends, on every screen.
      const headstartRunning = now < R.guesserStart(s);
      if (headstartRunning !== barWaiting) {
        barWaiting = headstartRunning;
        bar();
      }
      // Spoken at 1 minute, 30 and 10 seconds; not every second.
      const left = Math.ceil((myEnd - now) / 1000);
      for (const mark of [60, 30, 10]) {
        if (left <= mark && said > mark && mine.playing && !mine.ready) {
          said = mark;
          say(mark === 60 ? '1 minute left.' : `${mark} seconds left.`);
        }
      }
      if (left <= 0 && said > 0 && mine.playing) {
        said = 0;
        if (drag) drag = null;
        held = selected = '';
        labelCards();
        say('Time’s up. Your lineup was sent.');
      }
      status();
      return;
    }
    if (s.phase !== 'reveal' || done) return;
    const n = s.cards.length;
    const gap = R.flipGap(n);
    const due = skipped ? n : Math.min(n, Math.max(0, Math.floor((now - s.revealAt) / gap) + 1));
    // A screen that fell behind (or reconnected) lands the missed cards at once.
    for (let j = flipped; j < due; j++) flip(j, !skipped && now - (s.revealAt + j * gap) < R.FLIP_ANIM_MS);
    flipped = due;
    if (skipped || now >= R.revealEnd(s.revealAt, n)) {
      done = true;
      after();
      bar();
    }
  }

  function headline() {
    const s = v!.room;
    const n = s.cards.length;
    const who = (id: string) => (id === v!.me ? 'You' : esc(s.players.find((p) => p.id === id)?.name ?? ''));
    const w = s.winners;
    if (!w.length) return 'Nobody matched a single card';
    const score = s.players.find((p) => p.id === w[0])!.score;
    if (w.length === 1) return `${who(w[0])} ${w[0] === v!.me ? 'win' : 'wins'} with ${score}/${n}`;
    const names = w.map(who);
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)} tie with ${score}/${n}`;
  }

  function after() {
    const box = el('#ln-after');
    if (!box) return;
    const s = v!.room;
    const skip = el('.ln-skip');
    if (skip) skip.hidden = s.phase !== 'reveal' || done;
    if (s.phase === 'collect') {
      box.innerHTML = '<p class="hint" role="status">Collecting everyone’s lineups…</p>';
      return;
    }
    if (!done) {
      box.innerHTML = '';
      return;
    }
    const focused = document.activeElement as HTMLElement | null;
    const keep = focused?.id === 'next' ? '#next' : focused?.dataset.do ? `[data-do="${focused.dataset.do}"]` : '';
    const ready = s.players.length >= 2 && !s.players.some((p) => p.away);
    const judges = s.players.map((p) => ({ value: p.id, label: p.name, selected: p.id === s.next }));
    const controls = isHost()
      ? `<div class="ln-next">${kit.selectField('next', 'Next Judge', judges, true, true)}
          <div class="ln-actions">${kit.startButton(act('start'), ready, 'Play again')}
          <button class="btn" data-do="settings">Change settings</button>
          ${kit.leaveButton(act('end'), 'End game')}</div></div>`
      : kit.waitingFor(s.players[0].name);
    const markup = `<div class="ln-result" role="status"><h2>${headline()}</h2></div>${controls}`;
    if (box.dataset.markup === markup) return;
    box.dataset.markup = markup;
    box.innerHTML = markup;
    if (keep) el(keep)?.focus({ preventScroll: true });
    fitReveal();
  }

  function fitReveal() {
    const board = el('.ln-board');
    if (board) kit.fitValue(board, '--cw', phone.matches ? 20 : 28, phone.matches ? 64 : 132);
  }

  // ---------- input ----------

  function dialog(content: string) {
    const d = el<HTMLDialogElement>('dialog')!;
    d.innerHTML = content + '<button class="btn btn-wide" data-do="close">Close</button>';
    d.setAttribute('aria-label', d.querySelector('h2')?.textContent ?? '');
    if (!d.open) d.showModal();
  }

  root.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
    if (!button || button.disabled || button.ariaDisabled === 'true' || !v) return;
    const { do: action, value = '' } = button.dataset;
    switch (action) {
      case 'copy': return void kit.copyInvite(button, `${location.origin}${location.pathname}?game=lineup&join=${v.room.code}`);
      case 'rules': return dialog(`<h2>How to play</h2>
        <p>Each round has a Judge. Everyone gets the same cards and the same word, like “Aura”, and puts the cards in order from one end to the other.</p>
        <p>The Judge orders them however they like, and starts ${spellDuration(R.JUDGE_HEADSTART_MS)} before everyone else. Then the others get ${spellDuration(R.RANK_MS)} to match the Judge’s order, and everyone’s time ends together. Hit Ready if you finish early.</p>
        <p>Drag a card to move it, or tap a card and then tap where it should go.</p>
        <p>When time’s up, every lineup is turned over one card at a time. You score a point for each card in the same spot as the Judge’s. The highest score wins the round.</p>`);
      case 'close': return el<HTMLDialogElement>('dialog')!.close();
      case 'leave':
        if (layout !== 'lobby' && !confirm('Leave this room?')) return;
        return client.leave();
      case 'category': return client.series(value);
      case 'start': return client.begin();
      case 'ready': return client.ready(!me().ready);
      case 'skip':
        skipped = true;
        return tick();
      case 'settings': return client.lobby(false);
      case 'end':
        if (confirm('End the game? Everyone goes back to the lobby and the wins reset.')) client.lobby(true);
        return;
    }
  });
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'cards') kit.showSlider(t);
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'cards') client.count(Number(t.value));
    if (t.id === 'next') client.judge(t.value);
  });
  let resizeFrame = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (layout === 'lobby') kit.fitLobby(el('.lobby'));
      if (layout === 'rank') fitRank();
      if (layout === 'reveal') fitReveal();
    });
  });
  root.addEventListener('error', (e) => {
    if (e.target instanceof HTMLImageElement) e.target.remove();
  }, true);

  if (!location.search.includes('join=') && client.resume()) {
    root.innerHTML = '<main class="home lineup"><p class="hint">Reconnecting…</p></main>';
  } else home();
}
