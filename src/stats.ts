/**
 * Game stats: one small report per game, sent when it ends (finished, or left
 * early). In multiplayer games only the host reports, so a game counts once.
 * Nothing about the players is sent: no names, no IDs. See api/stats.js.
 */
import type { Game } from './ui/kit';

export type Settings = Record<string, string | number>;

export interface GameInfo {
  players: number;
  series: readonly string[];
  settings: Settings;
}

/** Where a game is: not started (lobby), being played, or over. */
export type Stage = 'idle' | 'playing' | 'done';

export interface Snapshot extends GameInfo {
  stage: Stage;
  /** Changes every round, so each round counts as its own game. */
  round: number;
}

const device = () => (matchMedia('(pointer: coarse)').matches ? 'phone' : 'computer');

function send(game: Game, info: GameInfo, finished: boolean, seconds: number) {
  // Local development doesn't count.
  if (import.meta.env.DEV) return;
  const body = JSON.stringify({
    game, players: info.players, series: [...info.series], settings: info.settings, finished, seconds, device: device(),
  });
  void fetch('/api/stats', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, credentials: 'omit', keepalive: true,
  }).catch(() => {});
}

export interface Tracker {
  /** A game has begun. Ends any game still open, as left early. */
  start(info: GameInfo): void;
  /** The open game ended (finished, or left early). Sends at most once. */
  end(finished: boolean): void;
  /** For hosts: feed every state change; starts and ends games as the stage moves. */
  observe(s: Snapshot): void;
}

/** `post` is the reporter; tests pass their own. */
export function tracker(game: Game, post: typeof send = send, clock: () => number = Date.now): Tracker {
  let open: { info: GameInfo; at: number } | null = null;
  let last: { stage: Stage; round: number } | null = null;

  const t: Tracker = {
    start(info) {
      t.end(false);
      open = { info, at: clock() };
    },
    end(finished) {
      if (!open) return;
      const { info, at } = open;
      open = null;
      post(game, info, finished, (clock() - at) / 1000);
    },
    observe(s) {
      const prev = last;
      last = { stage: s.stage, round: s.round };
      if (!prev) return; // joined (or took over) mid-way: someone else counts this one
      if (s.stage === 'playing' && (prev.stage !== 'playing' || prev.round !== s.round)) {
        // A new round counts only if it started from the lobby or a finished round, here.
        if (prev.stage !== 'playing' || open) t.start(s);
      } else if (s.stage === 'done' && prev.stage === 'playing') {
        t.end(true);
      } else if (s.stage === 'idle' && prev.stage === 'playing') {
        t.end(false);
      }
    },
  };
  if (typeof window !== 'undefined') addEventListener('pagehide', () => t.end(false));
  return t;
}
