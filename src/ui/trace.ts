import './trace.css';
import { getCategories, lookupCharacter } from '../categories';
import { toggleMark } from '../game/marks';
import { Client } from '../trace/client';
import { pool, type Command, type View } from '../trace/rules';
import { setBackdrop } from './backdrop';
import { fillGrid } from './grid';
import { renderHome } from './home';
import { giver, historyRows, host, info, lobby, missed, nameOf, portrait, result, roster, turn } from './tracePanels';
import { esc } from './util';

type Direction = Command['direction'];
const noteKey = 'trace:notes';
/** The board size slider catches on multiples of this. */
const SNAP = 12;
const primary = (action: string, text: string, disabled = false) =>
  `<button class="btn btn-primary" data-do="${action}" ${disabled ? 'disabled' : ''}>${text}</button>`;

export function trace(root: HTMLElement) {
  let v: View;
  let chosen = '', mode = '', layout = '', gridKey = '', direction: Direction;
  let guessing = false, inspect = false;
  let searchText = '', filter = '', pickerScroll = 0;
  let submitting = false;
  let dragging = false, holding = 0;
  const caught = new Set<number>();
  let notes = new Set<string>();
  const cards = new Map<string, HTMLButtonElement>();
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const client = new Client(update, message => {
    const error = root.querySelector('.tr-error');
    if (error) error.textContent = message;
  }, home);

  function home(message = '') {
    guessing = inspect = false;
    mode = layout = gridKey = '';
    sessionStorage.removeItem(noteKey);
    setBackdrop();
    history.replaceState(null, '', '?game=trace' + (location.search.includes('join=') ? '&join=' +
      encodeURIComponent(new URLSearchParams(location.search).get('join') ?? '') : ''));
    function enter(name: string, code?: string) {
      root.querySelectorAll<HTMLButtonElement>('form button').forEach(btn => btn.disabled = true);
      el(code ? 'button[type=submit]' : '[data-act=create]').textContent = code ? 'Joining…' : 'Creating…';
      client.enter(name, code);
    }
    renderHome(root, {
      create: name => enter(name),
      join: (name, code) => {
        history.replaceState(null, '', '?game=trace&join=' + code);
        enter(name, code);
      },
    }, message, true);
  }

  function update(next: View) {
    const newRound = !layout || next.round !== v.round;
    const sameClue = !newRound && next.clues.length === v.clues.length && next.answer === v.answer &&
      next.players.find(p => p.id === next.giver)?.away === v.players.find(p => p.id === v.giver)?.away;
    const newMiss = !newRound && next.misses.length > v.misses.length;
    v = next;
    setBackdrop(v.series);
    if (newRound) {
      notes = new Set();
      try {
        const saved = JSON.parse(sessionStorage.getItem(noteKey) ?? 'null');
        if (saved?.id === v.me + v.round) notes = new Set(saved.keys);
      } catch { sessionStorage.removeItem(noteKey); }
    }
    const step = [v.round, v.phase, v.clues.length, missed(v)].join('/');
    const stepChanged = mode !== step;
    if (stepChanged) {
      chosen = '';
      direction = undefined;
      guessing = inspect = false;
      searchText = filter = '';
      pickerScroll = 0;
      if (v.misses.length && missed(v)) {
        const key = v.misses.at(-1)!;
        if (newMiss || !sessionStorage.getItem(noteKey)) notes.add(key);
        save();
      }
      mode = step;
    }
    const nextLayout = v.phase === 'lobby' || v.phase === 'result' ? v.phase : 'board';
    const changedLayout = nextLayout !== layout;
    if (changedLayout) {
      layout = nextLayout;
      history.replaceState(null, '', '?game=trace');
      gridKey = '';
      cards.clear();
      root.innerHTML = `<main class="trace tr">
        <header><strong>trace<span>.</span></strong><b id="round-label"></b>
        ${layout === 'board' ? '<button class="btn btn-ghost" data-do="room">Room</button>' : ''}
        <button class="btn btn-ghost" data-do="leave">Leave</button></header>
        <div class="tr-error" role="alert"></div>
        <div id="trace-content">${layout === 'board' ? `<div class="tr-play">
          <aside class="panel"><div id="info" aria-live="polite"></div><div id="actions"></div></aside>
          <section><div id="tools"></div><div class="grid" role="group" aria-label="Characters"></div></section>
        </div>` : ''}</div>
        <dialog class="tr-dialog"></dialog>
      </main>`;
      window.scrollTo(0,0);
    }
    el('#round-label').textContent = layout === 'board' ? (v.phase === 'pick' ? (giver(v) ? 'Pick a secret' : 'Get ready') : 'Turn ' + turn(v)) : '';
    if (layout !== 'board') {
      const focused = document.activeElement as HTMLElement;
      const selector = focused.id === 'size' || focused.id === 'giver' ? '#' + focused.id :
        focused.dataset.value ? '[data-value="' + CSS.escape(focused.dataset.value) + '"]' : '';
      // Mid-drag, keep the value the host is sliding to rather than the last one sent.
      const editing = focused.id === 'size' && dragging && (focused as HTMLInputElement).value;
      el('#trace-content').innerHTML = layout === 'lobby' ? lobby(v) : result(v);
      if (!changedLayout && selector) {
        if (editing && el('#size')) {
          el<HTMLInputElement>('#size').value = editing;
          onSize(el<HTMLInputElement>('#size'));
        }
        el(selector)?.focus({ preventScroll: true });
      }
      if (layout === 'result' && changedLayout) {
        el('h1').tabIndex = -1;
        el('h1').focus({ preventScroll: true });
      }
      return;
    }
    // A status update must not restart the clue animation or reset an active selection.
    if (sameClue && !changedLayout) {
      el('.tr-roster').innerHTML = roster(v);
      if (!stepChanged) return;
    } else el('#info').innerHTML = info(v);
    const dialog = el<HTMLDialogElement>('dialog');
    if (dialog.open && dialog.querySelector('.tr-history')) el('.tr-history').innerHTML = historyRows(v);
    board();
  }
  function save() {
    sessionStorage.setItem(noteKey, JSON.stringify({ id: v.me + v.round, keys: [...notes] }));
  }
  const pickingClue = () => giver(v) && v.phase === 'clue';
  function board() {
    const picker = pickingClue() && !inspect;
    const key = picker ? 'clue' + v.clues.length : 'board';
    if (gridKey !== key) {
      gridKey = key;
      cards.clear();
      const used = new Set([v.answer, ...v.clues.map(c => c.key)]);
      const available = pool(v.series).filter(k => !used.has(k));
      const onBoard = new Set(v.board);
      const ids = picker ? [...available.filter(k => !onBoard.has(k)), ...available.filter(k => onBoard.has(k))] : v.board;
      el('#tools').innerHTML = picker ? `<div class="tr-filter">
        <input class="field" type="search" placeholder="Search characters" aria-label="Search characters">
        <select class="field" aria-label="Filter series"><option value="">All series</option>
        ${getCategories(v.series).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
        </div><p class="tr-help" id="count"></p>` : '<p id="count" class="tr-help"></p>';
      if (picker) {
        el<HTMLInputElement>('#tools input').value = searchText;
        el<HTMLSelectElement>('#tools select').value = filter;
      }
      fillGrid(el('.grid'), cards, ids);
      if (giver(v)) window.scrollTo(0,0);
    }
    const search = searchText.trim().toLowerCase();
    const series = filter;
    let count = 0;
    for (const [id, card] of cards) {
      const c = lookupCharacter(id)!;
      card.hidden = !!(picker && ((search && !c.name.toLowerCase().includes(search)) || (series && c.category.id !== series)));
      if (!card.hidden) count++;
      const out = !giver(v) && notes.has(id) && chosen !== id;
      card.classList.toggle('is-out', out);
      card.classList.toggle('is-picked', chosen === id);
      card.classList.toggle('tr-missed', !giver(v) && v.misses.includes(id));
      card.setAttribute('aria-pressed', String(guessing || giver(v) ? chosen === id : out));
      card.disabled = giver(v) ? !picker && v.phase !== 'pick' : guessing && v.misses.includes(id);
      card.title = v.misses.includes(id) ? c.name + ' · Already guessed' : c.name;
      card.setAttribute('aria-label', card.title);
    }
    root.querySelectorAll<HTMLElement>('.grid-group').forEach(h => {
      let next = h.nextElementSibling;
      while (next?.matches('.card[hidden]')) next = next.nextElementSibling;
      h.hidden = !next?.matches('.card');
    });
    el('.grid').classList.toggle('tr-selecting', guessing);
    el('#count').textContent = picker ? (count ? 'Choose a clue character. Faces outside the board appear first.' : 'No matching characters. Try another name or series.') :
      giver(v) ? (v.phase === 'pick' ? 'Choose the character everyone will try to guess.' : 'The players’ board') :
      guessing ? 'Selecting a guess · You can change it before confirming.' :
      (v.board.length - notes.size) + ' remaining · Tap to rule out. Tap again to restore.';
    const markup = actions();
    const bar = el('#actions');
    if (bar.dataset.markup !== markup) {
      bar.innerHTML = markup;
      bar.dataset.markup = markup;
    }
  }

  function actions() {
    const preview = chosen ? `<div class="tr-clue">${portrait(chosen)}<strong>${nameOf(chosen)}</strong></div>` : '';
    if (giver(v)) {
      if (v.phase === 'pick') return preview + primary('lock', chosen ? 'Lock in secret' : 'Pick a secret character', !chosen);
      if (v.phase === 'guess') return '<p>Waiting for guesses…</p>';
      if (inspect) return primary('inspect', 'Back to clue picker');
      return `<button class="link" data-do="inspect">View board</button>
        ${preview || '<p>Pick a clue character</p>'}
        <div class="tr-directions">${['Similar to','Different from'].map(d =>
          `<button class="btn" data-do="direction" aria-pressed="${direction === d}" data-value="${d}">${d}</button>`).join('')}</div>
        ${primary('clue', chosen && !direction ? 'Choose how they compare' : 'Send clue',!chosen || !direction)}`;
    }
    if (v.phase === 'pick') return '<p>The clue giver is picking a secret character. Take a look at the board.</p>';
    if (missed(v)) return `<p>${nameOf(v.misses.at(-1)!)} was incorrect. ${v.phase === 'clue' ? 'Waiting for the next clue…' : 'Waiting for others…'}</p>`;
    if (v.phase === 'clue') return '<p>Waiting for the first clue…</p>';
    if (!guessing) return '<p class="tr-help">Your marks are private. One guess per clue.</p>' + primary('select','Make a guess');
    return `${preview}<div class="tr-confirm"><button class="btn btn-ghost" data-do="cancel">Cancel</button>
      ${primary('guess',chosen ? 'Confirm guess' : 'Pick a character', !chosen)}</div>`;
  }

  function modal(content: string, closeText = 'Close') {
    const dialog = el<HTMLDialogElement>('dialog');
    dialog.innerHTML = content + '<button class="btn btn-wide" data-do="close">' + closeText + '</button>';
    dialog.setAttribute('aria-label', dialog.querySelector('h2')?.textContent ?? 'Room details');
    if (!dialog.open) dialog.showModal();
    if (closeText === 'Cancel') el('[data-do=close]').focus();
  }

  root.addEventListener('error', e => {
    if (e.target instanceof HTMLImageElement) e.target.remove();
  }, true);
  // Board size slider: while dragging, the thumb catches on multiples of 12 when it comes near one.
  // Each mark catches once per drag, so sliding back to a nearby value is never fought.
  root.addEventListener('pointerdown', e => {
    if ((e.target as Element).id !== 'size') return;
    dragging = true;
    holding = 0;
    caught.clear();
  });
  const release = () => { dragging = false; };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  function onSize(field: HTMLInputElement) {
    const min = +field.min, max = +field.max;
    let n = +field.value;
    if (dragging) {
      // Near = within ~8px of the mark, but at least 2 and at most 3 values.
      const near = Math.min(3, Math.max(2, Math.round(8 * (max - min) / (field.clientWidth || 1))));
      const mark = Math.round(n / SNAP) * SNAP;
      const inZone = Math.abs(n - mark) <= near && mark >= min && mark <= max;
      if (holding && (!inZone || mark !== holding)) holding = 0;
      if (inZone && !caught.has(mark)) {
        caught.add(mark);
        holding = mark;
      }
      if (holding) n = holding;
      field.value = String(n);
    }
    field.style.setProperty('--pct', (max > min ? (n - min) / (max - min) * 100 : 100) + '%');
    el('#size-value').textContent = String(n);
  }
  root.addEventListener('input', e => {
    if ((e.target as Element).id === 'size') onSize(e.target as HTMLInputElement);
    if ((e.target as Element).closest('#tools')) {
      searchText = el<HTMLInputElement>('#tools input').value;
      filter = el<HTMLSelectElement>('#tools select').value;
      board();
    }
  });
  root.addEventListener('change', e => {
    const field = e.target as HTMLInputElement;
    if (field.id === 'giver') void client.send({ action: 'giver', value: field.value });
    if (field.id === 'size' && +field.value !== v.size) void client.send({ action: 'size', value: field.value });
  });
  window.addEventListener('keydown', e => {
    if (!layout || el<HTMLDialogElement>('dialog').open || submitting) return;
    if (e.key === 'Escape' && guessing) {
      guessing = false;
      chosen = '';
      board();
      el('[data-do=select]').focus({ preventScroll: true });
    }
  });
  root.addEventListener('click', async e => {
    const button = (e.target as Element).closest('button');
    if (!button || button.disabled || !layout) return;
    if (submitting && button.closest('.grid, #actions')) return;
    const { id, do: action, value } = button.dataset;
    if (id) {
      if (giver(v) || guessing) chosen = id;
      else { toggleMark(notes,id); save(); }
      board();
      if (e.detail === 0 && chosen) el('#actions .btn:not(:disabled):not(.btn-ghost)')?.focus();
      return;
    }
    switch (action) {
      case 'copy': {
        const url = location.origin + location.pathname + '?game=trace&join=' + v.code;
        try {
          await navigator.clipboard.writeText(url);
          const old = button.textContent;
          button.textContent = 'Copied';
          setTimeout(() => button.textContent = old, 1400);
        } catch { modal(`<p>${esc(url)}</p>`); }
        return;
      }
      case 'room': return modal(`<h2>Room ${v.code}</h2>
        <button class="btn btn-wide" data-do="rules">How to play</button>
        ${host(v) ? '<button class="btn btn-wide" data-do="reset">Back to lobby</button>' : ''}`);
      case 'rules': return modal(`<h2>How to play</h2>
        <p>The clue giver locks in a secret character. Each turn they choose another character and say how the two compare.</p>
        <p>“Similar to Gojo” could mean white hair, a shared power or even a job. Decide which detail matters.</p>
        <p>Tap faces to rule them out privately. To submit your one guess this turn, choose <strong>Make a guess</strong>, pick a face and confirm.</p>
        <p>A red × means a wrong guess. If everyone misses, the next clue follows. The first correct guess wins.</p>`);
      case 'reset': return modal('<h2>End this round?</h2><p>Everyone will return to the lobby. No points will be awarded. Previous scores stay.</p><button class="btn btn-wide" data-do="abort">End round</button>', 'Cancel');
      case 'abort': return client.send({ action: 'lobby' });
      case 'history': return modal(`<h2>Clue history</h2><div class="tr-history">${historyRows(v)}</div>`);
      case 'close': return el<HTMLDialogElement>('dialog').close();
      case 'leave': return modal(`<h2>Leave this room?</h2>
        ${layout === 'board' && (giver(v) || v.players.length === 2) ? '<p>This ends the round for everyone.</p>' : ''}
        <button class="btn btn-wide" data-do="exit">Leave room</button>`, 'Cancel');
      case 'exit': return client.send({ action: 'leave' });
      case 'inspect':
        if (!inspect) pickerScroll = window.scrollY;
        inspect = !inspect;
        board();
        if (!inspect) window.scrollTo(0,pickerScroll);
        return;
      case 'select': case 'cancel': guessing = action === 'select'; chosen = ''; break;
      case 'direction': direction = value as Direction; break;
      case 'lock': case 'clue': case 'guess':
        if (client.busy) return;
        submitting = true;
        button.disabled = true;
        button.textContent = 'Sending…';
        await client.send({ action, value: chosen, direction });
        submitting = false;
        if (button.isConnected) {
          delete el('#actions').dataset.markup;
          board();
        }
        return;
      case 'start': case 'category': case 'lobby': return client.send({ action, value });
      default: return;
    }
    board();
    if (e.detail === 0) {
      if (action === 'select') el('.card:not(:disabled):not([hidden])')?.focus();
      if (action === 'cancel') el('[data-do=select]')?.focus();
      if (action === 'direction') el('[data-do=direction][aria-pressed=true]')?.focus();
    }
  });
  if (!location.search.includes('join=') && client.resume()) {
    root.innerHTML = '<main class="home"><p class="tr-error">Reconnecting…</p></main>';
  } else home();
}
