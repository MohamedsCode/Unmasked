import { describe, it, expect } from 'vitest';
import { apply, create, expire, pool, view, type Command } from './rules';
import { accept, Referee, restore, snapshot, wire } from './protocol';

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

  it('gives the first correct guess a single win even before the host acknowledges it', () => {
    const { r, start } = setup(4);
    start();
    const judge = new Referee();
    judge.secret = r.answer;
    const host = restore(snapshot(r,0),0);
    const guess = { type: 'guess' as const, round: r.round, turn: 1, value: r.answer };
    const first = judge.decide(host, r.players[1].id, guess)!;
    expect(judge.decide(host, r.players[2].id, guess)).toBeUndefined();
    expect(accept(host, host.giver, first)).toBe(true);
    expect(host.winner).toBe(r.players[1].id);
    expect(host.players[1].score).toBe(1);
    expect(accept(host, r.giver, first)).toBe(false);
  });

  it('gives each view its own copy of the clues, so the host sees a new clue as a change', () => {
    const { r, tokens, send, clue, start } = setup(2);
    start();
    const before = view(r, tokens[0], 0);
    send(1, 'guess', r.board.find(k => k !== r.answer));
    send(0, 'clue', clue());
    expect(before.clues).toHaveLength(1);
    expect(view(r, tokens[0], 0).clues).toHaveLength(2);
  });

  it('sends only public decisions from a guest referee to the host', () => {
    const {r,send,clue} = setup(5);
    send(0,'giver',r.players[1].id);
    send(0,'start');
    const host = restore(snapshot(r,0),0);
    const judge = new Referee();
    judge.secret = host.board[0];
    const round = host.round;
    expect(accept(host,host.players[0].id,{type:'locked',round,turn:0})).toBe(false);
    expect(accept(host,host.giver,{type:'locked',round,turn:0})).toBe(true);
    accept(host,host.giver,{type:'clue',round,turn:0,value:clue(),direction:'Similar to'});
    const player = host.players[3].id;
    const miss = judge.decide(host,player,{type:'guess',round,turn:1,value:r.board[2]})!;
    expect(miss).toEqual({type:'verdict',player,turn:1,round,reveal:''});
    expect(judge.decide(host,player,{type:'guess',round,turn:1,value:judge.secret})).toBeUndefined();
    expect(accept(host,host.giver,miss)).toBe(true);
    expect(host.answer).toBe('');
    expect(host.players[3].misses).toEqual(['']);
    expect(wire.safeParse({type:'state',room:snapshot(host,0)}).success).toBe(true);
    expect(wire.safeParse({type:'state',room:{...snapshot(host,0),answer:judge.secret}}).success).toBe(false);
  });
});
