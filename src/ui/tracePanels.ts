import { categories, categoryPoster, lookupCharacter } from '../categories';
import { pool, type View } from '../trace/rules';
import { portraitInner } from './grid';
import { esc } from './util';

export const nameOf = (key: string) => esc(lookupCharacter(key)?.name ?? '');
export const portrait = (key: string) => portraitInner(lookupCharacter(key)!);
const players = (v: View) => v.players.filter(p => p.id !== v.giver);
const names = (v: View, id: string) => esc(v.players.find(p => p.id === id)!.name);
export const host = (v: View) => v.me === v.players[0].id;
export const giver = (v: View) => v.me === v.giver;
export const missed = (v: View) => v.players.some(p => p.id === v.me && p.missed);
export const turn = (v: View) => v.clues.length + Number(v.phase === 'clue');
const roleMenu = (v: View) => `<label class="tr-role">${v.phase === 'result' ? 'Next clue giver' : 'Clue giver'}
  <select class="field" id="giver" ${host(v) ? '' : 'disabled'}>${v.players.map(p =>
    `<option value="${p.id}" ${p.id === v.giver ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;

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
  const presets = [12,24,36,50].filter(n => n <= max);
  if (max < 50 && !presets.includes(max)) presets.push(max);
  const waiting = v.players.length < 2 ? 'Invite a friend to start.' :
    v.players.some(p => p.away) ? 'Waiting for players to reconnect…' : '';
  const disabled = host(v) ? '' : 'disabled';
  return `<section class="tr-lobby">
    <div class="panel">
      <div class="tr-kicker">Lobby code</div>
      <div class="tr-code">${v.code}</div>
      <button data-do="copy" class="btn btn-wide">Copy invite link</button>
      ${roster(v, true)}${roleMenu(v)}
      <p class="tr-help">${giver(v) ? 'You’ll pick a secret character, then give clues using other characters.' : 'You’ll get one guess per clue. The first correct guess wins.'}</p>
      <button class="link" data-do="rules">How to play</button>
    </div>
    <div class="panel">
      <div class="tr-kicker">Series <span>${v.series.length} selected</span></div>
      <div class="tr-series">${categories.map(c => `<button class="toggle" data-do="category" data-value="${c.id}"
        aria-pressed="${v.series.includes(c.id)}" ${disabled || (v.series.length === 1 && v.series.includes(c.id) ? 'disabled title="Select another series first"' : '')}>
        <img alt="" src="${esc(categoryPoster(c) ?? '')}" class="toggle-poster">
        <span class="toggle-copy">${esc(c.name)}<small>${c.characters.length} characters</small></span>
      </button>`).join('')}</div>
      <div class="tr-kicker">Board size <span>${size} characters</span></div>
      ${host(v) ? `<div class="tr-sizes">${presets.map(n => `<button class="btn" data-do="size" data-value="${n}"
        aria-pressed="${size === n}">${n}</button>`).join('')}
        <label class="tr-custom">Custom<input class="field" type="number" inputmode="numeric" aria-label="Custom board size" min="2" max="${max}" value="${size}" id="custom"></label>
      </div>` : ''}
      ${size === max ? '<p class="tr-help">One character is reserved for clues.</p>' : ''}
      ${host(v) ? `${waiting ? '<p class="tr-help">' + waiting + '</p>' : ''}<button class="btn btn-primary btn-wide" data-do="start" ${waiting ? 'disabled' : ''}>Start game</button>` :
      `<p class="tr-help">Waiting for ${names(v,v.players[0].id)} to start.</p>`}
    </div>
  </section>`;
}

function clueRow(c: View['clues'][number], index: number) {
  return `<div class="tr-clue">${portrait(c.key)}<div><small>Clue ${index + 1} · ${c.direction}</small><strong>${nameOf(c.key)}</strong></div></div>`;
}
export function historyRows(v: View) {
  return v.clues.map(clueRow).reverse().join('');
}
export function info(v: View) {
  const last = v.clues.at(-1);
  const label = giver(v) ? 'You give the clues' : names(v,v.giver) + (v.players.find(p => p.id === v.giver)?.away ? ' is reconnecting' : ' gives the clues');
  return `<div class="tr-kicker">${label} ${v.clues.length ? '<button class="link" data-do="history">Clues (' + v.clues.length + ')</button>' : ''}</div>
    ${last ? clueRow(last,v.clues.length-1) : ''}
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
    ${roleMenu(v)}
    ${host(v) ? '<button class="btn btn-primary btn-wide" data-do="start">Play again</button><button class="btn btn-ghost btn-wide" data-do="lobby">Back to lobby</button>' :
      '<p class="tr-help">Waiting for the host to start another round.</p>'}
  </section>`;
}
