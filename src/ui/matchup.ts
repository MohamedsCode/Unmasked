/**
 * Matchup: a one-player tournament. Setup, the prompt reveal, two characters
 * at a time, round intros, the bracket and the champion. Built from the shared
 * kit and motion module (see docs/UI.md); matchup.css holds only the parts no
 * other game has. Nothing here talks to the network: it all runs and saves
 * in this browser.
 */
import './matchup.css';
import { categories, getCategories, lookupCharacter } from '../categories';
import { large } from '../matchup/images';
import { cleanPrompt, PROMPT_MAX, prompts } from '../matchup/prompts';
import { tracker } from '../stats';
import { CUSTOM, loadGame, loadPrefs, RANDOM, saveGame, savePrefs, type Prefs } from '../matchup/storage';
import { CHAMPION, GLIDE, HINT_PICKS, PICK, ROLL, ROUND_INTRO } from '../matchup/timing';
import * as T from '../matchup/tournament';
import { setBackdrop } from './backdrop';
import { portraitInner } from './grid';
import { icons } from './icons';
import * as kit from './kit';
import * as motion from './motion';
import { esc } from './util';

const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;
const character = (key: string) => lookupCharacter(key);
const nameOf = (key: string) => character(key)?.name ?? '';
const phone = matchMedia('(max-width: 640px)');

const CROWN = `<svg class="mu-crown-svg" viewBox="0 0 64 48" aria-hidden="true"><path d="M6 14l14 13L32 6l12 21 14-13-6 28H12z" fill="currentColor"/><rect x="12" y="42" width="40" height="6" rx="2" fill="currentColor"/></svg>`;

/** A portrait, asking for the larger image; it falls back to the normal one if that fails. */
function portrait(key: string, big = false): string {
  const c = character(key);
  if (!c) return '';
  const html = portraitInner(c);
  if (!big || !c.image) return html;
  return html.replace(/src="[^"]*"/, `src="${esc(large(c.image))}" data-fallback="${esc(c.image)}"`).replace('loading="lazy"', 'loading="eager"');
}

const randomPrompt = (not = '') => {
  const options = prompts.filter((p) => p !== not);
  return options[Math.floor(Math.random() * options.length)];
};

export function matchup(root: HTMLElement): void {
  let prefs: Prefs = loadPrefs({ series: [categories[0].id], size: T.DEFAULT_SIZE, prompt: RANDOM, custom: '' });
  let t: T.Tournament | null = loadGame();
  let screen: 'setup' | 'prompt' | 'play' | 'champion' = 'setup';
  /** While a pick, an intro or a reveal is animating, input waits. */
  let busy = false;
  let bracketRound = 0;

  /** Counts each tournament played here (src/stats.ts); one resumed after a reload was already counted. */
  const stats = tracker('matchup');
  const counted = () => stats.start({
    players: 1, series: t!.series, settings: { size: t!.size, prompt: prompts.includes(t!.prompt) ? t!.prompt : 'custom' },
  });
  const el = <E extends HTMLElement = HTMLElement>(s: string) => root.querySelector<E>(s);
  const say = (text: string) => { const s = el('#mu-say'); if (s) s.textContent = text; };
  const save = () => saveGame(t);

  // ---------- setup ----------

  function setup() {
    screen = 'setup';
    busy = false;
    history.replaceState(null, '', '?game=matchup');
    setBackdrop(prefs.series);
    const fits = T.playable(prefs.series);
    const ok = fits.includes(prefs.size);
    const pool = T.poolSize(prefs.series);
    const unfinished = t && T.current(t);
    const pos = unfinished ? T.current(t!)! : null;
    const missing = T.SIZES.filter((n) => !fits.includes(n));
    const info = `
      ${kit.heading('Tournament', `${pool} characters to pick from`)}
      <div class="mu-field"><p class="label">Size</p>
        ${kit.segmented('size', 'Tournament size', T.SIZES.map((n) => ({ value: String(n), label: String(n), selected: n === prefs.size, disabled: !fits.includes(n) })), act)}
        <p class="mu-stats" aria-live="polite">${prefs.size} characters · ${T.roundsOf(prefs.size)} rounds · ${T.matchesOf(prefs.size)} picks</p>
        ${missing.length ? `<p class="hint">Pick more series to unlock ${missing.join(' and ')}.</p>` : ''}
      </div>
      ${kit.selectField('prompt', 'Prompt', [{ value: String(RANDOM), label: 'Random', selected: prefs.prompt === RANDOM },
        ...prompts.map((p, i) => ({ value: String(i), label: p, selected: prefs.prompt === i })),
        { value: String(CUSTOM), label: 'Your own…', selected: prefs.prompt === CUSTOM }], true)}
      ${prefs.prompt === CUSTOM ? kit.textField('mu-custom', 'Your prompt', prefs.custom, `maxlength="${PROMPT_MAX * 2}" placeholder="e.g. Best villain arc" autocomplete="off" required`) : ''}
      ${ok ? '' : `<p class="warn" role="status">Not enough characters for ${prefs.size}. Pick more series or a smaller size.</p>`}
      ${kit.startButton(act('start'), ok && ready(), 'Start tournament')}
      ${pos ? `<div class="mu-continue"><p class="label">Unfinished tournament</p>
        <p><strong>${esc(t!.prompt)}</strong> · ${T.roundName(pos.matches)} · Match ${pos.match + 1} of ${pos.matches}</p>
        <button class="btn btn-wide" data-do="continue">Continue ${icons.arrow}</button></div>` : ''}`;
    root.innerHTML = `<main class="matchup room">${kit.lobbyLayout({
      game: 'matchup', act, leave: 'Exit', infoLabel: 'Tournament', selected: prefs.series.length,
      setup: kit.categoryPicker(prefs.series, act, (c) => prefs.series.length === 1 && prefs.series.includes(c.id)),
      info,
    })}<p class="sr-only" role="status" id="mu-say"></p></main>`;
    kit.fitLobby(el('.lobby'));
  }

  /** A custom prompt needs some text before the tournament can start. */
  const ready = () => prefs.prompt !== CUSTOM || prefs.custom.trim() !== '';

  /** The prompt for a new tournament, from the setup choice. */
  const chosenPrompt = (not = '') =>
    prefs.prompt === CUSTOM ? prefs.custom.trim() : prefs.prompt >= 0 ? prompts[prefs.prompt] : randomPrompt(not);

  function start() {
    if (!ready()) return;
    if (t && T.current(t) && !confirm('Start a new tournament? Your unfinished one will be lost.')) return;
    t = T.create(prefs.series, prefs.size, chosenPrompt(), Date.now());
    counted();
    save();
    leaveSetup(() => play(true, prefs.prompt === RANDOM));
  }

  function leaveSetup(next: () => void) {
    busy = true;
    const old = root.querySelector('main');
    if (!old) return next();
    void motion.exit(old, { toward: 'none', scale: 0.985, duration: motion.DURATION.quick }).then(next);
  }

  // ---------- the play screen ----------

  function shell() {
    root.innerHTML = `<main class="matchup room">
      ${kit.gameBar('matchup', `<span class="bar-round" id="mu-round"></span>`,
        `<button class="btn btn-sm btn-ghost" data-do="bracket" aria-keyshortcuts="B">Bracket</button>${kit.barLeave(act)}`)}
      <div class="mu-progress" id="mu-progress"></div>
      <section class="mu-stage" id="mu-stage">
        <header class="mu-prompt"><div class="mu-crown" hidden>${CROWN}</div><p>Choose based on</p><h1 id="mu-word"></h1></header>
        <div class="mu-pair" id="mu-pair">
          <button class="mu-card" data-side="0" aria-keyshortcuts="ArrowLeft"></button>
          <span class="mu-vs" aria-hidden="true">VS</span>
          <button class="mu-card" data-side="1" aria-keyshortcuts="ArrowRight"></button>
        </div>
        <div class="mu-tools">
          <button class="link" data-do="undo" aria-keyshortcuts="Z">Undo</button>
          <span class="hint mu-keys">${phone.matches ? 'Tap a character to pick' : '← → to pick · Z to undo · B for the bracket'}</span>
        </div>
      </section>
      <div class="mu-overlay" id="mu-intro" hidden></div>
      <div class="mu-bracket" id="mu-bracket" role="dialog" aria-modal="true" aria-label="Bracket" hidden></div>
      <p class="sr-only" role="status" id="mu-say"></p>
    </main>`;
    el('#mu-word')!.textContent = t!.prompt;
    setBackdrop(t!.series);
  }

  /** Into the play screen: with the prompt reveal first (`reveal`), rolling through prompts if it was random. */
  function play(reveal: boolean, roll = false) {
    screen = reveal ? 'prompt' : 'play';
    shell();
    history.replaceState(null, '', '?game=matchup');
    const pos = T.current(t!);
    if (!pos) return champion(false);
    fill(pos);
    fit();
    if (!reveal) {
      busy = false;
      return;
    }
    promptReveal(roll);
  }

  // ---------- the prompt reveal ----------

  function promptReveal(roll: boolean) {
    busy = true;
    const parts = ['.bar', '#mu-progress', '.mu-prompt', '#mu-pair', '.mu-tools'].map((s) => el(s)).filter(Boolean) as HTMLElement[];
    parts.forEach((p) => (p.style.opacity = '0'));
    const layer = document.createElement('div');
    layer.className = 'mu-reveal';
    layer.innerHTML = `<p class="mu-lead">Choose based on</p><div class="mu-roll" aria-hidden="true"></div>
      <div class="mu-reveal-actions" hidden>
        ${roll ? `<button class="btn" data-do="reroll">↻ Reroll</button>` : ''}
        <button class="btn btn-primary" data-do="go">Let’s go ${icons.arrow}</button>
      </div>`;
    root.querySelector('main')!.append(layer);
    const box = layer.querySelector<HTMLElement>('.mu-roll')!;
    const actions = layer.querySelector<HTMLElement>('.mu-reveal-actions')!;
    motion.enter(layer.querySelector('.mu-lead')!, { duration: motion.DURATION.quick });
    spin(box, roll, () => {
      actions.hidden = false;
      motion.stagger(actions.children, { step: 60 });
      actions.querySelector<HTMLElement>('[data-do=go]')?.focus({ preventScroll: true });
      say(`Choose based on: ${t!.prompt}.`);
    });
  }

  /** Roll the words to the tournament's prompt (or just show it). */
  function spin(box: HTMLElement, roll: boolean, done: () => void) {
    box.innerHTML = '';
    const word = t!.prompt;
    const show = (text: string, final: boolean, duration: number) => {
      const out = box.querySelector<HTMLElement>('span:last-child');
      const span = document.createElement('span');
      span.textContent = text;
      box.append(span);
      if (out) out.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: motion.calm() ? 'none' : 'translateY(-60%)' }],
        { duration, easing: motion.EASE.in, fill: 'forwards' }).finished.then(() => out.remove(), () => {});
      span.animate(final && !motion.calm()
        ? [{ opacity: 0, transform: 'translateY(60%)' }, { opacity: 1, transform: 'translateY(-5%) scale(1.08)', offset: 0.6 }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0, transform: motion.calm() ? 'none' : 'translateY(60%)' }, { opacity: 1, transform: 'none' }],
        { duration, easing: motion.EASE.out, fill: 'backwards' });
      if (final) span.classList.add('is-final');
    };
    if (!roll) {
      setTimeout(() => { show(word, true, ROLL.land); setTimeout(done, ROLL.land); }, ROLL.lead);
      return;
    }
    // Quick at first, slowing to a stop on the prompt.
    const when = (i: number) => {
      const x = i / ROLL.steps;
      return ROLL.lead + ROLL.duration * (0.25 * x + 0.75 * x * x);
    };
    let last = '';
    for (let i = 0; i <= ROLL.steps; i++) {
      const final = i === ROLL.steps;
      let text = word;
      if (!final) do text = prompts[Math.floor(Math.random() * prompts.length)]; while (text === last || text === word);
      last = text;
      const step = final ? ROLL.land : Math.min(140, (when(i + 1) - when(i)) * 0.85);
      setTimeout(() => show(text, final, step), when(i));
    }
    setTimeout(done, when(ROLL.steps) + ROLL.land);
  }

  function go() {
    const layer = el('.mu-reveal');
    if (!layer) return;
    screen = 'play';
    const word = layer.querySelector<HTMLElement>('.mu-roll span:last-child');
    const head = el('#mu-word')!;
    // The prompt may have been rerolled since the screen was built.
    head.textContent = t!.prompt;
    const prompt = el('.mu-prompt')!;
    void motion.exit(layer.querySelector('.mu-reveal-actions')!, { toward: 'down', duration: 160 });
    void motion.exit(layer.querySelector('.mu-lead')!, { toward: 'up', duration: 200 });
    // The word glides into its place above the cards; then the board comes in under it.
    prompt.style.opacity = '';
    head.style.opacity = '0';
    if (word) motion.glide(layer.querySelector('.mu-roll')!, head, { duration: GLIDE });
    setTimeout(() => {
      head.style.opacity = '';
      layer.remove();
      for (const s of ['.bar', '#mu-progress', '.mu-tools']) {
        const p = el(s);
        if (p) { p.style.opacity = ''; motion.enter(p, { toward: 'none' }); }
      }
      const pair = el('#mu-pair')!;
      pair.style.opacity = '';
      enterPair();
      setTimeout(() => (busy = false), PICK.in);
    }, motion.calm() ? 0 : GLIDE);
  }

  // ---------- a match ----------

  function card(key: string, pos: T.Position): string {
    const c = character(key)!;
    const beat = pos.matches <= 2 ? T.rounds(t!).slice(0, pos.round).map((r) => r.find((m) => m.winner === key)).filter(Boolean)
      .map((m) => (m!.left === key ? m!.right : m!.left)) : [];
    return `<span class="mu-art">${portrait(key, true)}</span>
      <span class="mu-name">${esc(c.name)}</span><span class="mu-series">${esc(c.category.name)}</span>
      ${beat.length ? `<span class="mu-beat" aria-label="Beat ${beat.map(nameOf).join(', ')}">${beat.map((k) => `<span title="${esc(nameOf(k))}">${portrait(k)}</span>`).join('')}</span>` : ''}`;
  }

  /** Put a match on the cards and update the bar and progress. */
  function fill(pos: T.Position) {
    const cards = root.querySelectorAll<HTMLButtonElement>('.mu-card');
    [pos.left, pos.right].forEach((key, i) => {
      const c = cards[i];
      c.innerHTML = card(key, pos);
      c.dataset.key = key;
      c.className = 'mu-card';
      c.style.opacity = '';
      c.setAttribute('aria-label', `Pick ${nameOf(key)}`);
      c.disabled = false;
    });
    fallbacks();
    const stage = el('#mu-stage')!;
    stage.classList.toggle('is-final', pos.matches === 1);
    stage.classList.toggle('is-late', pos.matches <= 4);
    el('.mu-crown')!.hidden = pos.matches !== 1;
    el('#mu-round')!.textContent = pos.matches === 1 ? 'The final' : `${T.roundName(pos.matches)} · Match ${pos.match + 1} of ${pos.matches}`;
    progress(pos);
    // The crown and the "beat" rows change the stage's height, so fit the cards again.
    fit();
    const hint = el('.mu-keys');
    if (hint) hint.hidden = t!.picks.length >= HINT_PICKS;
    preload();
    say(`${pos.matches === 1 ? 'The final' : T.roundName(pos.matches)}: ${nameOf(pos.left)} or ${nameOf(pos.right)}?`);
  }

  /** If a larger picture fails to load, use the normal one. */
  function fallbacks() {
    root.querySelectorAll<HTMLImageElement>('img[data-fallback]').forEach((img) => {
      img.onerror = () => {
        const small = img.dataset.fallback;
        if (small && img.src !== small) { img.removeAttribute('data-fallback'); img.src = small; }
      };
    });
  }

  /** Fetch the next few matches' pictures before they're needed. */
  function preload() {
    const all = T.rounds(t!);
    const pos = T.current(t!);
    if (!pos) return;
    for (const m of all[pos.round].slice(pos.match + 1, pos.match + 4)) {
      for (const key of [m.left, m.right]) {
        const src = character(key)?.image;
        if (src) new Image().src = large(src);
      }
    }
  }

  function progress(pos: T.Position) {
    const total = T.roundsOf(t!.size);
    const steps = Array.from({ length: total }, (_, r) => {
      const label = 2 ** (total - r);
      const state = r < pos.round ? 'is-done' : r === pos.round ? 'is-now' : '';
      return `<li class="${state}">${r < pos.round ? icons.check : label}</li>`;
    }).join('');
    const bars = Array.from({ length: pos.matches }, (_, i) => `<span class="${i < pos.match ? 'is-on' : ''}"></span>`).join('');
    el('#mu-progress')!.innerHTML = `<ol class="mu-rounds" aria-label="Rounds">${steps}<li class="${pos.matches === 1 ? 'is-now' : ''}">${CROWN}</li></ol>
      <div class="mu-bar" role="progressbar" aria-label="${T.roundName(pos.matches)}" aria-valuemin="0" aria-valuemax="${pos.matches}" aria-valuenow="${pos.match}">${bars}</div>`;
  }

  function fit() {
    const stage = el('#mu-stage');
    if (stage) kit.fitValue(stage, '--card', phone.matches ? 120 : 170, phone.matches ? 260 : 380);
  }

  /** The two cards come in from the sides; VS pops in between them. */
  function enterPair() {
    const [a, b] = root.querySelectorAll<HTMLElement>('.mu-card');
    motion.enter(a, { toward: 'right', distance: 48, duration: PICK.in });
    motion.enter(b, { toward: 'left', distance: 48, duration: PICK.in });
    const vs = el('.mu-vs');
    if (vs) motion.enter(vs, { toward: 'none', scale: 0.6, duration: PICK.in, delay: 60 });
  }

  function choose(side: 0 | 1) {
    if (busy || screen !== 'play' || !t) return;
    const pos = T.current(t);
    if (!pos) return;
    busy = true;
    t = T.pick(t, side);
    save();
    const cards = root.querySelectorAll<HTMLButtonElement>('.mu-card');
    const win = cards[side];
    const lose = cards[1 - side];
    cards.forEach((c) => (c.disabled = true));
    win.classList.add('is-won');
    win.animate([{ transform: 'none' }, { transform: 'scale(0.97)', offset: 0.25 }, { transform: motion.calm() ? 'none' : 'scale(1.03)' }],
      { duration: PICK.out, easing: motion.EASE.out });
    void motion.exit(lose, { toward: side === 0 ? 'right' : 'left', distance: 56, duration: PICK.out });
    void motion.exit(el('.mu-vs')!, { toward: 'none', scale: 0.6, duration: 120 });
    say(`${nameOf(side === 0 ? pos.left : pos.right)} wins.`);
    setTimeout(() => {
      const next = T.current(t!);
      if (!next) { stats.end(true); return champion(true); }
      void motion.exit(win, { toward: 'none', scale: 0.96, duration: 90 }).then(() => {
        if (next.round !== pos.round) return roundIntro(next, () => show(next));
        show(next);
      });
    }, PICK.out);
  }

  function show(pos: T.Position) {
    fill(pos);
    enterPair();
    setTimeout(() => (busy = false), PICK.in);
  }

  function back() {
    if (busy || !t || !t.picks.length) return;
    t = T.undo(t);
    save();
    if (screen === 'champion') return play(false);
    const pos = T.current(t)!;
    busy = true;
    const cards = root.querySelectorAll<HTMLElement>('.mu-card');
    void Promise.all([...cards].map((c) => motion.exit(c, { toward: 'none', scale: 0.97, duration: 120 }))).then(() => {
      fill(pos);
      cards.forEach((c) => motion.enter(c, { toward: 'none', scale: 0.97, duration: 200 }));
      const vs = el('.mu-vs');
      if (vs) motion.enter(vs, { toward: 'none', duration: 200 });
      setTimeout(() => (busy = false), 200);
      say(`Undone. ${nameOf(pos.left)} or ${nameOf(pos.right)}?`);
    });
  }

  // ---------- round intros ----------

  function roundIntro(pos: T.Position, next: () => void) {
    const layer = el('#mu-intro')!;
    const left = pos.matches * 2;
    const field = T.rounds(t!)[pos.round].flatMap((m) => [m.left, m.right]);
    const title = pos.matches === 1 ? 'The final' : pos.matches === 2 ? 'Final four' : T.roundName(pos.matches);
    const sub = pos.matches === 1 ? `${t!.size} entered. 2 remain.` : `${left} characters remain`;
    layer.innerHTML = `<div class="mu-intro${pos.matches === 1 ? ' is-final' : ''}">
      ${pos.matches === 1 ? `<div class="mu-crown">${CROWN}</div>` : ''}
      <h2>${title}</h2><p>${sub}</p>
      ${left <= 16 ? `<div class="mu-field-grid">${field.map((k) => `<span>${portrait(k)}</span>`).join('')}</div>` : ''}
      <p class="hint">Tap to skip</p></div>`;
    layer.hidden = false;
    const box = layer.firstElementChild as HTMLElement;
    motion.enter(box, { toward: 'none', scale: 0.96, duration: motion.DURATION.quick });
    const grid = box.querySelector('.mu-field-grid');
    if (grid) motion.stagger(grid.children, { toward: 'up', scale: 0.9, step: 22, duration: 220 });
    say(`${title}. ${sub}.`);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      layer.onclick = null;
      void motion.exit(box, { toward: 'none', scale: 1.02, duration: 180 }).then(() => {
        layer.hidden = true;
        layer.innerHTML = '';
        next();
      });
    };
    layer.onclick = end;
    setTimeout(end, ROUND_INTRO[pos.matches] ?? 900);
  }

  // ---------- the champion ----------

  function champion(animate: boolean) {
    screen = 'champion';
    busy = true;
    const champ = T.champion(t!);
    const c = character(champ)!;
    const [, runner, ...semis] = T.standings(t!);
    const road = T.road(t!);
    el('#mu-round')!.textContent = 'Champion';
    el('#mu-progress')!.innerHTML = '';
    const stage = el('#mu-stage')!;
    stage.className = 'mu-stage';
    stage.innerHTML = `<section class="mu-champion"><div class="mu-champ-main">
      <div class="mu-crown">${CROWN}</div>
      <p class="mu-kicker">Your champion</p>
      <div class="mu-champ-card">${portrait(champ, true)}</div>
      <h1 class="mu-champ-name">${esc(c.name)}</h1>
      <p class="mu-series">${esc(c.category.name)}</p>
      <p class="mu-champ-prompt">${esc(t!.prompt)}</p>
      <p class="hint">${t!.size} characters · ${road.length} wins</p>
      </div><div class="mu-champ-side">
      <div class="mu-actions">
        ${kit.startButton(act('again'), true, 'Play again')}
        <button class="btn" data-do="newPrompt">New prompt</button>
        <button class="btn" data-do="bracket">View bracket</button>
      </div>
      <div class="mu-links"><button class="link" data-do="undo">Undo the final pick</button><button class="link" data-do="settings">Change settings</button></div>
      <div class="mu-results">
        <div><p class="label">Final four</p><ul class="mu-list">
          <li>${portrait(champ)}<span>${esc(c.name)}</span><small>Champion</small></li>
          ${runner ? `<li>${portrait(runner)}<span>${esc(nameOf(runner))}</span><small>Runner-up</small></li>` : ''}
          ${semis.map((k) => `<li>${portrait(k)}<span>${esc(nameOf(k))}</span><small>Semifinalist</small></li>`).join('')}
        </ul></div>
        <div><p class="label">Road to the crown</p><ul class="mu-list">
          ${road.map((r) => `<li>${portrait(r.beat)}<span>${esc(nameOf(r.beat))}</span><small>${T.roundName(t!.size / 2 ** (r.round + 1))}</small></li>`).join('')}
        </ul></div>
      </div>
    </div></section>`;
    fallbacks();
    say(`Your champion: ${c.name}, ${t!.prompt.toLowerCase()}.`);
    const parts = [...stage.querySelectorAll<HTMLElement>('.mu-champ-main > *, .mu-champ-side > *')];
    if (!animate) {
      busy = false;
      return;
    }
    // The winner steps forward, the crown settles on top, then the rest comes in.
    const cardEl = stage.querySelector<HTMLElement>('.mu-champ-card')!;
    const crown = stage.querySelector<HTMLElement>('.mu-champ-main > .mu-crown')!;
    const anims: Animation[] = [];
    anims.push(motion.enter(cardEl, { toward: 'none', scale: 0.88, duration: 520 }));
    anims.push(crown.animate([{ opacity: 0, transform: motion.calm() ? 'none' : 'translateY(-28px)' }, { opacity: 1, transform: 'none' }],
      { duration: 520, delay: 420, easing: motion.EASE.spring, fill: 'backwards' }));
    const rest = parts.filter((p) => p !== cardEl && p !== crown);
    rest.forEach((p, i) => anims.push(motion.enter(p, { delay: 700 + i * 90, duration: motion.DURATION.enter })));
    cardEl.classList.add('is-glow');
    const done = () => { anims.forEach((a) => a.finish()); busy = false; stage.onclick = null; };
    stage.onclick = done;
    setTimeout(done, CHAMPION);
  }

  // ---------- the bracket ----------

  function bracket(open = el('#mu-bracket')!.hidden) {
    const box = el('#mu-bracket');
    if (!box || !t) return;
    if (!open) {
      void motion.exit(box, { toward: 'none', duration: 160 }).then(() => { box.hidden = true; box.style.opacity = ''; });
      return;
    }
    const all = T.rounds(t);
    const pos = T.current(t);
    bracketRound = pos?.round ?? all.length - 1;
    const slot = (key: string, m: T.Match) => key
      ? `<button class="mu-slot ${m.winner === key ? 'is-win' : m.winner ? 'is-out' : ''}" data-do="trail" data-value="${esc(key)}">${portrait(key)}<span>${esc(nameOf(key))}</span>${m.winner === key ? icons.check : ''}</button>`
      : '<span class="mu-slot is-empty">—</span>';
    box.innerHTML = `<div class="mu-bracket-head">
        <h2>Bracket</h2><span class="hint">${esc(t.prompt)}</span>
        <button class="btn btn-sm btn-ghost" data-do="closeBracket">Close</button></div>
      <div class="mu-bracket-nav"><button class="btn btn-sm btn-ghost" data-do="roundPrev" aria-label="Previous round">‹</button>
        <span id="mu-bracket-round"></span><button class="btn btn-sm btn-ghost" data-do="roundNext" aria-label="Next round">›</button></div>
      <div class="mu-columns" id="mu-columns">${all.map((round, r) => `<section class="mu-column" data-round="${r}">
        <p class="label">${T.roundName(round.length)}</p>
        ${round.map((m, i) => `<div class="mu-match ${pos && pos.round === r && pos.match === i ? 'is-now' : ''}">${slot(m.left, m)}${slot(m.right, m)}</div>`).join('')}
      </section>`).join('')}</div>`;
    box.hidden = false;
    motion.enter(box, { toward: 'none', duration: motion.DURATION.quick });
    showBracketRound();
    box.querySelector<HTMLElement>('[data-do=closeBracket]')?.focus({ preventScroll: true });
  }

  /** On phones the bracket shows one round at a time. */
  function showBracketRound() {
    const cols = root.querySelectorAll<HTMLElement>('.mu-column');
    const label = el('#mu-bracket-round');
    if (label) label.textContent = cols[bracketRound]?.querySelector('.label')?.textContent ?? '';
    cols[bracketRound]?.scrollIntoView({ block: 'nearest', inline: 'start' });
  }

  function trail(key: string) {
    const on = !root.querySelector(`.mu-slot.is-trail[data-value="${CSS.escape(key)}"]`);
    root.querySelectorAll('.mu-slot.is-trail').forEach((s) => s.classList.remove('is-trail'));
    if (on) root.querySelectorAll(`.mu-slot[data-value="${CSS.escape(key)}"]`).forEach((s) => s.classList.add('is-trail'));
  }

  // ---------- input ----------

  root.addEventListener('click', (e) => {
    const target = e.target as Element;
    const cardEl = target.closest<HTMLButtonElement>('.mu-card');
    if (cardEl && !cardEl.disabled) return choose(Number(cardEl.dataset.side) as 0 | 1);
    const button = target.closest<HTMLButtonElement>('button[data-do]');
    if (!button || button.disabled) return;
    const { do: action, value = '' } = button.dataset;
    switch (action) {
      case 'leave':
        if (screen === 'setup') return void (location.href = './');
        return setup();
      case 'category':
        prefs = { ...prefs, series: prefs.series.includes(value) ? prefs.series.filter((s) => s !== value) : [...prefs.series, value] };
        if (!prefs.series.length) prefs.series = [value];
        savePrefs(prefs);
        return setup();
      case 'size':
        prefs = { ...prefs, size: Number(value) as T.Size };
        savePrefs(prefs);
        return setup();
      case 'start': return start();
      case 'continue': return leaveSetup(() => play(false));
      case 'reroll': {
        if (!t) return;
        t = { ...t, prompt: randomPrompt(t.prompt) };
        save();
        const actions = el('.mu-reveal-actions')!;
        actions.hidden = true;
        return spin(el('.mu-roll')!, true, () => { actions.hidden = false; motion.stagger(actions.children, { step: 60 }); say(`Choose based on: ${t!.prompt}.`); });
      }
      case 'go': return go();
      case 'undo': return back();
      case 'bracket': return bracket(true);
      case 'closeBracket': return bracket(false);
      case 'roundPrev': bracketRound = Math.max(0, bracketRound - 1); return showBracketRound();
      case 'roundNext': bracketRound = Math.min(T.roundsOf(t!.size) - 1, bracketRound + 1); return showBracketRound();
      case 'trail': return trail(value);
      case 'again':
        t = T.create(t!.series, t!.size, ready() ? chosenPrompt(t!.prompt) : randomPrompt(t!.prompt), Date.now());
        counted();
        save();
        return leaveSetup(() => play(true, !ready() || prefs.prompt === RANDOM));
      case 'newPrompt':
        t = T.restart(t!, randomPrompt(t!.prompt));
        counted();
        save();
        return leaveSetup(() => play(true, true));
      case 'settings': return setup();
    }
  });
  root.addEventListener('change', (e) => {
    const target = e.target as HTMLSelectElement;
    if (target.id === 'prompt') {
      prefs = { ...prefs, prompt: Number(target.value) };
      savePrefs(prefs);
      setup();
      if (prefs.prompt === CUSTOM) el<HTMLInputElement>('#mu-custom')?.focus();
    }
  });
  // A custom prompt is cleaned as it's typed; Enter starts the tournament.
  root.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.id !== 'mu-custom') return;
    const clean = cleanPrompt(input.value);
    if (clean !== input.value) input.value = clean;
    prefs = { ...prefs, custom: clean.trim() === '' ? '' : clean.trim() };
    savePrefs(prefs);
    const go = root.querySelector<HTMLButtonElement>('.lobby .btn-primary');
    if (go) go.disabled = !(T.playable(prefs.series).includes(prefs.size) && ready());
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).id === 'mu-custom') { e.preventDefault(); start(); }
  });
  addEventListener('keydown', (e) => {
    if (screen === 'setup' || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.target as Element).closest?.('input, select, textarea')) return;
    const open = el('#mu-bracket') && !el('#mu-bracket')!.hidden;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (open) return bracket(false);
      el('#mu-intro')?.click();
      return;
    }
    if (k === 'b') return bracket(!open);
    if (open || screen !== 'play') return;
    if (k === 'arrowleft' || k === 'a') { e.preventDefault(); choose(0); }
    if (k === 'arrowright' || k === 'd') { e.preventDefault(); choose(1); }
    if (k === 'z') back();
  });
  let resizeFrame = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (screen === 'setup') kit.fitLobby(el('.lobby'));
      else if (screen === 'play') fit();
    });
  });
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && !img.dataset.fallback) img.remove();
  }, true);

  // Old saves for series that no longer exist are dropped by loadGame's checks.
  if (getCategories(prefs.series).length !== prefs.series.length) prefs = { ...prefs, series: [categories[0].id] };
  setup();
}
