import { categories, getCategories, type Character } from '../categories';

/**
 * The ambient page background: a blurred, darkened collage of character art
 * from the categories in play, with grain and a vignette on top (see
 * .backdrop in styles.css). It crossfades when the categories change.
 *
 * The collage is painted once into a tiny canvas and stretched to fill the
 * screen: upscaling a 128x72 bitmap is itself a soft blur, and moving a plain
 * bitmap is nearly free, unlike a live CSS blur on a full-screen layer.
 */

const COLS = 4;
const ROWS = 3;
const W = 128;
const H = 72;

let current = '';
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

/** Up to COLS*ROWS characters with art, spread evenly over the categories, in random order. */
function pickTiles(ids: readonly string[]): Character[] {
  const max = COLS * ROWS;
  const cats = getCategories(ids).map((c) => shuffle(c.characters.filter((ch) => ch.image)));
  const out: Character[] = [];
  for (let i = 0; out.length < max && cats.some((c) => c.length > i); i++) {
    for (const c of cats) if (c[i] && out.length < max) out.push(c[i]);
  }
  return shuffle(out);
}

export function setBackdrop(categoryIds: readonly string[] = categories.map((c) => c.id)): void {
  const key = [...categoryIds].sort().join(',');
  if (key === current) return;
  current = key;

  const el = mount();
  const canvas = document.createElement('canvas');
  canvas.className = 'backdrop-art';
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Tiles are drawn into an offscreen buffer, then blurred onto the visible canvas.
  const buffer = document.createElement('canvas');
  buffer.width = W;
  buffer.height = H;
  const bctx = buffer.getContext('2d')!;
  const cw = W / COLS;
  const ch = H / ROWS;
  const blurSupported = 'filter' in ctx;

  const paint = () => {
    ctx.clearRect(0, 0, W, H);
    if (blurSupported) ctx.filter = 'blur(3px)';
    ctx.drawImage(buffer, 0, 0);
  };

  const tiles = pickTiles(categoryIds);
  // Purely decorative: don't compete with the page's own load or the connection setup.
  afterLoad(() => tiles.forEach((c, i) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      // object-fit: cover, biased toward the top (faces)
      const scale = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
      const sw = cw / scale;
      const sh = ch / scale;
      const sx = (img.naturalWidth - sw) / 2;
      const sy = (img.naturalHeight - sh) * 0.15;
      bctx.drawImage(img, sx, sy, sw, sh, (i % COLS) * cw, Math.floor(i / COLS) * ch, cw, ch);
      paint();
    };
    img.src = c.image!;
  }));

  const old = [...el.querySelectorAll<HTMLElement>('.backdrop-art')];
  el.prepend(canvas);
  // Next frame: fade the new layer in, then drop the old ones.
  requestAnimationFrame(() => requestAnimationFrame(() => canvas.classList.add('is-in')));
  setTimeout(() => old.forEach((o) => o.remove()), 1600);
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
