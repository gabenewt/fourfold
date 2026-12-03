import { checkInvariants } from './invariants';
import type { Session, Snapshot } from './session';
import type { GameState } from './types';

export const STORAGE_KEY = 'fourfold.session.v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Safely get localStorage; it can throw in some private-browsing modes and sandboxed iframes. */
export function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage;
    const probe = '__fourfold_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function saveSession(storage: StorageLike | null, session: Session): boolean {
  if (!storage) return false;
  const attempt = (undo: Snapshot[]) => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, game: session.game, undo }));
  };
  try {
    attempt(session.undo);
    return true;
  } catch {
    // Most likely a quota error: keep the game, shorten the undo history.
    try {
      attempt(session.undo.slice(-10));
      return true;
    } catch {
      return false;
    }
  }
}

export type LoadOutcome =
  | { status: 'empty' }
  | { status: 'ok'; session: Session; droppedUndo: number }
  | { status: 'invalid'; reason: string };

export function loadSession(storage: StorageLike | null): LoadOutcome {
  if (!storage) return { status: 'empty' };
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: 'empty' };
  }
  if (raw === null) return { status: 'empty' };
  return parseSession(raw);
}

export function parseSession(raw: string): LoadOutcome {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 'invalid', reason: 'Saved game is not valid JSON' };
  }
  if (!data || typeof data !== 'object' || (data as { version?: unknown }).version !== 1) {
    return { status: 'invalid', reason: 'Saved game has an unknown format' };
  }
  const { game, undo } = data as { game: GameState; undo: unknown };
  const errors = safeCheck(game);
  if (errors.length) return { status: 'invalid', reason: errors[0] };

  // Keep only the undo snapshots that are themselves sound and consistent with the chronicle.
  const snaps = Array.isArray(undo) ? (undo as Snapshot[]) : [];
  const valid: Snapshot[] = [];
  for (const s of snaps) {
    if (!s || typeof s !== 'object' || typeof s.chronicleLength !== 'number') break;
    if (s.chronicleLength > game.chronicle.length) break;
    const restored = { ...s.state, chronicle: game.chronicle.slice(0, s.chronicleLength) } as GameState;
    if (safeCheck(restored).length) break;
    valid.push(s);
  }
  // Undo snapshots are only usable as an unbroken tail ending at the current state.
  const kept = valid.length === snaps.length ? valid : [];
  return { status: 'ok', session: { game, undo: kept }, droppedUndo: snaps.length - kept.length };
}

function safeCheck(game: GameState): string[] {
  try {
    return checkInvariants(game);
  } catch (e) {
    return [`Saved game is malformed: ${e instanceof Error ? e.message : String(e)}`];
  }
}
