// A Session wraps the GameState with an undo stack and a command reducer.
// It is the single entry point the UI (and the computer opponent) use to change the game.
//
// Every command that changes the game carries the `seq` of the state it was decided against.
// A command whose seq no longer matches is ignored, which makes duplicate or stale computer
// moves (double timers, React StrictMode re-runs, a click racing an AI turn) harmless.

import { applyAction, applyDecision, createGame, decider } from './game';
import { checkInvariants } from './invariants';
import type { Action, Decision, GameConfig, GameState, Player } from './types';

export const UNDO_LIMIT = 120;

/** A past state with its chronicle dropped (the chronicle is append-only, so its length is enough). */
export interface Snapshot {
  state: Omit<GameState, 'chronicle'>;
  chronicleLength: number;
}

export interface Session {
  game: GameState;
  undo: Snapshot[];
}

export type Command =
  | { type: 'act'; seq: number; action: Action }
  | { type: 'decide'; seq: number; decision: Decision }
  | { type: 'undo' }
  | { type: 'new'; config: Partial<GameConfig> };

export function newSession(config: Partial<GameConfig> = {}): Session {
  return { game: createGame(config), undo: [] };
}

export function snapshot(game: GameState): Snapshot {
  const { chronicle, ...rest } = game;
  return { state: rest, chronicleLength: chronicle.length };
}

function restore(snap: Snapshot, current: GameState): GameState {
  return { ...snap.state, chronicle: current.chronicle.slice(0, snap.chronicleLength) } as GameState;
}

export function isComputer(game: Pick<GameState, 'config'>, player: Player | null): boolean {
  return player !== null && game.config.mode === 'computer' && player !== game.config.human;
}

/** Index of the snapshot an Undo would return to, or -1 if none. */
function undoTarget(session: Session): number {
  const { undo, game } = session;
  for (let i = undo.length - 1; i >= 0; i--) {
    // Against the computer, step back to the human's most recent decision point.
    if (!isComputer(game, decider(undo[i].state as GameState))) return i;
  }
  return -1;
}

export function canUndo(session: Session): boolean {
  return undoTarget(session) >= 0;
}

export type ReduceResult = { session: Session; error?: string };

/**
 * Apply a command. Never throws: an illegal, stale or state-corrupting command leaves the
 * session untouched and reports why. The returned session is a new object only on success.
 */
export function reduce(session: Session, cmd: Command): ReduceResult {
  try {
    switch (cmd.type) {
      case 'new':
        return { session: newSession(cmd.config) };
      case 'undo': {
        const i = undoTarget(session);
        if (i < 0) return { session, error: 'Nothing to undo' };
        const game = restore(session.undo[i], session.game);
        // Keep seq increasing so commands decided against the undone state are rejected.
        game.seq = session.game.seq + 1;
        if (checkInvariants(game).length) return { session, error: 'Undo snapshot is corrupt' };
        return { session: { game, undo: session.undo.slice(0, i) } };
      }
      case 'act':
      case 'decide': {
        if (cmd.seq !== session.game.seq) return { session, error: 'Stale command ignored' };
        const game =
          cmd.type === 'act' ? applyAction(session.game, cmd.action) : applyDecision(session.game, cmd.decision);
        const undo = [...session.undo, snapshot(session.game)].slice(-UNDO_LIMIT);
        return { session: { game, undo } };
      }
    }
  } catch (e) {
    return { session, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Reducer shape for React's useReducer. */
export function sessionReducer(session: Session, cmd: Command): Session {
  const { session: next, error } = reduce(session, cmd);
  if (error && cmd.type !== 'undo') console.warn(`[fourfold] ${error}`);
  return next;
}
