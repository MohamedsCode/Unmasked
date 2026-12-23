import { getCategories, lookupCharacter } from '../categories';
import { pool, type View } from '../trace/rules';
import { portraitInner } from './grid';
import * as kit from './kit';
import { esc } from './util';

/** Smallest board the size slider allows (or the whole pool, if smaller). */
export const MIN_SIZE = 24;
export const nameOf = (key: string) => esc(lookupCharacter(key)?.name ?? '');
export const portrait = (key: string) => portraitInner(lookupCharacter(key)!);
const players = (v: View) => v.players.filter(p => p.id !== v.giver);
const names = (v: View, id: string) => esc(v.players.find(p => p.id === id)!.name);
export const host = (v: View) => v.me === v.players[0].id;
export const giver = (v: View) => v.me === v.giver;
export const missed = (v: View) => v.players.some(p => p.id === v.me && p.missed);
export const turn = (v: View) => v.clues.length + Number(v.phase === 'clue');
const roleMenu = (v: View) => kit.selectField('giver', v.phase === 'result' ? 'Next clue giver' : 'Clue giver',
  v.players.map(p => ({ value: p.id, label: p.name, selected: p.id === v.giver })), host(v), v.phase === 'lobby');
/** Wires a kit control to the click handler in trace.ts: data-do, plus data-value. */
export const act: kit.Act = (action, value) => `data-do="${action}"${value ? ` data-value="${esc(value)}"` : ''}`;

export function roster(v: View, lobby = false) {
  const guesses = players(v);
  const people = lobby ? v.players : guesses;
  return `<div class="tr-kicker"><span>Players</span><span>${lobby ? v.players.length + ' / 5' :
    guesses.filter(p => p.missed).length + ' / ' + guesses.length + ' guessed'}</span></div>
    <div class="tr-people">${people.map(p => {
      const wrong = !lobby && p.missed;
      const status = p.away ? 'Reconnecting' : lobby ? (p.id === v.giver ? 'Clue giver' : 'Guesser') :
        wrong ? 'Incorrect' : v.phase === 'guess' ? 'Thinking' : 'Waiting';
      return `<div class="tr-person ${wrong ? 'miss' : ''}" title="${esc(p.name)} · ${status}">
        <strong>${esc(p.name)}${p.id === v.me ? ' (you)' : ''}</strong>
        ${lobby && p === v.players[0] ? '<small>Host</small>' : ''}
        ${p.score ? `<b title="Wins">${p.score}</b>` : ''}
        <span class="tr-status">${wrong ? '<i aria-label="Incorrect">×</i>' : ''}
        ${wrong && !p.away ? '' : `<span>${status}</span>`}</span></div>`;
    }).join('')}</div>`;
}

export function lobby(v: View) {
  const max = pool(v.series).length - 1;
  const size = Math.min(max, v.size);
  const chosen = getCategories(v.series);
  const slider = kit.slider({ id: 'size', label: 'Board size', value: size, min: Math.min(MIN_SIZE, max), max, editable: host(v) });
  const ready = v.players.length >= 2 && !v.players.some(p => p.away);
  const setup = host(v)
    ? kit.categoryPicker(v.series, act, c => v.series.length === 1 && v.series.includes(c.id)) +
      kit.startControls(slider, kit.BOARD_NOTE, kit.startButton(act('start'), ready))
    : `<div class="lobby-summary">${kit.categorySummary(chosen)}
        <div class="lobby-block">${slider}<p class="hint">${kit.BOARD_NOTE}</p></div>
      </div>${kit.waitingFor(v.players[0].name)}`;
  const seats = v.players.map((p, i): kit.Seat => ({
    name: p.name, online: !p.away,
    role: (i === 0 ? 'Host' : 'Player') + (p.id === v.me ? ' (you)' : ''),
    status: p.away ? 'Reconnecting…' : p.id === v.giver ? 'Clue giver' : 'Guesser',
  }));
  const extra = `<div class="lobby-extra">${roleMenu(v)}<button class="link" data-do="rules">How to play</button></div>`;
  return kit.lobbyLayout({
    game: 'trace', act, selected: chosen.length, setup,
    info: kit.invite(v.code, act) + kit.seats(seats, 5, 'Waiting for players…', extra),
  });
}

function clueRow(c: View['clues'][number], index: number) {
  return `<div class="tr-clue">${portrait(c.key)}<div><small>Clue ${index + 1} · ${c.direction}</small><strong>${nameOf(c.key)}</strong></div></div>`;
}
export function historyRows(v: View) {
  return v.clues.map(clueRow).reverse().join('');
}
/** The newest clue, big, in its own panel so nobody misses it. Empty before the first clue. */
export function latest(v: View) {
  const last = v.clues.at(-1);
  if (!last) return '';
  return `<div class="tr-kicker"><span>Latest clue</span><span>Clue ${v.clues.length}</span></div>
    <div class="tr-latest-card">${portrait(last.key)}<div><small>${last.direction}</small><strong>${nameOf(last.key)}</strong></div></div>`;
}
export function info(v: View) {
  const label = giver(v) ? 'You give the clues' : names(v,v.giver) + (v.players.find(p => p.id === v.giver)?.away ? ' is reconnecting' : ' gives the clues');
  return `<div class="tr-kicker">${label} ${v.clues.length ? '<button class="link" data-do="history">Clues (' + v.clues.length + ')</button>' : ''}</div>
    ${giver(v) && v.answer ? `<div class="tr-clue tr-secret">${portrait(v.answer)}<div><small>Your secret</small><strong>${nameOf(v.answer)}</strong></div></div>` : ''}
    <div class="tr-roster">${roster(v)}</div>`;
}
export function result(v: View) {
  return `<section class="tr-result panel">
    <p class="tr-kicker">${v.players.length === 2 ? 'Solved' : 'Round over'} in ${v.clues.length} clue${v.clues.length === 1 ? '' : 's'}</p>
    <h1>${names(v,v.winner)} wins</h1>
    ${portrait(v.answer)}
    <h2>${nameOf(v.answer)}</h2><p class="muted">${esc(lookupCharacter(v.answer)!.category.name)}</p>
    <button class="link" data-do="history">View clues</button>
    <div class="tr-scores">${v.players.map(p => `<span>${esc(p.name)} <b>${p.score}</b></span>`).join('')}</div>
    <div class="tr-next">${roleMenu(v)}</div>
    ${host(v) ? '<button class="btn btn-primary btn-wide" data-do="start">Play again</button><button class="btn btn-ghost btn-wide" data-do="lobby">Back to lobby</button>' :
      '<p class="tr-help">Waiting for the host to start another round.</p>'}
  </section>`;
}
