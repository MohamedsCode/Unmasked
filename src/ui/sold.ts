/**
 * Sold screens: lobby, intro, each auction (the card flip, secret bidding,
 * the bid reveal, sudden death) and the team comparison at the end.
 * Built from the shared kit and motion module (see docs/UI.md); sold.css
 * holds only the parts no other game has.
 *
 * Every timed step runs on the host's clock from the phase's start (`at`),
 * so all screens move together and a late screen joins partway through.
 * One auction is one scene: the card stays put while the dock under it
 * moves from the bid controls to the reveal.
 */
import './sold.css';
import { getCategories, lookupCharacter } from '../categories';
import { large } from '../matchup/images';
import { Client, type View } from '../sold/client';
import { CUSTOM_MAX, cleanCustom, PROMPT_GROUPS, PROMPTS } from '../sold/prompts';
import * as R from '../sold/rules';
import { COUNT, INTRO, LOT, REVEAL, UNSOLD } from '../sold/timing';
import { setBackdrop } from './backdrop';
import { portraitInner } from './grid';
import { renderHome } from './home';
import { icons } from './icons';
import * as kit from './kit';
import * as motion from './motion';
import { esc, initials, spellDuration } from './util';

const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;
const character = (key: string) => lookupCharacter(key);
const phone = matchMedia('(max-width: 899px)');

/** A Bingus Coin: a gold coin with a cat face. */
const COIN = `<svg class="sd-coin" viewBox="0 0 32 32" aria-hidden="true">
  <circle class="sd-coin-rim" cx="16" cy="16" r="15"/><circle class="sd-coin-inner" cx="16" cy="16" r="11.6"/>
  <path class="sd-coin-cat" d="M9.6 21.6c-1.2-2-1.3-4.4-.3-6.4l.5-6.2 4 3.6a8.6 8.6 0 0 1 4.4 0l4-3.6.5 6.2c1 2 .9 4.4-.3 6.4-1.5 2.1-3.9 3-6.4 3s-4.9-.9-6.4-3z"/>
  <circle class="sd-coin-eye" cx="13.4" cy="17.4" r="1.1"/><circle class="sd-coin-eye" cx="18.6" cy="17.4" r="1.1"/>
</svg>`;

/** The gavel, for the start and the end of the auction. */
const GAVEL = `<svg class="sd-gavel" viewBox="0 0 64 64" aria-hidden="true">
  <g transform="rotate(-38 32 32)"><rect x="14" y="10" width="36" height="16" rx="4"/><rect x="10" y="12" width="5" height="12" rx="2"/>
  <rect x="49" y="12" width="5" height="12" rx="2"/><rect x="28.5" y="25" width="7" height="30" rx="3.5"/></g>
  <rect x="6" y="54" width="34" height="6" rx="3"/>
</svg>`;

/** Coins, as shown everywhere: the coin, then the amount. */
const fmt = (n: number) => n.toLocaleString('en-US');
const coins = (n: number, id = '') => `<span class="sd-coins">${COIN}<b${id ? ` id="${id}"` : ''}>${fmt(n)}</b></span>`;
/** How a balance looks: low turns amber, empty turns muted. */
const balanceClass = (n: number) => (n === 0 ? 'is-empty' : n < 150 ? 'is-low' : '');

const QUICK_STEPS = [-100, -50, -10, 10, 50, 100];
const TIE_STEPS = [1, 10, 50];
/** The bid timer turns red over its last few seconds. */
const TIMER_RED_MS = 5_000;

type Snapshot = View['room'];
type Seat = Snapshot['players'][number];

export function sold(root: HTMLElement): void {
  let v: View | undefined;
  /** 'lobby' or 'game'. */
  let layout = '';
  /** Which scene is on screen. */
  let scene = '';
  /** What the dock under the card shows (bid controls, locked, the reveal…). */
  let dock = '';
  let fading = false;
  let clock = 0;
  /** Timers belonging to the current scene; cleared when it changes. */
  let timers: number[] = [];
  /** The bid being set up, before it's locked in. */
  let amount = 0;
  let hidden = false;
  let said = '';

  const el = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const say = (text: string) => { const s = el('#sd-say'); if (s && said !== text) { said = text; s.textContent = text; } };
  const client = new Client(update, (message) => { const e = el('.sd-error'); if (e) e.textContent = message; }, home);
  const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, Math.max(0, ms))); };
  /** performance.now() time of the current phase's start. */
  const origin = () => performance.now() + (v!.room.at - client.now());
  /** The current phase's timeline (motion.timeline), with steps cleared when the scene changes. */
  const line = () => {
    const t = motion.timeline(origin());
    return { at: t.at, after: (ms: number, fn: () => void) => later(t.at(ms), fn) };
  };
  type Line = ReturnType<typeof line>;

  // ---------- home ----------

  function home(message = '') {
    layout = scene = dock = '';
    clearInterval(clock);
    setBackdrop();
    const invite = new URLSearchParams(location.search).get('join');
    history.replaceState(null, '', '?game=sold' + (invite ? '&join=' + encodeURIComponent(invite) : ''));
    const enter = (name: string, code?: string) => {
      root.querySelectorAll<HTMLButtonElement>('form button').forEach((b) => (b.disabled = true));
      const btn = el(code ? 'button[type=submit]' : '[data-act=create]');
      if (btn) btn.textContent = code ? 'Joining…' : 'Creating…';
      client.enter(name, code);
    };
    renderHome(root, {
      create: (name) => enter(name),
      join: (name, code) => {
        history.replaceState(null, '', '?game=sold&join=' + code);
        enter(name, code);
      },
    }, message, 'sold');
  }

  // ---------- helpers ----------

  const s = () => v!.room;
  const me = () => s().players.find((p) => p.id === v!.me)!;
  const isHost = () => s().players[0].id === v!.me;
  const seatOf = (id: string) => s().players.find((p) => p.id === id);
  const nameOf = (id: string) => (id === v!.me ? 'You' : esc(seatOf(id)?.name ?? ''));
  const avatar = (name: string) => `<span class="sd-avatar" aria-hidden="true">${esc(initials(name))}</span>`;
  const players = () => s().players.filter((p) => p.playing);
  /** Can bid at all this game: still here, with coins. */
  const canBid = (p: Seat) => p.playing && !p.gone && p.balance > 0;
  /** Who's bidding right now (everyone with coins, or the tied players). */
  const biddingNow = () => {
    const r = s();
    if (r.phase === 'tie') return r.players.filter((p) => canBid(p) && r.result?.tied.includes(p.id));
    return r.phase === 'bid' ? r.players.filter(canBid) : [];
  };
  const isFinal = () => s().lot === s().total - 1;
  const opens = () => (s().phase === 'bid' ? s().at + R.FLIP_MS + (isFinal() ? R.FINAL_MS : 0) : s().at);
  const closes = () => (s().phase === 'tie' ? s().at + R.TIE_MS : opens() + s().settings.bidMs);
  /** The lowest bid allowed now: in sudden death, your first bid. */
  const floor = () => (s().phase === 'tie' ? s().result?.bids[v!.me] ?? 0 : 0);
  const bigPortrait = (key: string) => {
    const c = character(key)!;
    const html = portraitInner(c);
    return c.image ? html.replace(/src="[^"]*"/, `src="${esc(large(c.image))}" data-fallback="${esc(c.image)}"`).replace('loading="lazy"', 'loading="eager"') : html;
  };
  const thumb = (key: string, price: number | null, attrs = '') => {
    const c = character(key);
    if (!c) return '';
    return `<button class="sd-thumb" ${act('char', key)} ${attrs} aria-label="${esc(c.name)}${price !== null ? `, ${price} coins` : ''}">
      ${portraitInner(c)}${price !== null ? `<span class="sd-price">${fmt(price)}</span>` : ''}</button>`;
  };

  // ---------- the frame ----------

  function update(next: View) {
    const prev = v;
    v = next;
    const want = next.room.phase === 'lobby' ? 'lobby' : 'game';
    if (want !== layout) {
      const from = layout;
      layout = want;
      // Into a game: the lobby (or last results) fades out before the intro.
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
    scene = dock = '';
    clearInterval(clock);
    timers.forEach(clearTimeout);
    timers = [];
    root.innerHTML = `<main class="sold room">
      ${layout === 'lobby' ? '' : kit.gameBar('sold',
        (phone.matches ? '' : `<span class="bar-code" title="Lobby code">${esc(s().code)}</span>`) + kit.countdown(),
        // Wide screens show the auction count and History here; phones show them above the prompt.
        `<b class="bar-round" id="sd-bar-round"></b>${phone.matches ? '' : '<button class="btn btn-sm btn-ghost" data-do="history">History</button>'}${kit.barLeave(act)}`)}
      <div class="sd-error" role="alert"></div>
      <div id="sd-content"></div>
      <dialog class="dialog"></dialog>
      <p class="sr-only" role="status" id="sd-say"></p>
    </main>`;
    window.scrollTo(0, 0);
    if (layout === 'game') clock = window.setInterval(tick, 100);
  }

  function render(prev?: View) {
    history.replaceState(null, '', '?game=sold');
    setBackdrop(s().series);
    if (layout === 'lobby') return lobbyView();
    const key = sceneKey();
    if (key !== scene) return switchScene(key, !!prev && prev.room.round === s().round);
    refresh();
  }

  /** A new scene for the intro, each auction and the results. */
  const sceneKey = () => {
    const r = s();
    const part = r.phase === 'bid' || r.phase === 'tie' || r.phase === 'reveal' ? `lot:${r.lot}` : r.phase;
    return `${r.round}:${part}`;
  };

  function switchScene(key: string, animate: boolean) {
    const content = el('#sd-content');
    if (!content) return;
    timers.forEach(clearTimeout);
    timers = [];
    const old = content.firstElementChild;
    const build = () => {
      scene = key;
      dock = '';
      amount = 0;
      hidden = false;
      content.innerHTML = view();
      mount();
      refresh();
    };
    if (old && animate) {
      fading = true;
      void motion.exit(old, { toward: 'up', duration: motion.DURATION.quick }).then(() => {
        fading = false;
        build();
      });
    } else build();
  }

  function tick() {
    if (!v || fading || layout !== 'game') return;
    timer();
    const r = s();
    // Bid controls come on once the card has flipped.
    if (r.phase === 'bid' || r.phase === 'tie') {
      const open = r.phase === 'tie' || client.now() >= opens() - (R.FLIP_MS - LOT.controls);
      const set = el<HTMLFieldSetElement>('.sd-bid');
      if (set && set.disabled === open) set.disabled = !open;
    }
  }

  /** The bar's timer: only while bids are open. */
  function timer() {
    const r = s();
    const t = el('#countdown');
    if (!t) return;
    const now = client.now();
    const live = (r.phase === 'bid' && now >= opens()) || r.phase === 'tie';
    t.hidden = !live;
    const total = r.phase === 'tie' ? R.TIE_MS : r.settings.bidMs;
    if (live) kit.showCountdown(t, closes() - now, total, true, TIMER_RED_MS);
  }

  // ---------- lobby ----------

  function lobbyView() {
    const r = s();
    const host = isHost();
    const focused = document.activeElement as HTMLInputElement | null;
    const restore = focused?.id ? '#' + focused.id : focused?.dataset.value ? `[data-value="${CSS.escape(focused.dataset.value)}"]` : '';
    const caret = focused?.id === 'sd-custom' ? [focused.selectionStart, focused.selectionEnd] : null;
    const st = r.settings;
    const promptValue = st.mode === 'pick' ? st.prompt : st.mode;
    const grid = kit.settingsGrid([
      kit.selectField('sd-prompt', 'Bid based on', [
        { value: 'random', label: 'Random', selected: promptValue === 'random' },
        ...PROMPT_GROUPS.flatMap((g) => g.prompts.map((p) => ({ value: p, label: p, selected: promptValue === p, group: g.name }))),
        { value: 'custom', label: 'Your own…', selected: promptValue === 'custom', group: 'Custom' },
      ], host, true),
      kit.selectField('sd-timer', 'Bidding time', R.BID_TIMES.map((ms) =>
        ({ value: String(ms), label: spellDuration(ms), selected: ms === st.bidMs })), host, true),
    ]);
    const custom = st.mode !== 'custom' ? '' : host
      ? kit.textField('sd-custom', 'Your prompt', st.custom, `maxlength="${CUSTOM_MAX * 2}" placeholder="e.g. Survive 24 hours with no money" autocomplete="off"`)
      : `<p class="hint">Bid based on: <strong>${esc(st.custom || '…')}</strong></p>`;
    const count = r.players.length;
    const ready = count >= R.MIN_PLAYERS && !r.players.some((p) => p.away) && (st.mode !== 'custom' || !!st.custom.trim());
    const note = count < R.MIN_PLAYERS ? `Sold needs at least ${R.MIN_PLAYERS} players.`
      : `<span id="sd-lots">${count} players · ${R.lotsFor(count)} characters · ${fmt(R.START_BALANCE)} coins each</span>`;
    const block = grid + custom;
    const setup = host
      ? kit.categoryPicker(r.series, act, (c) => r.series.length === 1 && r.series.includes(c.id)) +
        kit.startControls(block, note, kit.startButton(act('start'), ready))
      : `<div class="lobby-summary">${kit.categorySummary(getCategories(r.series))}
          <div class="lobby-block">${block}<p class="hint">${note}</p></div>
        </div>${kit.waitingFor(r.players[0].name)}`;
    const seats = r.players.map((p, i): kit.Seat => ({
      name: p.name, online: !p.away, role: (i === 0 ? 'Host' : 'Player') + (p.id === v!.me ? ' (you)' : ''),
      status: p.away ? 'Reconnecting…' : 'Connected',
    }));
    const extra = `<div class="lobby-extra"><span></span><button class="link" data-do="rules">How to play</button></div>` +
      (r.notice ? `<p class="warn" role="status">${esc(r.notice)}</p>` : '');
    el('#sd-content')!.innerHTML = kit.lobbyLayout({
      game: 'sold', act, selected: r.series.length, setup,
      info: kit.invite(r.code, act) + kit.seats(seats, R.MAX_PLAYERS, 'Waiting for players…', extra),
    });
    if (restore) {
      const back = el<HTMLInputElement>(restore);
      back?.focus({ preventScroll: true });
      if (back && caret) back.setSelectionRange(caret[0], caret[1]);
    }
    kit.fitLobby(el('.lobby'));
  }

  // ---------- scenes ----------

  function view(): string {
    const r = s();
    switch (r.phase) {
      case 'intro': return `<section class="sd-scene sd-intro">
        <div class="sd-intro-mark">${GAVEL}</div>
        <p class="sd-kicker">Bid based on</p><div class="sd-roll" aria-hidden="true"></div>
        <div class="sd-budget" hidden><p class="sd-kicker">Your budget</p>
          <p class="sd-budget-n">${COIN}<b id="sd-start">0</b></p>
          <p class="sd-budget-name">Bingus Coins</p><p class="hint">${r.total} characters up for auction</p></div></section>`;
      case 'bid':
      case 'tie':
      case 'reveal': return auctionView();
      case 'results': return resultsView();
      default: return '';
    }
  }

  function mount() {
    const r = s();
    const t = line();
    if (r.phase === 'intro') mountIntro(t);
    if (r.phase === 'bid' || r.phase === 'tie' || r.phase === 'reveal') mountAuction(t);
    if (r.phase === 'results') mountResults();
  }

  /** Update the live parts of the current scene. */
  function refresh() {
    const r = s();
    timer();
    const label = r.phase === 'results' ? 'Auction closed' : r.phase === 'intro' ? '' : `Auction ${Math.min(r.lot + 1, r.total)} of ${r.total}`;
    const round = el('#sd-round');
    if (round) round.textContent = label;
    const top = el('#sd-bar-round');
    if (top) top.textContent = phone.matches ? '' : label;
    const notice = el('#sd-notice');
    if (notice) {
      notice.textContent = r.notice;
      notice.hidden = !r.notice;
    }
    if (r.phase === 'bid' || r.phase === 'tie' || r.phase === 'reveal') {
      playersList();
      myTeam();
      dockParts();
    }
  }

  // ---------- intro ----------

  function mountIntro(t: Line) {
    const r = s();
    const late = t.at(INTRO.out) < 0;
    const sec = el('.sd-intro')!;
    const box = el('.sd-roll')!;
    const budget = el('.sd-budget')!;
    if (late) {
      sec.style.opacity = '0';
      return;
    }
    const mark = el('.sd-intro-mark')!;
    motion.enter(mark, { toward: 'down', scale: 0.8, duration: motion.DURATION.quick });
    void motion.exit(mark, { toward: 'up', duration: motion.DURATION.quick, delay: Math.max(0, t.at(INTRO.lead + 300)) });
    motion.enter(el('.sd-intro .sd-kicker')!, { delay: Math.max(0, t.at(INTRO.lead)) });
    const words = r.settings.mode === 'random' ? PROMPTS : [r.prompt];
    t.after(INTRO.lead, () => motion.roll(box, r.prompt, words, r.settings.mode === 'random', INTRO.roll, () => say(`Bid based on: ${r.prompt}.`)));
    t.after(INTRO.budget, () => {
      budget.hidden = false;
      motion.enter(budget, { toward: 'up' });
      const coin = budget.querySelector('.sd-coin');
      if (coin && !motion.calm()) coin.animate([{ transform: 'rotateY(180deg) scale(0.6)' }, { transform: 'none' }], { duration: INTRO.count, easing: motion.EASE.spring });
      motion.count(el('#sd-start')!, 0, R.START_BALANCE, { duration: INTRO.count, format: fmt });
      say(`Your budget: ${fmt(R.START_BALANCE)} Bingus Coins.`);
    });
  }

  // ---------- an auction ----------

  function auctionView(): string {
    const r = s();
    const c = character(r.key);
    return `<section class="sd-auction ${isFinal() ? 'is-final' : ''}">
      <aside class="panel sd-side sd-players" aria-label="Players"><p class="label">Players</p><ul id="sd-players"></ul></aside>
      <div class="sd-center">
        <div class="sd-meta"><span id="sd-round"></span><button class="link" data-do="history">History</button></div>
        <p class="warn" id="sd-notice" role="status" hidden></p>
        <div class="sd-head"><p class="sd-kicker">Bid based on</p><h1 class="sd-prompt">${esc(r.prompt)}</h1></div>
        ${isFinal() ? `<p class="sd-final" hidden><strong>Final auction</strong> Spend what you have.</p>` : ''}
        <div class="sd-stage">
          <div class="sd-card" id="sd-card">
            <div class="sd-face sd-back">${COIN}</div>
            <div class="sd-face sd-front">${c ? bigPortrait(r.key) : ''}
              <div class="sd-card-name"><strong>${esc(c?.name ?? '')}</strong><small>${esc(c?.category.name ?? '')}</small></div></div>
            <p class="sd-stamp" hidden>Unsold</p>
          </div>
        </div>
        <div class="sd-dock" id="sd-dock" aria-live="polite"></div>
      </div>
      <aside class="panel sd-side sd-mine" aria-label="Your team"><p class="label">Your team</p><div class="sd-team-grid" id="sd-team"></div>
        <p class="label">Your balance</p><p class="sd-balance" id="sd-balance"></p></aside>
    </section>`;
  }

  function mountAuction(t: Line) {
    const r = s();
    const card = el('#sd-card')!;
    const name = el('.sd-card-name')!;
    // Only a fresh auction flips in; a tie or reveal shown late starts face up.
    if (r.phase !== 'bid') return card.classList.add('is-flipped', 'is-static');
    const lead = isFinal() ? LOT.final : 0;
    if (t.at(lead + LOT.flip) < 0) return card.classList.add('is-flipped', 'is-static');
    const banner = el('.sd-final');
    if (banner && t.at(lead) > 0) {
      banner.hidden = false;
      motion.enter(banner, { scale: 0.95 });
      say('Final auction. Spend what you have.');
      t.after(lead - 200, () => { void motion.exit(banner, { toward: 'up', duration: 200 }).then(() => (banner.hidden = true)); });
    }
    card.style.opacity = '0';
    name.style.opacity = '0';
    t.after(lead + LOT.back, () => { card.style.opacity = ''; motion.enter(card, { toward: 'up', scale: 0.92, duration: 260 }); });
    t.after(lead + LOT.flip, () => card.classList.add('is-flipped'));
    t.after(lead + LOT.text, () => {
      name.style.opacity = '';
      motion.enter(name, { toward: 'up', duration: motion.DURATION.quick });
      const c = character(r.key);
      if (c) say(`${isFinal() ? 'Final auction: ' : ''}${c.name}, ${c.category.name}. Place your bid.`);
    });
  }

  /** On phones (and short screens), the card shrinks until the auction fits without scrolling. */
  function fit() {
    const sec = el('.sd-auction');
    if (sec) kit.fitValue(sec, '--card', 120, phone.matches ? 240 : 300);
  }

  function playersList() {
    const r = s();
    const live = r.phase === 'bid' || r.phase === 'tie';
    const now = biddingNow().map((p) => p.id);
    setHtml('#sd-players', r.players.filter((p) => p.playing).map((p) => {
      const state = p.gone ? 'Left' : p.away ? 'Offline' : live && now.includes(p.id) ? (p.locked ? 'Locked in' : 'Deciding') : '';
      const mark = state === 'Locked in' ? icons.check : state === 'Deciding' ? '<span class="sd-dot"></span>' : '';
      return `<li class="sd-player ${p.id === v!.me ? 'is-me' : ''} ${p.gone ? 'is-gone' : ''}" data-id="${esc(p.id)}">
        <button class="sd-player-btn" ${act('team', p.id)} aria-label="${esc(p.name)}: ${p.balance} coins, ${p.team.length} characters${state ? `, ${state}` : ''}">
          ${avatar(p.name)}<span class="sd-who"><strong>${p.id === v!.me ? 'You' : esc(p.name)}</strong>
          <span class="sd-bal ${balanceClass(p.balance)}">${coins(p.balance)}</span></span>
          <span class="sd-state ${state === 'Locked in' ? 'is-locked' : ''}" title="${state}">${mark || (state && state !== 'Deciding' ? state : '')}</span>
        </button>
        <span class="sd-thumbs" aria-hidden="true">${p.team.slice(-5).map((x) => `<span class="sd-mini">${portraitInner(character(x.key)!)}</span>`).join('')}${p.team.length > 5 ? `<span class="sd-more">+${p.team.length - 5}</span>` : ''}</span>
      </li>`;
    }).join(''));
  }

  function myTeam() {
    const mine = me();
    setHtml('#sd-team', mine.team.length ? mine.team.map((x) => thumb(x.key, x.price)).join('') : '<p class="hint">Nothing yet.</p>');
    setHtml('#sd-balance', `<span class="${balanceClass(mine.balance)}">${coins(mine.balance)}</span>`);
  }

  /** The dock under the card: what it shows depends on the phase and on you. */
  const dockKey = () => {
    const r = s();
    const mine = client.mineNow();
    const bidding = biddingNow().some((p) => p.id === v!.me);
    if (r.phase === 'bid') return mine || me().locked ? 'locked' : bidding ? 'bid' : 'watch';
    if (r.phase === 'tie') return mine || me().locked ? 'locked' : bidding ? 'tie' : 'watch';
    if (r.phase === 'reveal') return `reveal${r.result?.stage ?? 1}`;
    return '';
  };

  function dockParts() {
    const key = dockKey();
    const node = el('#sd-dock');
    if (!node) return;
    if (key !== dock) {
      const first = !dock;
      const was = dock;
      dock = key;
      const fill = () => {
        // The dock faded out with its end state held; clear that before it shows again.
        for (const a of node.getAnimations()) a.cancel();
        node.innerHTML = dockView(key);
        if (key === 'bid' || key === 'tie') {
          amount = key === 'tie' ? floor() : 0;
          showAmount();
        }
        if (key.startsWith('reveal')) mountReveal();
        else if (!first) motion.enter(node, { toward: 'up', duration: motion.DURATION.quick });
        if (key === 'locked') motion.enter(node.querySelector('.sd-check')!, { toward: 'none', scale: 0.6, duration: motion.DURATION.quick });
        // The card is sized once per auction (with the dock it starts with), so it doesn't jump later.
        if (first || key === 'tie') fit();
      };
      // Bidding closes: the controls drop away before the bids come in.
      if (first) fill();
      else void motion.exit(node, { toward: was === 'bid' || was === 'tie' || was === 'locked' ? 'down' : 'up', duration: 180 }).then(fill);
    }
    waiting();
  }

  function dockView(key: string): string {
    const r = s();
    const mine = me();
    if (key === 'bid' || key === 'tie') {
      const tie = key === 'tie';
      const steps = tie ? TIE_STEPS : QUICK_STEPS;
      const others = (r.result?.tied ?? []).filter((id) => id !== v!.me).map(nameOf).join(' and ');
      return `<fieldset class="sd-bid" ${tie ? '' : 'disabled'}>
        <legend class="sr-only">Your bid</legend>
        ${tie ? `<p class="sd-sudden"><strong>Sudden death</strong> You and ${others} bid ${fmt(floor())}. Keep it or raise it.</p>` : ''}
        <label class="sd-amount">${COIN}<input id="sd-bid" type="text" inputmode="numeric" autocomplete="off" aria-label="Your bid, in coins" value="0"></label>
        <div class="sd-steps">${steps.map((n) => `<button class="btn" ${act('step', String(n))}>${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`).join('')}</div>
        ${kit.slider({ id: 'sd-range', label: 'Bid', value: amount, min: tie ? floor() : 0, max: mine.balance, editable: true })}
        ${tie ? '' : `<div class="sd-quick"><button class="btn btn-ghost" ${act('clear')}>Clear</button><button class="btn btn-ghost" ${act('half')}>Half</button><button class="btn btn-ghost" ${act('all')}>All in</button></div>`}
        <div class="sd-go">
          ${tie ? `<button class="btn" ${act('keep')}>Keep ${fmt(floor())}</button>` : `<button class="btn" ${act('pass')}>Pass</button>`}
          <button class="btn btn-primary" ${act('lock')}>Lock in <span id="sd-lock-n">0</span></button>
        </div>
      </fieldset>`;
    }
    if (key === 'locked') {
      const m = client.mineNow();
      const passed = m?.amount === 0;
      return `<div class="sd-locked">
        <span class="sd-check" aria-hidden="true">${icons.check}</span>
        <p class="sd-big">${passed ? 'You passed' : 'Bid locked in'}</p>
        ${m && !passed ? `<p class="sd-mine-n ${hidden ? 'is-hidden' : ''}">${coins(m.amount)}
          <button class="btn btn-sm btn-ghost sd-eye" ${act('hide')} aria-pressed="${hidden}" aria-label="${hidden ? 'Show' : 'Hide'} my bid">${hidden ? icons.eyeOff : icons.eye}</button></p>` : ''}
        <p class="hint" id="sd-waiting"></p></div>`;
    }
    if (key === 'watch') {
      const why = !mine.playing ? 'You’re watching this game.' : mine.balance === 0 ? 'Out of coins. Sit back and enjoy the auction.'
        : r.phase === 'tie' ? `Sudden death: ${(r.result?.tied ?? []).map(nameOf).join(' vs ')}.` : '';
      return `<div class="sd-locked"><p class="sd-big">${r.phase === 'tie' ? 'Bid tied' : 'Watching'}</p><p class="hint">${why}</p><p class="hint" id="sd-waiting"></p></div>`;
    }
    if (key.startsWith('reveal')) {
      const res = r.result!;
      const ids = Object.keys(res.bids);
      return `<div class="sd-reveal">
        <p class="sd-kicker">${res.stage === 2 ? 'Sudden death' : 'The bids are in'}</p>
        <ol class="sd-bids">${ids.map((id) => `<li class="sd-bidcard" data-id="${esc(id)}">
          <div class="sd-flip"><div class="sd-face sd-back">?</div>
          <div class="sd-face sd-front">${res.bids[id] ? coins(res.bids[id]) : '<b class="sd-pass">Pass</b>'}</div></div>
          <span class="sd-bidder">${nameOf(id)}</span></li>`).join('')}</ol>
        <div class="sd-verdict" role="status"><p class="sd-big" hidden></p><p class="sd-sub" hidden></p></div></div>`;
    }
    return '';
  }

  function waiting() {
    const w = el('#sd-waiting');
    if (!w) return;
    const all = biddingNow();
    w.textContent = all.length ? `Waiting for players · ${all.filter((p) => p.locked).length} of ${all.length}` : '';
  }

  /** The bid in the box, slider and button, kept between the floor and your balance. */
  function showAmount() {
    const max = me().balance;
    amount = Math.max(floor(), Math.min(max, Math.round(amount) || 0));
    const input = el<HTMLInputElement>('#sd-bid');
    if (input && document.activeElement !== input) input.value = fmt(amount);
    const range = el<HTMLInputElement>('#sd-range');
    if (range) {
      range.value = String(amount);
      kit.showSlider(range, amount);
    }
    const n = el('#sd-lock-n');
    if (n) n.textContent = fmt(amount);
  }

  function lockIn(value: number) {
    const set = el<HTMLFieldSetElement>('.sd-bid');
    if (!set || set.disabled) return;
    client.bid(value);
    say(value ? `Bid locked in: ${value} coins.` : 'You passed.');
  }

  // ---------- the bid reveal ----------

  function mountReveal() {
    const r = s();
    const res = r.result!;
    const t = line();
    const cards = [...root.querySelectorAll<HTMLElement>('.sd-bidcard')];
    const n = cards.length;
    const highlight = REVEAL.lead + n * REVEAL.step + REVEAL.highlight;
    const late = t.at(highlight) < 0;
    if (!late) motion.stagger(cards, { toward: 'up', step: 40, duration: 250 });
    // Each bid flips over, one after another.
    cards.forEach((c, i) => t.after(late ? 0 : REVEAL.lead + i * REVEAL.step, () => c.classList.add('is-flipped')));
    const big = el('.sd-verdict .sd-big')!;
    const sub = el('.sd-verdict .sd-sub')!;
    const show = (node: HTMLElement, html: string) => { node.innerHTML = html; node.hidden = false; if (!late) motion.enter(node, { scale: 0.96 }); };
    t.after(late ? 0 : highlight - REVEAL.highlight + REVEAL.flipMs, () => {
      const top = res.winner ? [res.winner] : res.tied;
      cards.forEach((c) => c.classList.add(top.includes(c.dataset.id!) && res.price > 0 ? 'is-top' : 'is-back'));
    });
    t.after(late ? 0 : highlight, () => {
      const c = character(r.key);
      if (res.winner) {
        show(big, res.random ? 'Coin flip!' : 'Sold!');
        show(sub, `${nameOf(res.winner)} bought ${esc(c?.name ?? '')} for ${coins(res.price)}`);
        say(`Sold to ${seatOf(res.winner)?.name ?? ''} for ${res.price} coins.`);
        if (!late) t.after(highlight + REVEAL.flyAfter, () => award(res.winner, res.price));
      } else if (res.tied.length) {
        show(big, 'Bid tied');
        show(sub, `${res.tied.map(nameOf).join(' vs ')} at ${coins(res.price)}. Sudden death next.`);
        say(`Tied at ${res.price} coins. Sudden death.`);
      } else {
        const line = UNSOLD[r.lot % UNSOLD.length];
        show(big, 'Unsold');
        show(sub, line);
        const stamp = el('.sd-stamp');
        if (stamp) {
          stamp.hidden = false;
          if (!late) motion.enter(stamp, { toward: 'none', scale: 1.6, duration: motion.DURATION.quick });
        }
        say(`Unsold. ${line}`);
      }
    });
  }

  /** The card flies to its new owner, whose balance counts down. */
  function award(winner: string, price: number) {
    const card = el('#sd-card');
    const row = el(`.sd-player[data-id="${CSS.escape(winner)}"]`);
    if (!card || !row) return;
    void motion.fly(card, row.querySelector('.sd-thumbs:not(:empty)') ?? row, { duration: REVEAL.fly });
    const bal = row.querySelector<HTMLElement>('.sd-bal b');
    const before = seatOf(winner)?.balance ?? 0;
    if (bal) motion.count(bal, before, before - price, { duration: COUNT, format: fmt });
    if (winner === v!.me) {
      const mine = el<HTMLElement>('#sd-balance b');
      if (mine) motion.count(mine, before, before - price, { duration: COUNT, format: fmt });
    }
  }

  // ---------- results ----------

  function resultsView(): string {
    const r = s();
    const host = isHost();
    const ready = r.players.filter((p) => !p.gone).length >= R.MIN_PLAYERS && !r.players.some((p) => p.away && !p.gone);
    const teams = players();
    return `<section class="sd-scene sd-results">
      <div class="sd-results-head"><p class="sd-kicker">Auction closed</p>
        <h1 class="sd-prompt">${esc(r.prompt)}</h1><p class="hint">Who built the best team?</p></div>
      <div class="sd-teams" style="--cols: ${teams.length <= 4 ? teams.length : 3}">${teams.map((p) => `<article class="panel sd-team">
        <h2>${p.id === v!.me ? 'You' : esc(p.name)}${p.gone ? ' <small>(left)</small>' : ''}</h2>
        <div class="sd-roster">${p.team.length ? p.team.map((x) => thumb(x.key, x.price)).join('') : '<p class="hint">No characters.</p>'}</div>
        <p class="sd-team-foot">${p.team.length} ${p.team.length === 1 ? 'character' : 'characters'} · ${coins(p.balance)} left</p>
      </article>`).join('')}</div>
      ${host ? `<div class="sd-next">${kit.startButton(act('start'), ready, 'Play again')}
        <button class="btn" data-do="settings">Change settings</button><button class="btn" data-do="history">History</button>${kit.leaveButton(act('end'), 'End game')}</div>`
        : `${kit.waitingFor(r.players[0].name)}<button class="link" data-do="history">History</button>`}
    </section>`;
  }

  function mountResults() {
    const head = el('.sd-results-head');
    if (head) motion.enter(head, { toward: 'down' });
    motion.stagger(root.querySelectorAll('.sd-team'), { toward: 'up', step: 90, delay: 250 });
    const next = el('.sd-next') ?? el('.sd-results .lobby-action');
    if (next) motion.enter(next, { delay: 600 });
    say(`Auction closed. ${s().prompt}. Who built the best team?`);
  }

  // ---------- dialogs ----------

  function dialog(content: string) {
    const d = el<HTMLDialogElement>('dialog')!;
    d.innerHTML = content + '<button class="btn btn-wide" data-do="close">Close</button>';
    d.setAttribute('aria-label', d.querySelector('h2')?.textContent ?? '');
    if (!d.open) d.showModal();
  }

  function historyDialog() {
    const r = s();
    const lots = [...r.history].reverse();
    const row = (bids: Record<string, number>, winner: string) => Object.entries(bids).sort((a, b) => b[1] - a[1]).map(([id, n]) =>
      `<li class="${id === winner ? 'is-hit' : ''}"><span>${nameOf(id)}</span><b>${n ? coins(n) : 'Pass'}</b></li>`).join('');
    dialog(`<h2>History</h2>${lots.length ? `<ol class="sd-history">${lots.map((l, i) => `<li>
      <p><span class="sd-num">${String(r.history.length - i).padStart(2, '0')}</span> <strong>${esc(character(l.key)?.name ?? '')}</strong>
        ${l.winner ? '' : '<small>Unsold</small>'}${l.random ? '<small>Coin flip</small>' : ''}</p>
      <ul class="sd-bidlist">${row(l.bids, Object.keys(l.tie).length ? '' : l.winner)}</ul>
      ${Object.keys(l.tie).length ? `<p class="label">Sudden death</p><ul class="sd-bidlist">${row(l.tie, l.winner)}</ul>` : ''}
    </li>`).join('')}</ol>` : '<p>No auctions finished yet.</p>'}`);
  }

  function teamDialog(id: string) {
    const p = seatOf(id);
    if (!p) return;
    dialog(`<h2>${id === v!.me ? 'Your team' : esc(p.name)}</h2>
      <p>${coins(p.balance)} left</p>
      <div class="sd-roster">${p.team.length ? p.team.map((x) => thumb(x.key, x.price)).join('') : ''}</div>
      ${p.team.length ? '' : '<p>No characters yet.</p>'}`);
  }

  function characterDialog(key: string) {
    const c = character(key);
    if (!c) return;
    const lot = s().history.find((l) => l.key === key);
    dialog(`<h2>${esc(c.name)}</h2><div class="sd-big-portrait">${bigPortrait(key)}</div>
      <p>${esc(c.category.name)}${lot?.winner ? ` · bought by ${nameOf(lot.winner)} for ${coins(lot.price)}` : ''}</p>`);
  }

  function rulesDialog() {
    dialog(`<h2>How to play</h2>
      <p>Everyone starts with ${fmt(R.START_BALANCE)} Bingus Coins. ${R.PER_PLAYER} characters per player come up for auction, one at a time.</p>
      <p>Bid in secret, all at once, based on the prompt. You have ${spellDuration(s().settings.bidMs)}. The highest bid buys the character and only the winner pays.</p>
      <p>A tie for the top bid gets ${spellDuration(R.TIE_MS)} of sudden death between the tied players. Another tie is a coin flip.</p>
      <p>Balances and teams are public; bids aren’t until they’re revealed. At the end, compare teams and argue about who won.</p>`);
  }

  /** Replace markup only when it changed, so focus and transitions survive updates. */
  function setHtml(sel: string, html: string) {
    const node = el(sel);
    if (node && node.dataset.html !== html) {
      node.dataset.html = html;
      node.innerHTML = html;
    }
  }

  // ---------- input ----------

  root.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
    if (!button || button.disabled || !v) return;
    const { do: action, value = '' } = button.dataset;
    const max = me().balance;
    switch (action) {
      case 'copy': return void kit.copyInvite(button, `${location.origin}${location.pathname}?game=sold&join=${s().code}`);
      case 'rules': return rulesDialog();
      case 'history': return historyDialog();
      case 'team': return teamDialog(value);
      case 'char': return characterDialog(value);
      case 'close': return el<HTMLDialogElement>('dialog')!.close();
      case 'leave':
        if (layout !== 'lobby' && s().phase !== 'results' && !confirm('Leave this game? Your team stays, but you’ll pass on the rest.')) return;
        return client.leave();
      case 'category': return client.series(value);
      case 'start': return client.begin();
      case 'step': amount += Number(value); return showAmount();
      case 'clear': amount = 0; return showAmount();
      case 'half': amount = Math.floor(max / 2); return showAmount();
      case 'all': amount = max; return showAmount();
      case 'pass': return lockIn(0);
      case 'keep': return lockIn(floor());
      case 'lock': return lockIn(amount);
      case 'hide':
        hidden = !hidden;
        dock = '';
        return dockParts();
      case 'settings': return client.lobby();
      case 'end':
        if (confirm('End the game? Everyone goes back to the lobby.')) client.lobby();
        return;
    }
  });
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'sd-bid') {
      const digits = t.value.replace(/\D/g, '').slice(0, 5);
      amount = Math.min(me().balance, Number(digits) || 0);
      if (t.value !== digits) t.value = digits;
      const range = el<HTMLInputElement>('#sd-range');
      if (range) { range.value = String(amount); kit.showSlider(range, amount); }
      const n = el('#sd-lock-n');
      if (n) n.textContent = fmt(Math.max(floor(), amount));
    }
    if (t.id === 'sd-range') {
      amount = Number(t.value);
      showAmount();
    }
    if (t.id === 'sd-custom') {
      const clean = cleanCustom(t.value);
      if (clean !== t.value) t.value = clean;
      client.settings({ custom: clean.trim() });
    }
  });
  root.addEventListener('focusout', (e) => {
    if ((e.target as HTMLElement).id === 'sd-bid') showAmount();
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).id === 'sd-bid') {
      e.preventDefault();
      showAmount();
      lockIn(amount);
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.id === 'sd-prompt') {
      const mode = t.value === 'random' || t.value === 'custom' ? t.value : 'pick';
      client.settings(mode === 'pick' ? { mode, prompt: t.value } : { mode });
      if (mode === 'custom') el<HTMLInputElement>('#sd-custom')?.focus();
    }
    if (t.id === 'sd-timer') client.settings({ bidMs: Number(t.value) });
  });
  let resizeFrame = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (layout === 'lobby') kit.fitLobby(el('.lobby'));
      else fit();
    });
  });
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.fallback) {
      img.src = img.dataset.fallback;
      delete img.dataset.fallback;
    } else img.remove();
  }, true);

  if (!location.search.includes('join=') && client.resume()) {
    root.innerHTML = '<main class="home sold"><p class="hint">Reconnecting…</p></main>';
  } else home();
}
