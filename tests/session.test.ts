import { describe, expect, it } from 'vitest';
import {
  applyAction,
  at,
  canUndo,
  chooseAction,
  chooseDecision,
  createGame,
  decider,
  legalActions,
  loadSession,
  makeRng,
  newSession,
  parseSession,
  reduce,
  saveSession,
  STORAGE_KEY,
  viewFor,
  type Command,
  type Session,
  type StorageLike,
} from '../src/engine';
import { arrange } from './helpers';

class MemoryStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

const run = (s: Session, cmd: Command) => {
  const r = reduce(s, cmd);
  if (r.error) throw new Error(r.error);
  return r.session;
};

/** A session whose game is mid-claim: Ivory just completed an Accord and must decide. */
function claimSession(): Session {
  const game = arrange({
    board: [
      [2, 1, 'fern-2a', 'ivory'],
      [2, 2, 'fern-3a', 'ebony'],
      [4, 3, 'fern-4a', 'ivory'],
    ],
  });
  game.config = { ...game.config, mode: 'local' };
  const s: Session = { game, undo: [] };
  return run(s, { type: 'act', seq: 0, action: { type: 'march', from: at(4, 3), to: at(2, 3) } });
}

describe('save and restore', () => {
  it('round-trips a game in progress exactly', () => {
    const storage = new MemoryStorage();
    let s = newSession({ seed: 5, mode: 'local' });
    for (let i = 0; i < 6; i++) {
      const g = s.game;
      s = g.phase === 'claim'
        ? run(s, { type: 'decide', seq: g.seq, decision: { type: 'claim', index: 0 } })
        : run(s, { type: 'act', seq: g.seq, action: legalActions(g)[0] });
    }
    expect(saveSession(storage, s)).toBe(true);
    const loaded = loadSession(storage);
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.session).toEqual(s);
    expect(loaded.droppedUndo).toBe(0);
  });

  it('restores a pending Accord decision', () => {
    const storage = new MemoryStorage();
    const s = claimSession();
    expect(s.game.phase).toBe('claim');
    saveSession(storage, s);
    const loaded = loadSession(storage);
    if (loaded.status !== 'ok') throw new Error('load failed');
    expect(loaded.session.game.phase).toBe('claim');
    expect(loaded.session.game.pending).toEqual(s.game.pending);
    // And the restored decision can be resolved.
    const after = run(loaded.session, { type: 'decide', seq: loaded.session.game.seq, decision: { type: 'claim', index: 0 } });
    expect(after.game.scored.ivory).toHaveLength(1);
  });

  it('reports empty storage as empty, not as an error', () => {
    expect(loadSession(new MemoryStorage()).status).toBe('empty');
    expect(loadSession(null).status).toBe('empty');
  });

  it('rejects corrupt or tampered data instead of loading it', () => {
    expect(parseSession('not json').status).toBe('invalid');
    expect(parseSession(JSON.stringify({ version: 99 })).status).toBe('invalid');
    const s = newSession({ seed: 1 });
    const tampered = JSON.parse(JSON.stringify({ version: 1, game: s.game, undo: [] }));
    tampered.game.stock.pop(); // a tile goes missing
    expect(parseSession(JSON.stringify(tampered)).status).toBe('invalid');
    const dup = JSON.parse(JSON.stringify({ version: 1, game: s.game, undo: [] }));
    dup.game.hands.ivory[0] = dup.game.hands.ebony[0]; // a tile in two places
    expect(parseSession(JSON.stringify(dup)).status).toBe('invalid');
    expect(parseSession(JSON.stringify({ version: 1, game: { schema: 1 } })).status).toBe('invalid');
  });

  it('keeps the game but drops undo history if a snapshot is corrupt', () => {
    const storage = new MemoryStorage();
    const s = claimSession();
    saveSession(storage, s);
    const raw = JSON.parse(storage.getItem(STORAGE_KEY)!);
    raw.undo[0].state.stock = [];
    storage.setItem(STORAGE_KEY, JSON.stringify(raw));
    const loaded = loadSession(storage);
    if (loaded.status !== 'ok') throw new Error('load failed');
    expect(loaded.session.game).toEqual(s.game);
    expect(loaded.session.undo).toEqual([]);
    expect(loaded.droppedUndo).toBe(1);
  });

  it('survives storage that throws (e.g. quota or private browsing)', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    };
    expect(saveSession(broken, newSession())).toBe(false);
    expect(loadSession(broken).status).toBe('empty');
  });
});

describe('undo', () => {
  it('steps back one decision in a local game, including the chronicle', () => {
    let s = newSession({ seed: 2, mode: 'local' });
    const start = s.game;
    s = run(s, { type: 'act', seq: 0, action: legalActions(s.game)[0] });
    expect(canUndo(s)).toBe(true);
    s = run(s, { type: 'undo' });
    expect(s.game.board).toEqual(start.board);
    expect(s.game.hands).toEqual(start.hands);
    expect(s.game.stock).toEqual(start.stock);
    expect(s.game.chronicle).toEqual([]);
    expect(s.game.active).toBe('ivory');
    expect(canUndo(s)).toBe(false);
  });

  it('undoes a claim back to the claim prompt', () => {
    const s = claimSession();
    const claimed = run(s, { type: 'decide', seq: s.game.seq, decision: { type: 'claim', index: 0 } });
    const back = run(claimed, { type: 'undo' });
    expect(back.game.phase).toBe('claim');
    expect(back.game.pending).toEqual(s.game.pending);
    expect(back.game.scored.ivory).toEqual([]);
  });

  it('against the computer, rewinds past computer turns to the human’s last decision', () => {
    let s = newSession({ seed: 11, mode: 'computer', human: 'ivory' });
    const humanStart = s.game;
    s = run(s, { type: 'act', seq: s.game.seq, action: legalActions(s.game)[0] });
    // Let the computer play until it is the human's decision again.
    const rng = makeRng(1);
    while (decider(s.game) === 'ebony') {
      const v = viewFor(s.game, 'ebony');
      s =
        s.game.phase === 'claim'
          ? run(s, { type: 'decide', seq: s.game.seq, decision: chooseDecision(v) })
          : run(s, { type: 'act', seq: s.game.seq, action: chooseAction(v, rng) });
    }
    const back = run(s, { type: 'undo' });
    expect(back.game.board).toEqual(humanStart.board);
    expect(back.game.active).toBe('ivory');
  });

  it('keeps seq increasing so commands decided before the undo are rejected', () => {
    let s = newSession({ seed: 2, mode: 'local' });
    const stale = { type: 'act' as const, seq: 1, action: legalActions(applyAction(s.game, legalActions(s.game)[0]))[0] };
    s = run(s, { type: 'act', seq: 0, action: legalActions(s.game)[0] });
    s = run(s, { type: 'undo' });
    expect(s.game.seq).toBeGreaterThan(1);
    expect(reduce(s, stale).error).toMatch(/Stale/);
  });
});

describe('duplicate and stale commands', () => {
  it('applies a computer move once even if it is dispatched twice', () => {
    let s = newSession({ seed: 4, mode: 'computer', human: 'ebony' });
    // Ivory is the computer and moves first.
    const action = chooseAction(viewFor(s.game, 'ivory'), makeRng(3));
    const cmd: Command = { type: 'act', seq: s.game.seq, action };
    const once = reduce(s, cmd);
    expect(once.error).toBeUndefined();
    const twice = reduce(once.session, cmd);
    expect(twice.error).toMatch(/Stale/);
    expect(twice.session).toBe(once.session);
    s = twice.session;
    expect(s.game.chronicle).toHaveLength(1);
  });

  it('rejects illegal commands without changing the session', () => {
    const s = newSession({ seed: 4 });
    const r = reduce(s, { type: 'act', seq: 0, action: { type: 'march', from: 0, to: 1 } });
    expect(r.error).toBeDefined();
    expect(r.session).toBe(s);
  });

  it('starts a new game only on an explicit command', () => {
    const s = newSession({ seed: 4 });
    const fresh = run(s, { type: 'new', config: { seed: 99, mode: 'local' } });
    expect(fresh.game.config.seed).toBe(99);
    expect(fresh.undo).toEqual([]);
  });
});

describe('computer opponent', () => {
  it('only ever chooses legal actions', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let g = createGame({ seed, mode: 'computer' });
      const rng = makeRng(seed);
      for (let i = 0; i < 120 && g.phase !== 'over'; i++) {
        const d = decider(g)!;
        const view = viewFor(g, d);
        if (g.phase === 'claim') {
          g = reduce({ game: g, undo: [] }, { type: 'decide', seq: g.seq, decision: chooseDecision(view) }).session.game;
        } else {
          const a = chooseAction(view, rng);
          expect(legalActions(g)).toContainEqual(a);
          g = applyAction(g, a);
        }
      }
    }
  });

  it('forms an Accord for itself when one is available', () => {
    const base = arrange({
      board: [
        [2, 1, 'fern-2a', 'ebony'],
        [2, 2, 'fern-3a', 'ebony'],
        [0, 3, 'fern-4a', 'ebony'],
      ],
      active: 'ebony',
    });
    const action = chooseAction(viewFor(base, 'ebony'), makeRng(1));
    expect(action).toEqual({ type: 'march', from: at(0, 3), to: at(2, 3) });
  });

  it('does not use the opponent’s hand or the stock order', () => {
    const g = createGame({ seed: 21 });
    const a = viewFor(g, 'ebony');
    // Same visible information, different hidden information:
    const swapped = { ...g, hands: { ...g.hands, ivory: g.stock.slice(0, 5) }, stock: [...g.hands.ivory, ...g.stock.slice(5)].reverse() };
    const b = viewFor(swapped, 'ebony');
    expect(b).toEqual(a);
    expect(JSON.stringify(a)).not.toContain('"stock"');
  });
});
