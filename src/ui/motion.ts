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
