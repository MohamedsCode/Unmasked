/**
 * Link previews. Chat apps read a page's meta tags without running it, so
 * each game (and each game's invite links) gets its own copy of the built
 * page with its own title, description and image. vercel.json picks the
 * right copy from ?game= and ?join=. Runs after `vite build`.
 *
 * The hub's page moves to embed/hub.html too, so "/" is never a plain file
 * and the rewrites always apply.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const SITE = 'https://guesswho-murex.vercel.app';
const dist = new URL('../dist/', import.meta.url);

const pages = {
  hub: {
    title: 'Unmasked: games to play with friends',
    description: 'Six browser games with anime and game characters. Make a lobby and send your friends the code.',
    alt: 'The six games: Unmasked, Trace, Lineup, Bluff, Matchup and Sold.',
    url: '/',
  },
  unmasked: {
    name: 'Unmasked',
    title: 'Unmasked: guess your friend’s secret character',
    description: 'Take turns asking yes-or-no questions. First to guess the other’s character wins. 2 players.',
    alt: 'A board of characters with one picked and a few crossed off.',
    url: '/?game=unmasked',
  },
  trace: {
    name: 'Trace',
    title: 'Trace: follow the clues, name the character',
    description: 'One player picks a secret character and gives clues like “similar to Gojo”. Everyone else races to guess it. 2–5 players.',
    alt: 'A hidden character next to clues: similar to Satoru Gojo, different from Naruto Uzumaki.',
    url: '/?game=trace',
  },
  lineup: {
    name: 'Lineup',
    title: 'Lineup: rank them like the Judge would',
    description: 'Everyone puts the same cards in order by one word, like Aura. Match the Judge’s order to score. 2–4 players.',
    alt: 'Five characters ordered from least to most aura.',
    url: '/?game=lineup',
  },
  bluff: {
    name: 'Bluff',
    title: 'Bluff: find the impostor',
    description: 'Everyone gets the same character except one player. Give clues, then vote out who’s bluffing. 3–6 players.',
    alt: 'Three cards showing Makima and one red card with a question mark.',
    url: '/?game=bluff',
  },
  matchup: {
    name: 'Matchup',
    title: 'Matchup: two characters, pick one',
    description: 'Keep picking until only one is left. Choose a prompt like Most aura, or write your own. 1 player.',
    alt: 'Satoru Gojo with a crown, versus Itachi Uchiha.',
    url: '/?game=matchup',
  },
  sold: {
    name: 'Sold',
    title: 'Sold: bid in secret, build the best team',
    description: 'Everyone gets 1,000 coins. Bid on each character in secret and the highest bid takes it. 2–6 players.',
    alt: 'Sukuna stamped Sold, with bids of 351, 350 and a pass.',
    url: '/?game=sold',
  },
};

/** Games whose invite links (…&join=CODE) get their own title. Matchup has no lobby. */
const INVITES = ['unmasked', 'trace', 'lineup', 'bluff', 'sold'];

const escape = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function meta(html, attr, key, value) {
  const re = new RegExp(`(<meta ${attr}="${key.replace(/:/g, '\\:')}" content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`index.html is missing <meta ${attr}="${key}">`);
  return html.replace(re, `$1${escape(value)}$2`);
}

function page(base, p, image) {
  let html = base.replace(/<title>[^<]*<\/title>/, `<title>${escape(p.title)}</title>`);
  html = meta(html, 'name', 'description', p.description);
  for (const [attr, key, value] of [
    ['property', 'og:title', p.title], ['property', 'og:description', p.description], ['property', 'og:url', SITE + p.url],
    ['property', 'og:image', `${SITE}/og/${image}.jpg`], ['property', 'og:image:alt', p.alt],
    ['name', 'twitter:title', p.title], ['name', 'twitter:description', p.description],
    ['name', 'twitter:image', `${SITE}/og/${image}.jpg`], ['name', 'twitter:image:alt', p.alt],
  ]) html = meta(html, attr, key, value);
  return html;
}

const base = readFileSync(new URL('index.html', dist), 'utf8');
mkdirSync(new URL('embed/', dist), { recursive: true });
const write = (file, html) => writeFileSync(new URL(`embed/${file}.html`, dist), html);

for (const [id, p] of Object.entries(pages)) {
  write(id, page(base, p, id));
  if (INVITES.includes(id)) write(`${id}-invite`, page(base, { ...p, title: `Join my ${p.name} lobby` }, id));
}
rmSync(new URL('index.html', dist));
console.log(`embeds: ${Object.keys(pages).length + INVITES.length} pages`);
