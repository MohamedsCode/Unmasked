import { categories, getCategories, type Character } from '../categories';

/**
 * The ambient page background: a softly blurred strip of character art from
 * the categories in play, panning slowly sideways in a seamless loop, with
 * grain and a vignette on top (see .backdrop in styles.css). It crossfades
 * when the categories change.
 *
 * The strip is painted once into a canvas and scaled to fill the
 * screen, so the motion is a plain bitmap moving: cheap, unlike a live CSS blur.
 * It holds the same COLS x ROWS block of tiles twice side by side; panning by
 * exactly half its width therefore loops without a visible seam.
 *
 * Motion is continuous across screens, category changes and even reloads:
 * every layer's pan is positioned from the wall clock, so an incoming layer is
 * always exactly where the outgoing one is. A layer only fades in once all of
 * its art is painted, so nothing pops in mid-fade.
 */

const COLS = 8;
const ROWS = 3;
// Match the 240px portrait sources and keep the doubled strip under 4096px.
const TILE_H = 300;
const TILE_W = Math.round(TILE_H * 0.8);
// Preserve the original 2.5px blur per 72px of portrait height.
const BLUR_PX = TILE_H * (2.5 / 72);
const PAN_MS = 150_000;
const FADE_MS = 1400;

let current = '';
let generation = 0;
let root: HTMLElement | null = null;

function mount(): HTMLElement {
  if (root) return root;
  root = document.createElement('div');
  root.className = 'backdrop';
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '<div class="backdrop-shade"></div><div class="backdrop-grain"></div>';
  document.body.prepend(root);
  return root;
}

/** COLS*ROWS characters with art, spread evenly over the categories, in random order (repeats if short). */
function pickTiles(ids: readonly string[]): Character[] {
  const max = COLS * ROWS;
  const cats = getCategories(ids).map((c) => shuffle(c.characters.filter((ch) => ch.image)));
  const pool: Character[] = [];
  for (let i = 0; pool.length < max && cats.some((c) => c.length > i); i++) {
    for (const c of cats) if (c[i] && pool.length < max) pool.push(c[i]);
  }
  if (!pool.length) return [];
  const out = shuffle(pool);
  while (out.length < max) out.push(out[out.length % pool.length]);
  return out;
}

export function setBackdrop(categoryIds: readonly string[] = categories.map((c) => c.id)): void {
  const key = [...categoryIds].sort().join(',');
  if (key === current) return;
  current = key;

  const el = mount();
  const W = COLS * 2 * TILE_W;
  const H = ROWS * TILE_H;
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop-art';
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Tiles go into a buffer one column wider on each side, wrapping around, so
  // the blur at the strip's edges matches the blur in its middle (no seam).
  const buffer = document.createElement('canvas');
  buffer.width = W / 2 + 2 * TILE_W;
  buffer.height = H;
  const bctx = buffer.getContext('2d')!;
  const paint = () => {
    if ('filter' in ctx) ctx.filter = `blur(${BLUR_PX}px)`;
    else canvas.classList.add('needs-blur');
    // Blur with the wrapped neighbours in view, then copy the finished half.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W / 2, H);
    ctx.clip();
    ctx.drawImage(buffer, -TILE_W, 0);
    ctx.restore();
    if ('filter' in ctx) ctx.filter = 'none';
    ctx.drawImage(canvas, 0, 0, W / 2, H, W / 2, 0, W / 2, H);
    buffer.width = 0;
  };

  const gen = ++generation;
  const tiles = pickTiles(categoryIds);
  let pending = tiles.length;
  const done = () => {
    if (--pending > 0) return;
    // A newer category set was requested meanwhile: this layer is stale.
    if (gen !== generation) return;
    paint();
    show(el, canvas);
  };
  if (!pending) return;

  // Purely decorative: don't compete with the page's own load or the connection setup.
  afterLoad(() =>
    tiles.forEach((c, i) => {
      const col = i % COLS;
      const row = Math.floor(i / COLS);
      const img = new Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        // object-fit: cover, biased toward the top (faces)
        const scale = Math.max(TILE_W / img.naturalWidth, TILE_H / img.naturalHeight);
        const sw = TILE_W / scale;
        const sh = TILE_H / scale;
        const sx = (img.naturalWidth - sw) / 2;
        const sy = (img.naturalHeight - sh) * 0.15;
        // Buffer column b shows tile column (b - 1) mod COLS.
        for (let b = 0; b < COLS + 2; b++) {
          if ((((b - 1) % COLS) + COLS) % COLS !== col) continue;
          bctx.drawImage(img, sx, sy, sw, sh, b * TILE_W, row * TILE_H, TILE_W, TILE_H);
        }
        done();
      };
      img.onerror = done;
      img.src = c.image!;
    }),
  );
}

/** Fade a fully painted layer in over the current one, in step with it, then drop the old layers. */
function show(el: HTMLElement, canvas: HTMLCanvasElement): void {
  const old = [...el.querySelectorAll<HTMLElement>('.backdrop-art')];
  el.insertBefore(canvas, el.querySelector('.backdrop-shade'));
  pan(canvas);
  requestAnimationFrame(() => requestAnimationFrame(() => canvas.classList.add('is-in')));
  setTimeout(() => old.forEach((o) => o.remove()), FADE_MS + 100);
}

/** Start the pan at the phase given by the wall clock, so every layer (and every page load) lines up. */
function pan(canvas: HTMLCanvasElement): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const anim = canvas.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(-50%, 0, 0)' }], {
    duration: PAN_MS,
    iterations: Infinity,
    easing: 'linear',
  });
  anim.currentTime = Date.now() % PAN_MS;
}

function afterLoad(fn: () => void): void {
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 300));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

function shuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
