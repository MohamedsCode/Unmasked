import { describe, it, expect } from 'vitest';
import { apply, create, expire, pool, view, type Command, type Room } from './rules';
import { serve, type Store } from './service';

function setup(n: number) {
  const tokens = Array.from({ length: 6 }, () => crypto.randomUUID());
  const r = create({ action: 'create', token: tokens[0], name: 'Host', code: 'ABCD' }, 0);
  const command = (i: number, action: Command['action'], value?: string): Command => ({
    code: r.code, token: tokens[i], action, value, name: 'Player ' + i,
    round: r.round, turn: r.clues.length, direction: 'Similar to',
  });
  const send = (i: number, action: Command['action'], value?: string) => apply(r, command(i, action, value), 0);
  for (let i = 1; i < n; i++) send(i, 'join');
  const clue = () => pool(r.series).find(k => !r.board.includes(k) && !r.clues.some(c => c.key === k))!;
  function start() {
    send(0, 'start');
    send(0, 'lock', r.board[0]);
    send(0, 'clue', clue());
  }
  return { r, tokens, send, command, clue, start };
}

describe('Trace', () => {
  it('allows only the host to end a round and keeps every seat and previous score', () => {
    const { r, send, start } = setup(3);
    start();
    send(2, 'guess', r.answer);
    send(0, 'start');
    send(1, 'lock', r.board[0]);
    expect(() => send(1, 'lobby')).toThrow();
    send(0, 'lobby');
    expect(r.phase).toBe('lobby');
    expect(r.players).toHaveLength(3);
    expect(r.players[2].score).toBe(1);
    expect(r.answer).toBe('');
    expect(r.clues).toEqual([]);
  });
  it.each([2,3,4,5])('handles a full turn and rematch with %i players', n => {
    const { r, send, clue, start } = setup(n);
    start();
    for (let i = 1; i < n; i++) {
      expect(r.phase).toBe('guess');
      send(i, 'guess', r.board[1]);
      expect(() => send(i, 'guess', r.answer)).toThrow();
    }
    expect(r.phase).toBe('clue');
    expect(() => send(0, 'clue', r.clues[0].key)).toThrow();
    expect(() => send(0, 'clue', r.answer)).toThrow();
    send(0, 'clue', clue());
    expect(() => send(1, 'guess', r.board[1])).toThrow();
    send(1, 'guess', r.answer);
    expect(r.phase).toBe('result');
    expect(r.giver).toBe(r.players[1].id);
    send(0, 'start');
    expect(r.players[1].score).toBe(1);
    expect(r.players[1].misses).toEqual([]);
    expect(r.answer).toBe('');
    expect(r.clues).toEqual([]);
  });

  it('prevents stolen roles, early guesses, extra seats and mid-round joins', () => {
    const { r, send } = setup(5);
    expect(() => send(5,'join')).toThrow(/full/);
    send(4,'leave');
    expect(() => send(1,'start')).toThrow();
    send(0,'start');
    expect(() => send(1,'lock',r.board[0])).toThrow();
    send(0,'lock',r.board[0]);
    expect(() => send(1,'guess',r.answer)).toThrow();
    expect(() => send(5,'join')).toThrow(/progress/);
  });

  it('never exposes a guest giver’s answer, other guesses or seat tokens to the competing host', () => {
    const { r, tokens, send, clue } = setup(4);
    send(0,'giver',r.players[1].id);
    send(0,'start');
    send(1,'lock',r.board[0]);
    send(1,'clue',clue());
    send(2,'guess',r.board[1]);
    const snapshot = view(r,tokens[0],0);
    expect(snapshot.answer).toBe('');
    expect(snapshot.misses).toEqual([]);
    expect(snapshot.players[2].missed).toBe(true);
    expect(Object.keys(snapshot.players[2]).sort()).toEqual(['away','id','missed','name','score']);
    for (const token of tokens) expect(JSON.stringify(snapshot)).not.toContain(token);
    expect(view(r,tokens[1],0).answer).toBe(r.answer);
    expect(view(r,tokens[2],0).misses).toEqual([r.board[1]]);
  });

  it('restores a seat before expiry and advances past an expired guesser', () => {
    const { r, send, start, command } = setup(3);
    start();
    send(1,'guess',r.board[1]);
    expire(r,29000);
    expect(r.players).toHaveLength(3);
    apply(r,command(0,'sync'),29000);
    apply(r,command(1,'sync'),29000);
    expire(r,30001);
    expect(r.phase).toBe('clue');
    expect(r.players).toHaveLength(2);
    expect(() => send(2,'sync')).toThrow();
  });

  it('transfers host control and resets a round when the giver disconnects', () => {
    const { r, start, command } = setup(4);
    start();
    const next = r.players[1].id;
    for (const i of [1,2,3]) apply(r,command(i,'sync'),19000);
    expire(r,30001);
    expect(r.phase).toBe('lobby');
    expect(r.players[0].id).toBe(next);
    expect(r.giver).toBe(next);
    expect(r.players.every(p => !p.score)).toBe(true);
  });

  it('commits only one simultaneous win and ignores a stale request', async () => {
    const { r, command, start } = setup(3);
    start();
    r.players.forEach(p => p.seen = Date.now());
    let raw = JSON.stringify(r);
    const store: Store = {
      read: async () => raw,
      async swap(_, before, next) {
        if (before !== raw) return false;
        raw = next!;
        return true;
      },
    };
    const guess = (i: number) => serve(new Request('http://localhost/api/trace', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(command(i, 'guess', r.answer)),
    }), store);
    const responses = await Promise.all([guess(1),guess(2)]);
    expect(responses.filter(x => x.ok)).toHaveLength(1);
    expect((await guess(1)).ok).toBe(false);
    const final: Room = JSON.parse(raw);
    expect(final.players.reduce((s,p) => s + p.score,0)).toBe(1);
    expect(final.phase).toBe('result');
  });
});
