import { useEffect, useMemo, useReducer, useState } from 'react';
import {
  browserStorage,
  chooseAction,
  chooseDecision,
  decider,
  isComputer,
  loadSession,
  newSession,
  randomSeed,
  saveSession,
  sessionReducer,
  STORAGE_KEY,
  viewFor,
  type Session,
} from '../engine';

const COMPUTER_DELAY = { play: 750, claim: 650, afterClaim: 1400 };

function boot(): { session: Session; notice: string | null } {
  const storage = browserStorage();
  const outcome = loadSession(storage);
  if (outcome.status === 'ok') {
    return {
      session: outcome.session,
      notice: outcome.droppedUndo ? 'Part of the undo history could not be restored.' : null,
    };
  }
  if (outcome.status === 'invalid') {
    // Keep the unreadable save for diagnosis rather than silently discarding it.
    try {
      const raw = storage?.getItem(STORAGE_KEY);
      if (raw) storage?.setItem(`${STORAGE_KEY}.unreadable`, raw);
    } catch {
      /* ignore */
    }
    return {
      session: newSession({ seed: randomSeed() }),
      notice: `Your saved game could not be restored (${outcome.reason}), so a new game was started.`,
    };
  }
  return {
    session: newSession({ seed: randomSeed() }),
    notice: storage ? null : 'This browser is not allowing local storage, so the game will not survive a refresh.',
  };
}

export function useGame() {
  const storage = useMemo(browserStorage, []);
  const [initial] = useState(boot);
  const [session, dispatch] = useReducer(sessionReducer, initial.session);
  const [notice, setNotice] = useState<string | null>(initial.notice);

  // Persist after every change. The reducer is the only writer, so this is the whole save system.
  useEffect(() => {
    saveSession(storage, session);
  }, [storage, session]);

  // Also flush when the page is hidden (iOS may discard a backgrounded tab without further events).
  useEffect(() => {
    const flush = () => saveSession(storage, session);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [storage, session]);

  const game = session.game;
  const who = decider(game);
  const computerToMove = isComputer(game, who);

  // The computer acts on a timer. Each command carries the seq it was decided against, so if the
  // timer fires twice or the state moves on (undo, new game), the stale command is ignored.
  useEffect(() => {
    if (!computerToMove || who === null) return;
    const seq = game.seq;
    const phase = game.phase;
    const timer = window.setTimeout(() => {
      const view = viewFor(game, who);
      if (phase === 'claim') dispatch({ type: 'decide', seq, decision: chooseDecision(view) });
      else dispatch({ type: 'act', seq, action: chooseAction(view) });
    }, game.lastClaim?.seq === seq
      ? COMPUTER_DELAY.afterClaim // let the removal animation finish first
      : phase === 'claim'
        ? COMPUTER_DELAY.claim
        : COMPUTER_DELAY.play);
    return () => window.clearTimeout(timer);
  }, [game, who, computerToMove]);

  return { session, game, dispatch, decider: who, computerToMove, notice, dismissNotice: () => setNotice(null) };
}
