/**
 * Shared motion for every game (see docs/UI.md, "Motion"). Animations are
 * built here from named easings and durations, not written inline in a game,
 * so timing and feel stay consistent and can be tuned in one place.
 *
 * Everything respects prefers-reduced-motion: movement is dropped and only
 * opacity changes, with the same timing so synced sequences stay in step.
 */

export const EASE = {
  /** Things arriving: quick start, soft landing. */
  out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  /** Things leaving: soft start, quick exit. */
  in: 'cubic-bezier(0.4, 0, 1, 1)',
  /** Moving from one place to another on screen. */
  move: 'cubic-bezier(0.65, 0, 0.25, 1)',
  /** A small overshoot that settles, for landings that should feel deliberate. */
  spring: 'cubic-bezier(0.3, 0.7, 0.35, 1.3)',
} as const;

export const DURATION = {
  /** Small state changes (hover, a label appearing). */
  quick: 220,
  /** Elements entering or leaving. */
  enter: 360,
  /** One screen handing over to the next. */
  screen: 600,
} as const;

/** Distance (px) things travel when they enter or leave. */
const TRAVEL = 16;

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The direction something travels while it enters or leaves. */
export type Direction = 'up' | 'down' | 'left' | 'right' | 'none';
const opposite = { up: 'down', down: 'up', left: 'right', right: 'left', none: 'none' } as const;

/** Where an element starts when it enters travelling `toward` (it ends at the opposite when it leaves). */
function shape(toward: Direction, distance: number, scale: number): string {
  if (calm()) return 'none';
  const parts: string[] = [];
  if (toward !== 'none') {
    const [x, y] = { up: [0, distance], down: [0, -distance], left: [distance, 0], right: [-distance, 0] }[toward];
    parts.push(`translate(${x}px, ${y}px)`);
  }
  if (scale !== 1) parts.push(`scale(${scale})`);
  return parts.join(' ') || 'none';
}

export interface MoveOptions {
  /** The direction it travels. */
  toward?: Direction;
  distance?: number;
  duration?: number;
  delay?: number;
  /** Also grow from (enter) or shrink to (exit) this scale. */
  scale?: number;
}

/** Fade an element in, travelling slightly `toward` (e.g. 'up' rises into place). */
export function enter(el: Element, o: MoveOptions = {}): Animation {
  const { toward = 'up', distance = TRAVEL, duration = DURATION.enter, delay = 0, scale = 1 } = o;
  // An element that left with exit() keeps its hidden end state; clear it so it can come back.
  for (const a of el.getAnimations()) if (a.playState === 'finished') a.cancel();
  return el.animate([{ opacity: 0, transform: shape(toward, distance, scale) }, { opacity: 1, transform: 'none' }],
    { duration, delay, easing: EASE.out, fill: 'backwards' });
}

/** Fade an element out, travelling slightly `toward` (e.g. 'left' slides off left). Resolves when it's gone. */
export function exit(el: Element, o: MoveOptions = {}): Promise<void> {
  const { toward = 'up', distance = TRAVEL, duration = DURATION.quick, delay = 0, scale = 1 } = o;
  return el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: shape(opposite[toward], distance, scale) }],
    { duration, delay, easing: EASE.in, fill: 'forwards' }).finished.then(() => {}, () => {});
}

/** Enter a list of elements one after another. Returns when the last will have landed (ms). */
export function stagger(els: Iterable<Element>, o: MoveOptions & { step?: number } = {}): number {
  const { step = 40, delay = 0, duration = DURATION.enter } = o;
  let i = 0;
  for (const el of els) enter(el, { ...o, delay: delay + i++ * step });
  return delay + Math.max(0, i - 1) * step + duration;
}

/** Draw a line in from its start (left) edge. */
export function draw(el: Element, o: { duration?: number; delay?: number } = {}): Animation {
  const { duration = DURATION.enter, delay = 0 } = o;
  return el.animate([{ transform: 'scaleX(0)', transformOrigin: 'left' }, { transform: 'scaleX(1)', transformOrigin: 'left' }],
    { duration: calm() ? 1 : duration, delay, easing: EASE.out, fill: 'backwards' });
}

/**
 * Move `el` onto `target`'s place and text size. Both should be centered text,
 * so their centers and font sizes line up exactly at the end.
 */
export function glide(el: HTMLElement, target: HTMLElement, o: { duration?: number; fade?: boolean } = {}): Animation {
  const { duration = DURATION.screen, fade = false } = o;
  const a = el.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const scale = parseFloat(getComputedStyle(target).fontSize) / parseFloat(getComputedStyle(el).fontSize);
  const to = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${scale})`;
  const frames: Keyframe[] = fade
    ? [{ opacity: 1, transform: 'none' }, { opacity: 0, offset: 0.55 }, { opacity: 0, transform: to }]
    : [{ transform: 'none' }, { transform: to }];
  return el.animate(frames, { duration: calm() ? 1 : duration, easing: EASE.move, fill: 'forwards' });
}

/**
 * Run steps on a shared timeline that started at `origin` (a performance.now()
 * time), e.g. one the host's clock fixed for every player. A step already past
 * when it's scheduled runs at once, so late screens catch up.
 */
export function timeline(origin: number) {
  const at = (ms: number) => origin + ms - performance.now();
  return {
    /** Milliseconds until `ms` on the timeline (negative once it has passed). */
    at,
    /** Run `fn` at `ms` on the timeline. */
    after: (ms: number, fn: () => void) => setTimeout(fn, Math.max(0, at(ms))),
  };
}

export interface RollTiming {
  /** Wait before the first word. */
  lead: number;
  /** How long the words cycle before the last one. */
  duration: number;
  /** How many words go past. */
  steps: number;
  /** How long the final word takes to land. */
  land: number;
}

/**
 * Cycle words in `box` like a slot reel, quick at first and slowing to a stop
 * on `word` (e.g. a random prompt). With `spin: false` the word just lands.
 * Calls `done` once it has landed. The landed word gets the `is-final` class.
 */
export function roll(box: HTMLElement, word: string, words: readonly string[], spin: boolean, t: RollTiming, done: () => void): void {
  box.innerHTML = '';
  const show = (text: string, final: boolean, duration: number) => {
    const out = box.querySelector<HTMLElement>('span:last-child');
    const span = document.createElement('span');
    span.textContent = text;
    box.append(span);
    if (out) out.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: calm() ? 'none' : 'translateY(-60%)' }],
      { duration, easing: EASE.in, fill: 'forwards' }).finished.then(() => out.remove(), () => {});
    span.animate(final && !calm()
      ? [{ opacity: 0, transform: 'translateY(60%)' }, { opacity: 1, transform: 'translateY(-5%) scale(1.08)', offset: 0.6 }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 0, transform: calm() ? 'none' : 'translateY(60%)' }, { opacity: 1, transform: 'none' }],
      { duration, easing: EASE.out, fill: 'backwards' });
    if (final) span.classList.add('is-final');
  };
  const others = words.filter((w) => w !== word);
  if (!spin || !others.length) {
    setTimeout(() => { show(word, true, t.land); setTimeout(done, t.land); }, t.lead);
    return;
  }
  const when = (i: number) => {
    const x = i / t.steps;
    return t.lead + t.duration * (0.25 * x + 0.75 * x * x);
  };
  let last = '';
  for (let i = 0; i <= t.steps; i++) {
    const final = i === t.steps;
    let text = word;
    if (!final) do text = others[Math.floor(Math.random() * others.length)]; while (text === last && others.length > 1);
    last = text;
    const step = final ? t.land : Math.min(140, (when(i + 1) - when(i)) * 0.85);
    setTimeout(() => show(text, final, step), when(i));
  }
  setTimeout(done, when(t.steps) + t.land);
}

/**
 * Count a number shown in `el` from `from` to `to` (e.g. a balance), easing
 * out. `format` turns each value into text. With reduced motion it jumps.
 */
export function count(el: HTMLElement, from: number, to: number, o: { duration?: number; delay?: number; format?: (n: number) => string } = {}): void {
  const { duration = DURATION.enter, delay = 0, format = String } = o;
  const token = String(Math.random());
  el.dataset.count = token;
  el.textContent = format(from);
  if (calm() || from === to) {
    setTimeout(() => { if (el.dataset.count === token) el.textContent = format(to); }, delay);
    return;
  }
  const start = performance.now() + delay;
  const frame = (now: number) => {
    if (el.dataset.count !== token) return;
    const x = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - (1 - x) ** 3;
    el.textContent = format(Math.round(from + (to - from) * eased));
    if (x < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Send `el` flying onto `target` (e.g. a bought card into its owner's team):
 * it moves and shrinks onto the target's center, fading at the end.
 */
export function fly(el: HTMLElement, target: Element, o: { duration?: number; delay?: number } = {}): Promise<void> {
  const { duration = DURATION.screen, delay = 0 } = o;
  const a = el.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const scale = Math.max(0.08, Math.min(b.width / a.width, b.height / a.height));
  const to = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${scale})`;
  const frames: Keyframe[] = calm()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [{ opacity: 1, transform: 'none' }, { opacity: 1, offset: 0.75 }, { opacity: 0, transform: to }];
  return el.animate(frames, { duration, delay, easing: EASE.move, fill: 'forwards' }).finished.then(() => {}, () => {});
}
