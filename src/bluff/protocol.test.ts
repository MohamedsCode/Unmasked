import { describe, expect, it } from 'vitest';
import { roleFor, snapshot, wire } from './protocol';
import { create, join, start, type Room } from './rules';

const ids = ['0b4d4f1e-1c55-4a5e-9a3e-1f6a1d0b0a01', '0b4d4f1e-1c55-4a5e-9a3e-1f6a1d0b0a02', '0b4d4f1e-1c55-4a5e-9a3e-1f6a1d0b0a03', '0b4d4f1e-1c55-4a5e-9a3e-1f6a1d0b0a04'];

function round(): Room {
  const r = create('ABCD', ids[0], 'Host', 0);
  for (let i = 1; i < ids.length; i++) join(r, ids[i], 'Player' + i, 0);
  start(r, 0);
  return r;
}

describe('Bluff protocol', () => {
  it('keeps the secret, the Bluffer and the votes out of the public state until the results', () => {
    const r = round();
    for (const phase of ['intro', 'reveal', 'order', 'clues', 'talk', 'vote'] as const) {
      r.phase = phase;
      const s = snapshot(r, 0);
      expect(s.secret).toBe('');
      expect(s.bluffer).toBe('');
      expect(s.votes).toEqual({});
      expect(JSON.stringify(s)).not.toContain(r.secret);
      expect(wire.safeParse({ type: 'state', room: s }).success).toBe(true);
    }
    r.phase = 'results';
    const s = snapshot(r, 0);
    expect(s.secret).toBe(r.secret);
    expect(s.bluffer).toBe(r.bluffer);
  });

  it('never sends the Bluffer the character, only its series (if hints are on)', () => {
    const r = round();
    const theirs = roleFor(r, r.bluffer);
    expect(theirs.bluffer).toBe(true);
    expect(theirs.secret).toBe('');
    expect(theirs.hint).toBe(r.secret.split(':')[0]);
    r.settings.hint = false;
    expect(roleFor(r, r.bluffer).hint).toBe('');
    const other = ids.find((id) => id !== r.bluffer)!;
    expect(roleFor(r, other)).toMatchObject({ bluffer: false, secret: r.secret, hint: '' });
  });
});
