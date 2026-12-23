/**
 * The stats page (/?stats): every recorded game, with filters, search,
 * charts and a list. Signs in with the admin password (GAMES_ADMIN_PASSWORD
 * in Vercel), kept only for this tab. Built from the shared kit; stats.css
 * holds the charts and lists no game has.
 *
 * Charts follow the dataviz rules: one colour per chart where games aren't
 * compared, and where they are (By game) every bar is named, because some
 * games' colours (Unmasked's orange, Bluff's red) are too close to tell apart.
 */
import './stats.css';
import { getCategories } from '../categories';
import { filter, NO_FILTERS, summarize, type Filters, type Played, type Summary } from '../admin/summary';
import { setBackdrop } from './backdrop';
import * as kit from './kit';
import * as motion from './motion';
import { esc } from './util';

const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;
const AUTH = 'stats:auth';
const GAMES = ['unmasked', 'trace', 'lineup', 'bluff', 'matchup', 'sold'];
const RANGES = [7, 30, 90];
/** Days fetched: the longest range, plus one so a local "today" never falls outside the UTC days. */
const FETCH_DAYS = 91;
const PAGE = 25;
const SETTING_NAMES: Record<string, string> = { board: 'Board size', cards: 'Cards', rounds: 'Clue rounds', mode: 'Mode', size: 'Size', prompt: 'Prompt', timer: 'Bid timer' };

const title = (g: string) => g[0].toUpperCase() + g.slice(1);
const fmt = (n: number) => n.toLocaleString('en-US');
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const minutes = (s: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '–');
const regions = new Intl.DisplayNames(['en'], { type: 'region' });
const countryName = (cc: string) => (cc === 'XX' ? 'Unknown' : (() => { try { return regions.of(cc) ?? cc; } catch { return cc; } })());
const seriesName = (id: string) => getCategories([id])[0]?.name ?? id;
const settingText = (k: string, v: string | number) => (k === 'timer' ? `${v}s` : String(v));
const settingsLine = (s: Record<string, string | number>) =>
  Object.entries(s).map(([k, v]) => (k === 'prompt' ? settingText(k, v) : `${SETTING_NAMES[k] ?? k} ${settingText(k, v)}`)).join(' · ');
const when = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const dateOf = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
/** The text the search looks through for one game. */
const words = (p: Played) => [
  p.game, p.device, countryName(p.country), p.country, p.finished ? 'finished' : 'left early',
  ...p.series.map(seriesName), ...Object.values(p.settings).map(String),
].join(' ').toLowerCase();
/** A round top for a chart's axis: 1, 2, 5, 10, 20, 50… */
const niceMax = (n: number) => {
  if (n <= 4) return Math.max(1, n);
  const step = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((k) => k * step).find((x) => x >= n)!;
};

type Sort = { key: 'at' | 'game' | 'players' | 'seconds' | 'country'; dir: 1 | -1 };

export function stats(root: HTMLElement): void {
  let auth = sessionStorage.getItem(AUTH) ?? '';
  let data: { allTime: Record<string, number>; unmaskedBeforeThis: number; games: Played[] } | null = null;
  let loadedAt: Date | null = null;
  let f: Filters = { ...NO_FILTERS, days: 30 };
  let sort: Sort = { key: 'at', dir: -1 };
  let page = 0;
  let showTable = false;

  const el = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  history.replaceState(null, '', '?stats');
  document.title = 'Stats';
  setBackdrop();

  // ---------- signing in ----------

  function signIn(message = '') {
    root.innerHTML = `<main class="stats room st-signin">
      <form class="panel st-signin-card" novalidate>
        ${kit.heading('Stats')}
        <p class="hint">Sign in with the admin password you set in Vercel (GAMES_ADMIN_PASSWORD).</p>
        ${kit.textField('st-pass', 'Password', '', 'autocomplete="current-password" required', 'password')}
        <p class="warn" role="alert" id="st-error">${esc(message)}</p>
        ${kit.startButton('type="submit"', true, 'Sign in')}
        <a class="link" href="./">Back to the games</a>
      </form></main>`;
    el<HTMLInputElement>('#st-pass')!.focus();
  }

  async function load(credentials = auth) {
    const button = el<HTMLButtonElement>('[type=submit], [data-do=refresh]');
    if (button) { button.disabled = true; button.ariaBusy = 'true'; }
    try {
      const res = await fetch(`/api/stats?days=${FETCH_DAYS}`, {
        headers: { Authorization: `Basic ${credentials}`, 'X-Stats-Page': '1' }, cache: 'no-store',
      });
      if (res.status === 401) {
        sessionStorage.removeItem(AUTH);
        auth = '';
        return signIn(credentials ? 'That password didn’t work.' : '');
      }
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
      auth = credentials;
      sessionStorage.setItem(AUTH, auth);
      loadedAt = new Date();
      dashboard();
    } catch {
      if (!data) return signIn('Stats are unavailable right now. Try again in a minute.');
      const at = el('#st-updated');
      if (at) at.textContent = 'Couldn’t refresh. Showing the last copy.';
    } finally {
      if (button?.isConnected) { button.disabled = false; button.ariaBusy = 'false'; }
    }
  }

  /** "admin:password" as Basic auth, safe for any characters. */
  const encode = (password: string) => btoa(String.fromCharCode(...new TextEncoder().encode(`admin:${password}`)));

  // ---------- the dashboard ----------

  function dashboard() {
    const all = data!.games;
    const countries = [...new Set(all.map((p) => p.country))].sort((a, b) => countryName(a).localeCompare(countryName(b)));
    const allTime = Object.values(data!.allTime).reduce((a, b) => a + b, 0) + data!.unmaskedBeforeThis;
    root.innerHTML = `<main class="stats room">
      <header class="st-top">
        <a class="link st-back" href="./">← All games</a>
        <h1 class="st-title">Stats<span class="st-dot">.</span></h1>
        <p class="hint st-alltime">${fmt(allTime)} ${allTime === 1 ? 'game' : 'games'} recorded all time</p>
        <div class="st-actions"><span class="hint" id="st-updated" aria-live="polite"></span>
          <button class="btn btn-sm btn-ghost" ${act('refresh')}>Refresh</button>
          <button class="btn btn-sm btn-ghost" ${act('signout')}>Sign out</button></div>
      </header>
      <section class="panel st-filters" aria-label="Filters">
        <div class="st-range"><p class="label">Range</p>${kit.segmented('range', 'Date range', RANGES.map((d) =>
          ({ value: String(d), label: `${d} days`, selected: d === f.days })), act)}</div>
        ${kit.selectField('st-game', 'Game', [{ value: '', label: 'All games', selected: !f.game },
          ...GAMES.map((g) => ({ value: g, label: title(g), selected: f.game === g }))], true)}
        ${kit.selectField('st-result', 'Result', [{ value: '', label: 'Any', selected: !f.result },
          { value: 'finished', label: 'Finished', selected: f.result === 'finished' }, { value: 'left', label: 'Left early', selected: f.result === 'left' }], true)}
        ${kit.selectField('st-device', 'Device', [{ value: '', label: 'Any', selected: !f.device },
          { value: 'phone', label: 'Phone', selected: f.device === 'phone' }, { value: 'computer', label: 'Computer', selected: f.device === 'computer' }], true)}
        ${kit.selectField('st-country', 'Country', [{ value: '', label: 'Any', selected: !f.country },
          ...countries.map((c) => ({ value: c, label: countryName(c), selected: f.country === c }))], true)}
        ${kit.textField('st-search', 'Search', f.search, 'placeholder="Series, prompt, country…" autocomplete="off" maxlength="60"', 'search')}
      </section>
      <div id="st-body"></div>
    </main>`;
    body();
    const updated = el('#st-updated');
    if (updated && loadedAt) updated.textContent = `Updated ${loadedAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }

  /** Everything under the filters, rebuilt when a filter changes. */
  function body() {
    const now = new Date();
    const list = filter(data!.games, f, now, words);
    const s = summarize(list, f.days, now);
    const filtered = f.game || f.result || f.device || f.country || f.search.trim();
    const node = el('#st-body')!;
    if (!list.length) {
      node.innerHTML = `<div class="panel st-empty"><p class="st-big">No games ${filtered ? 'match these filters' : `in the last ${f.days} days`}</p>
        ${filtered ? `<button class="link" ${act('clear')}>Clear filters</button>` : '<p class="hint">Games show up here once someone finishes or leaves one.</p>'}</div>`;
      return;
    }
    node.innerHTML = `
      <section class="st-kpis" aria-label="Totals">
        ${kpi('Games played', fmt(s.played), filtered ? 'Matching the filters' : `In the last ${f.days} days`)}
        ${kpi('Finished', pct(s.finished, s.played), `${fmt(s.finished)} of ${fmt(s.played)}; the rest were left early`)}
        ${kpi('Average length', minutes(s.seconds), 'Minutes per game')}
        ${kpi('Players per game', s.players.toFixed(1), 'On average')}
        ${kpi('Countries', fmt(s.countries.length), s.countries[0] ? `Most from ${esc(countryName(s.countries[0][0]))}` : '')}
      </section>
      <div class="st-grid">
        <section class="panel st-card st-wide" aria-labelledby="st-daily">
          <div class="st-card-head"><h2 id="st-daily">Games per day</h2>
            <button class="btn btn-sm btn-ghost" ${act('table')} aria-pressed="${showTable}">${showTable ? 'Show chart' : 'Show table'}</button></div>
          ${showTable ? dailyTable(s) : columns(s.perDay.map((d) => ({
            value: d.played, label: shortDate.format(dateOf(d.date)),
            tip: `<b>${shortDate.format(dateOf(d.date))}</b> ${fmt(d.played)} ${d.played === 1 ? 'game' : 'games'}` +
              (d.games.length ? `<ul>${d.games.map(([g, n]) => `<li>${gameDot(g)}${title(g)} <b>${n}</b></li>`).join('')}</ul>` : ''),
          })), 'Games per day')}
        </section>
        <section class="panel st-card" aria-labelledby="st-bygame"><div class="st-card-head"><h2 id="st-bygame">By game</h2></div>${byGame(s)}</section>
        <section class="panel st-card" aria-labelledby="st-hours"><div class="st-card-head"><h2 id="st-hours">Time of day</h2><span class="hint">Your local time</span></div>
          ${columns(s.hours.map((n, h) => ({ value: n, label: `${h}`, tip: `<b>${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59</b> ${fmt(n)} ${n === 1 ? 'game' : 'games'}` })), 'Games by hour', 6)}</section>
        <section class="panel st-card" aria-labelledby="st-series"><div class="st-card-head"><h2 id="st-series">Series picked</h2><span class="hint">Games that included each</span></div>
          ${bars(s.series.map(([id, n]) => [seriesName(id), n]), s.played)}</section>
        <section class="panel st-card" aria-labelledby="st-where"><div class="st-card-head"><h2 id="st-where">Countries</h2></div>
          ${bars(s.countries.map(([c, n]) => [countryName(c), n]), s.played, 8)}
          <div class="st-card-head st-sub-head"><h2 id="st-devices">Devices</h2></div>
          ${bars(s.devices.map(([d, n]) => [title(d), n]), s.played)}</section>
        <section class="panel st-card st-wide" aria-labelledby="st-settings"><div class="st-card-head"><h2 id="st-settings">Settings</h2>
          <span class="hint">${f.game ? title(f.game) : 'Pick a game above to see just one'}</span></div>
          <div class="st-settings">${settingsView(s)}</div></section>
        <section class="panel st-card st-wide" aria-labelledby="st-list">
          <div class="st-card-head"><h2 id="st-list">Games</h2><span class="hint">${fmt(list.length)} ${list.length === 1 ? 'game' : 'games'}</span></div>
          ${gamesTable(list)}
        </section>
      </div>`;
    motion.stagger(node.querySelectorAll('.st-kpi, .st-card'), { step: 30, duration: motion.DURATION.quick });
  }

  const kpi = (label: string, value: string, sub: string) =>
    `<div class="panel st-kpi"><p class="label">${label}</p><p class="st-kpi-n">${value}</p><p class="hint">${sub}</p></div>`;
  const gameDot = (g: string) => `<span class="st-gdot ${GAMES.includes(g) ? g : ''}" aria-hidden="true"></span>`;

  /** A column chart: one bar per point, a light grid, a tooltip on hover or focus. */
  function columns(points: { value: number; label: string; tip: string }[], name: string, every = 0) {
    const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
    const step = every || Math.max(1, Math.ceil(points.length / 6));
    return `<div class="st-chart" data-tips="${esc(JSON.stringify(points.map((p) => p.tip)))}">
      <div class="st-plot">
        <div class="st-grid-lines" aria-hidden="true"><span data-v="${fmt(max)}"></span><span data-v="${fmt(max / 2)}"></span><span data-v="0"></span></div>
        <div class="st-cols" role="list" aria-label="${name}">${points.map((p, i) => `<button class="st-col" role="listitem" data-i="${i}"
          aria-label="${esc(p.label)}: ${p.value}"><span style="--h:${(p.value / max) * 100}%"></span></button>`).join('')}</div>
      </div>
      <div class="st-x" aria-hidden="true">${points.map((p, i) => `<span>${i % step === 0 || i === points.length - 1 ? esc(p.label) : ''}</span>`).join('')}</div>
      <div class="st-tip" role="status" hidden></div>
    </div>`;
  }

  function dailyTable(s: Summary) {
    const rows = [...s.perDay].reverse();
    return `<div class="st-table-wrap"><table class="st-table"><thead><tr><th scope="col">Date</th><th scope="col" class="num">Games</th><th scope="col">Which</th></tr></thead>
      <tbody>${rows.map((d) => `<tr><td>${shortDate.format(dateOf(d.date))}</td><td class="num">${d.played}</td>
        <td>${d.games.map(([g, n]) => `${title(g)} ${n}`).join(', ') || '<span class="hint">–</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /** Games side by side: each bar named, coloured in the game's colour as a hint only. */
  function byGame(s: Summary) {
    const top = Math.max(...s.byGame.map((r) => r.played));
    return `<ul class="st-bars">${s.byGame.map((r) => `<li>
      <span class="st-bar-name">${gameDot(r.game)}${title(r.game)}</span>
      <span class="st-bar ${r.game}"><span style="--w:${(r.played / top) * 100}%"></span></span>
      <b class="st-bar-n">${fmt(r.played)}</b>
      <span class="st-bar-sub hint">${pct(r.finished, r.played)} finished · ${minutes(r.seconds)} avg · ${r.players.toFixed(1)} players</span>
    </li>`).join('')}</ul>`;
  }

  /** Counts as named bars, biggest first; `limit` folds the rest into "Other". */
  function bars(items: [string, number][], whole: number, limit = 12) {
    if (!items.length) return '<p class="hint">Nothing yet.</p>';
    const shown = items.slice(0, limit);
    const rest = items.slice(limit).reduce((a, [, n]) => a + n, 0);
    if (rest) shown.push(['Other', rest]);
    const top = Math.max(...shown.map(([, n]) => n));
    return `<ul class="st-bars">${shown.map(([label, n]) => `<li>
      <span class="st-bar-name">${esc(label)}</span>
      <span class="st-bar"><span style="--w:${(n / top) * 100}%"></span></span>
      <b class="st-bar-n">${fmt(n)}</b><span class="st-bar-sub hint">${pct(n, whole)}</span></li>`).join('')}</ul>`;
  }

  function settingsView(s: Summary) {
    const games = Object.keys(s.settings).filter((g) => !f.game || g === f.game);
    if (!games.length) return '<p class="hint">Nothing yet.</p>';
    return games.map((g) => `<div class="st-setting">${f.game ? '' : `<p class="st-setting-game">${gameDot(g)}${title(g)}</p>`}
      ${Object.entries(s.settings[g]).map(([k, values]) => {
        const total = values.reduce((a, [, n]) => a + n, 0);
        return `<p class="label">${SETTING_NAMES[k] ?? k}</p>${bars(values.map(([v, n]) => [settingText(k, v), n]), total, 6)}`;
      }).join('')}</div>`).join('');
  }

  function gamesTable(list: Played[]) {
    const sorted = [...list].sort((a, b) => {
      const k = sort.key;
      const x = k === 'country' ? countryName(a.country) : a[k];
      const y = k === 'country' ? countryName(b.country) : b[k];
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
    const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
    page = Math.min(page, pages - 1);
    const rows = sorted.slice(page * PAGE, page * PAGE + PAGE);
    const head = (key: Sort['key'] | '', label: string, num = false) => key
      ? `<th scope="col" class="${num ? 'num' : ''}" aria-sort="${sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}">
          <button class="st-sort" ${act('sort', key)}>${label}<span aria-hidden="true">${sort.key === key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</span></button></th>`
      : `<th scope="col" class="${num ? 'num' : ''}">${label}</th>`;
    return `<div class="st-table-wrap"><table class="st-table">
      <thead><tr>${head('at', 'When')}${head('game', 'Game')}${head('players', 'Players', true)}${head('', 'Series')}${head('', 'Settings')}
        ${head('seconds', 'Length', true)}${head('', 'Result')}${head('', 'Device')}${head('country', 'Country')}</tr></thead>
      <tbody>${rows.map((p) => `<tr>
        <td class="st-when">${when.format(new Date(p.at * 1000))}</td>
        <td>${gameDot(p.game)}${title(p.game)}</td>
        <td class="num">${p.players}</td>
        <td>${p.series.map((x) => esc(seriesName(x))).join(', ')}</td>
        <td>${esc(settingsLine(p.settings))}</td>
        <td class="num">${minutes(p.seconds)}</td>
        <td>${p.finished ? 'Finished' : '<span class="hint">Left early</span>'}</td>
        <td>${title(p.device)}</td>
        <td>${esc(countryName(p.country))}</td></tr>`).join('')}</tbody></table></div>
      ${pages > 1 ? `<div class="st-pager"><button class="btn btn-sm" ${act('page', String(page - 1))} ${page ? '' : 'disabled'}>Previous</button>
        <span class="hint">${page * PAGE + 1}–${Math.min(sorted.length, page * PAGE + PAGE)} of ${fmt(sorted.length)}</span>
        <button class="btn btn-sm" ${act('page', String(page + 1))} ${page < pages - 1 ? '' : 'disabled'}>Next</button></div>` : ''}`;
  }

  // ---------- chart tooltips ----------

  function tip(col: HTMLElement | null) {
    root.querySelectorAll('.st-tip').forEach((t) => { if (!col || !t.parentElement!.contains(col)) (t as HTMLElement).hidden = true; });
    root.querySelectorAll('.st-col.is-on').forEach((c) => c !== col && c.classList.remove('is-on'));
    if (!col) return;
    const chart = col.closest<HTMLElement>('.st-chart')!;
    const box = chart.querySelector<HTMLElement>('.st-tip')!;
    const tips: string[] = JSON.parse(chart.dataset.tips!);
    box.innerHTML = tips[Number(col.dataset.i)];
    box.hidden = false;
    col.classList.add('is-on');
    const c = chart.getBoundingClientRect();
    const r = col.getBoundingClientRect();
    const left = Math.min(Math.max(0, r.left - c.left + r.width / 2 - box.offsetWidth / 2), c.width - box.offsetWidth);
    box.style.left = `${left}px`;
  }

  // ---------- input ----------

  root.addEventListener('submit', (e) => {
    e.preventDefault();
    const pass = el<HTMLInputElement>('#st-pass')!.value;
    if (!pass) { el('#st-error')!.textContent = 'Type the password first.'; return; }
    void load(encode(pass));
  });
  root.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-do]');
    if (!button || button.disabled) return;
    const { do: action, value = '' } = button.dataset;
    switch (action) {
      case 'range': f = { ...f, days: Number(value) }; page = 0; return dashboard();
      case 'refresh': return void load();
      case 'signout':
        sessionStorage.removeItem(AUTH);
        auth = '';
        data = null;
        return signIn();
      case 'clear': f = { ...NO_FILTERS, days: f.days }; page = 0; return dashboard();
      case 'table': showTable = !showTable; return body();
      case 'sort':
        sort = sort.key === value ? { key: sort.key, dir: sort.dir === 1 ? -1 : 1 } : { key: value as Sort['key'], dir: value === 'at' || value === 'players' || value === 'seconds' ? -1 : 1 };
        page = 0;
        return body();
      case 'page': page = Math.max(0, Number(value)); body(); return el('#st-list')?.scrollIntoView({ block: 'start' });
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    const key = { 'st-game': 'game', 'st-result': 'result', 'st-device': 'device', 'st-country': 'country' }[t.id] as keyof Filters | undefined;
    if (!key) return;
    f = { ...f, [key]: t.value };
    page = 0;
    body();
  });
  let typing = 0;
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'st-search') return;
    clearTimeout(typing);
    typing = window.setTimeout(() => { f = { ...f, search: t.value.slice(0, 60) }; page = 0; body(); }, 150);
  });
  root.addEventListener('pointerover', (e) => tip((e.target as Element).closest<HTMLElement>('.st-col')));
  root.addEventListener('pointerleave', () => tip(null));
  root.addEventListener('focusin', (e) => tip((e.target as Element).closest<HTMLElement>('.st-col')));
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') tip(null); });

  if (auth) {
    root.innerHTML = '<main class="stats room st-signin"><p class="hint">Loading stats…</p></main>';
    void load();
  } else signIn();
}
