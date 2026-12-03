import { describe, expect, it } from 'vitest';
import {
  ALL_TILE_IDS,
  accordsThrough,
  allAccords,
  applyAction,
  applyDecision,
  at,
  checkInvariants,
  classify,
  createGame,
  decider,
  deployTargets,
  hasConcord,
  IllegalMoveError,
  legalActions,
  makeRng,
  marchTargets,
  tile,
  type GameState,
} from '../src/engine';
import { arrange } from './helpers';

const pickRandom = <T,>(xs: T[], rng: () => number) => xs[Math.floor(rng() * xs.length)];

/** Play random legal moves (claiming whenever offered). Returns every state visited. */
function randomGame(seed: number, maxSteps = 400): GameState[] {
  const rng = makeRng(seed);
  let g = createGame({ seed, drawQuietTurns: 20 });
  const states = [g];
  for (let i = 0; i < maxSteps && g.phase !== 'over'; i++) {
    if (g.phase === 'claim') {
      g = rng() < 0.8 ? applyDecision(g, { type: 'claim', index: 0 }) : applyDecision(g, { type: 'decline' });
    } else {
      g = applyAction(g, pickRandom(legalActions(g), rng));
    }
    states.push(g);
  }
  return states;
}

describe('setup', () => {
  it('has 40 unique tiles: 4 suits × 5 ranks × 2 copies', () => {
    expect(ALL_TILE_IDS).toHaveLength(40);
    expect(new Set(ALL_TILE_IDS).size).toBe(40);
    const kinds = new Map<string, number>();
    for (const id of ALL_TILE_IDS) {
      const t = tile(id);
      const k = `${t.suit}${t.rank}`;
      kinds.set(k, (kinds.get(k) ?? 0) + 1);
    }
    expect(kinds.size).toBe(20);
    expect([...kinds.values()].every((n) => n === 2)).toBe(true);
  });

  it('deals five to each player, leaves 30 in stock, empty board, Ivory first', () => {
    const g = createGame({ seed: 42 });
    expect(g.hands.ivory).toHaveLength(5);
    expect(g.hands.ebony).toHaveLength(5);
    expect(g.stock).toHaveLength(30);
    expect(g.board.every((p) => p === null)).toBe(true);
    expect(g.active).toBe('ivory');
    expect(g.phase).toBe('play');
    expect(checkInvariants(g)).toEqual([]);
  });

  it('is reproducible from its seed and differs between seeds', () => {
    expect(createGame({ seed: 3 })).toEqual(createGame({ seed: 3 }));
    expect(createGame({ seed: 3 }).stock).not.toEqual(createGame({ seed: 4 }).stock);
  });
});

describe('deploy', () => {
  it('may only target empty squares on the home edge', () => {
    const g = arrange({ board: [[4, 2, 'fox-1a', 'ivory']], hands: { ivory: ['fern-1a'] } });
    expect(deployTargets(g, 'ivory')).toEqual([at(4, 0), at(4, 1), at(4, 3), at(4, 4)]);
    expect(deployTargets(g, 'ebony')).toEqual([0, 1, 2, 3, 4]);
    expect(() => applyAction(g, { type: 'deploy', tile: 'fern-1a', to: at(4, 2) })).toThrow(IllegalMoveError);
    expect(() => applyAction(g, { type: 'deploy', tile: 'fern-1a', to: at(3, 0) })).toThrow(IllegalMoveError);
    expect(() => applyAction(g, { type: 'deploy', tile: 'fern-1a', to: at(0, 0) })).toThrow(IllegalMoveError);
  });

  it('gives the tile the deployer’s allegiance and draws a replacement from the top', () => {
    const g = arrange({ hands: { ivory: ['fern-1a', 'fox-2a'] }, stock: ['pearl-5b'] });
    const next = applyAction(g, { type: 'deploy', tile: 'fern-1a', to: at(4, 0) });
    expect(next.board[at(4, 0)]).toEqual({ tile: 'fern-1a', owner: 'ivory' });
    expect(next.hands.ivory).toEqual(['fox-2a', 'pearl-5b']);
    expect(next.stock).toHaveLength(g.stock.length - 1);
    expect(next.active).toBe('ebony');
    expect(next.quietTurns).toBe(0);
  });

  it('cannot deploy a tile that is not in the hand', () => {
    const g = arrange({ hands: { ivory: ['fern-1a'], ebony: ['fox-1a'] } });
    expect(() => applyAction(g, { type: 'deploy', tile: 'fox-1a', to: at(4, 0) })).toThrow(IllegalMoveError);
  });
});

describe('march', () => {
  it('moves orthogonally any distance', () => {
    const g = arrange({ board: [[2, 2, 'fox-1a', 'ivory']] });
    const t = marchTargets(g.board, at(2, 2)).sort((a, b) => a - b);
    expect(t).toEqual([at(0, 2), at(1, 2), at(2, 0), at(2, 1), at(2, 3), at(2, 4), at(3, 2), at(4, 2)].sort((a, b) => a - b));
  });

  it('never moves diagonally', () => {
    const g = arrange({ board: [[2, 2, 'fox-1a', 'ivory']] });
    expect(() => applyAction(g, { type: 'march', from: at(2, 2), to: at(1, 1) })).toThrow(IllegalMoveError);
  });

  it('is blocked by other tiles and cannot jump or capture', () => {
    const g = arrange({
      board: [
        [2, 2, 'fox-1a', 'ivory'],
        [2, 3, 'fern-1a', 'ebony'],
        [1, 2, 'grist-1a', 'ivory'],
      ],
    });
    const t = marchTargets(g.board, at(2, 2));
    expect(t).not.toContain(at(2, 3)); // occupied by an enemy: no capture
    expect(t).not.toContain(at(2, 4)); // beyond it: no jumping
    expect(t).not.toContain(at(1, 2));
    expect(t).not.toContain(at(0, 2));
    expect(t).toContain(at(3, 2));
    expect(() => applyAction(g, { type: 'march', from: at(2, 2), to: at(2, 3) })).toThrow(IllegalMoveError);
  });

  it('may only move the active player’s own tiles', () => {
    const g = arrange({ board: [[2, 2, 'fox-1a', 'ebony']] });
    expect(() => applyAction(g, { type: 'march', from: at(2, 2), to: at(3, 2) })).toThrow(IllegalMoveError);
  });

  it('counts as a quiet turn', () => {
    const g = arrange({ board: [[2, 2, 'fox-1a', 'ivory']] });
    expect(applyAction(g, { type: 'march', from: at(2, 2), to: at(3, 2) }).quietTurns).toBe(1);
  });
});

describe('exchange', () => {
  it('returns the tile to the bottom and draws the top, consuming the turn', () => {
    const g = arrange({ hands: { ivory: ['fern-1a', 'fox-2a'] }, stock: ['pearl-5b'] });
    const next = applyAction(g, { type: 'exchange', tile: 'fern-1a' });
    expect(next.hands.ivory).toEqual(['pearl-5b', 'fox-2a']);
    expect(next.stock[next.stock.length - 1]).toBe('fern-1a');
    expect(next.stock).toHaveLength(g.stock.length);
    expect(next.active).toBe('ebony');
    expect(next.quietTurns).toBe(1);
  });
});

describe('stock exhaustion', () => {
  it('stops drawing and disallows exchange once the stock is empty', () => {
    // Play random games until one empties the stock while still in progress.
    for (let seed = 1; seed < 200; seed++) {
      const states = randomGame(seed, 1500);
      const empty = states.find((s) => s.stock.length === 0 && s.phase === 'play');
      if (!empty) continue;
      const acts = legalActions(empty);
      expect(acts.some((a) => a.type === 'exchange')).toBe(false);
      const deploy = acts.find((a) => a.type === 'deploy');
      if (deploy && deploy.type === 'deploy') {
        const before = empty.hands[empty.active].length;
        const next = applyAction(empty, deploy);
        expect(next.hands[empty.active]).toHaveLength(before - 1);
      }
      return;
    }
    throw new Error('no random game exhausted the stock');
  });

  it('allows a pass only when nothing else is legal', () => {
    // Ivory: empty hand, empty stock not needed: no tiles on board and no hand means no moves.
    const g = arrange({ hands: { ivory: [] } });
    const acts = legalActions(g);
    expect(acts.some((a) => a.type === 'exchange')).toBe(false);
    expect(acts).toEqual([{ type: 'pass' }]);
    const next = applyAction(g, { type: 'pass' });
    expect(next.active).toBe('ebony');
    const g2 = arrange({ hands: { ivory: ['fox-1a'] } });
    expect(() => applyAction(g2, { type: 'pass' })).toThrow(IllegalMoveError);
  });
});

describe('Accord detection', () => {
  it('recognises Itsasan runs ascending and descending', () => {
    expect(classify(['fern-1a', 'fern-2a', 'fern-3a'])).toBe('itsasan');
    expect(classify(['fox-2a', 'fox-3b', 'fox-4a'])).toBe('itsasan');
    expect(classify(['pearl-5a', 'pearl-4a', 'pearl-3a'])).toBe('itsasan');
  });

  it('rejects invalid Itsasan formations', () => {
    expect(classify(['fern-1a', 'fern-3a', 'fern-5a'])).toBeNull();
    expect(classify(['fox-1a', 'fox-3a', 'fox-2a'])).toBeNull();
    expect(classify(['fern-2a', 'pearl-3a', 'fern-4a'])).toBeNull();
  });

  it('recognises Portuman alliances in any order', () => {
    expect(classify(['fox-3a', 'fern-3a', 'pearl-3a'])).toBe('portuman');
    expect(classify(['grist-5a', 'pearl-5a', 'fox-5a'])).toBe('portuman');
  });

  it('rejects invalid Portuman formations', () => {
    expect(classify(['fox-3a', 'fox-3b', 'fern-3a'])).toBeNull();
    expect(classify(['fern-2a', 'grist-3a', 'pearl-4a'])).toBeNull();
  });

  it('ignores diagonal lines', () => {
    const g = arrange({
      board: [
        [1, 1, 'fern-1a', 'ivory'],
        [2, 2, 'fern-2a', 'ivory'],
        [3, 3, 'fern-3a', 'ivory'],
      ],
    });
    expect(allAccords(g.board)).toEqual([]);
  });

  it('ignores gapped lines', () => {
    const g = arrange({
      board: [
        [2, 0, 'fern-1a', 'ivory'],
        [2, 1, 'fern-2a', 'ivory'],
        [2, 3, 'fern-3a', 'ivory'],
      ],
    });
    expect(allAccords(g.board)).toEqual([]);
  });

  it('requires at least one square in the Heart', () => {
    // Along Ivory's home edge (row 4): no Heart square.
    const edge = arrange({
      board: [
        [4, 0, 'fern-1a', 'ivory'],
        [4, 1, 'fern-2a', 'ivory'],
        [4, 2, 'fern-3a', 'ivory'],
      ],
    });
    expect(allAccords(edge.board)).toEqual([]);
    // Column 0 is outside the Heart too.
    const side = arrange({
      board: [
        [1, 0, 'fern-1a', 'ivory'],
        [2, 0, 'fern-2a', 'ivory'],
        [3, 0, 'fern-3a', 'ivory'],
      ],
    });
    expect(allAccords(side.board)).toEqual([]);
    // Row 3 touches the Heart at (3,1)-(3,3).
    const inner = arrange({
      board: [
        [3, 0, 'fern-1a', 'ivory'],
        [3, 1, 'fern-2a', 'ivory'],
        [3, 2, 'fern-3a', 'ivory'],
      ],
    });
    expect(allAccords(inner.board)).toHaveLength(1);
  });

  it('finds only Accords through the destination square', () => {
    const g = arrange({
      board: [
        [2, 1, 'fern-1a', 'ivory'],
        [2, 2, 'fern-2a', 'ivory'],
        [2, 3, 'fern-3a', 'ivory'],
      ],
    });
    expect(accordsThrough(g.board, at(2, 2))).toHaveLength(1);
    expect(accordsThrough(g.board, at(1, 1))).toHaveLength(0);
  });
});

describe('claiming', () => {
  // Ivory marching Fern IV to (2,3) completes Fern II–III–IV, with Ebony holding the middle tile.
  const mixed = () =>
    arrange({
      board: [
        [2, 1, 'fern-2a', 'ivory'],
        [2, 2, 'fern-3a', 'ebony'],
        [4, 3, 'fern-4a', 'ivory'],
      ],
    });

  it('lets the majority holder claim, even with an enemy tile in the Accord', () => {
    const g = applyAction(mixed(), { type: 'march', from: at(4, 3), to: at(2, 3) });
    expect(g.phase).toBe('claim');
    expect(g.pending!.claimant).toBe('ivory');
    expect(g.pending!.options[0].type).toBe('itsasan');
    expect(g.pending!.options[0].owners).toEqual(['ivory', 'ebony', 'ivory']);
    const after = applyDecision(g, { type: 'claim', index: 0 });
    expect(after.scored.ivory).toHaveLength(1);
    expect(after.scored.ivory[0].tiles.sort()).toEqual(['fern-2a', 'fern-3a', 'fern-4a']);
    expect(after.board.filter(Boolean)).toHaveLength(0);
    expect(after.active).toBe('ebony');
    expect(after.quietTurns).toBe(0);
  });

  it('removes exactly three tiles per claim and keeps them out of the stock', () => {
    const base = arrange({
      board: [
        [2, 1, 'fern-2a', 'ivory'],
        [2, 2, 'fern-3a', 'ebony'],
        [4, 3, 'fern-4a', 'ivory'],
        [0, 0, 'fox-1a', 'ebony'],
        [1, 3, 'pearl-1a', 'ivory'],
      ],
    });
    const before = base.board.filter(Boolean).length;
    const g = applyDecision(applyAction(base, { type: 'march', from: at(4, 3), to: at(2, 3) }), { type: 'claim', index: 0 });
    expect(g.board.filter(Boolean).length).toBe(before - 3);
    expect(g.stock).toEqual(base.stock);
    expect(checkInvariants(g)).toEqual([]);
  });

  it('is never automatic: the game waits for a decision', () => {
    const g = applyAction(mixed(), { type: 'march', from: at(4, 3), to: at(2, 3) });
    expect(decider(g)).toBe('ivory');
    expect(legalActions(g)).toEqual([]);
    expect(() => applyAction(g, { type: 'pass' })).toThrow(IllegalMoveError);
  });

  it('gives the non-active player first refusal on an Accord they control', () => {
    // Ivory marches a tile into a line where Ebony holds the majority.
    const base = arrange({
      board: [
        [2, 1, 'pearl-3a', 'ebony'],
        [2, 2, 'fox-3a', 'ebony'],
        [4, 3, 'fern-3a', 'ivory'],
      ],
    });
    const g = applyAction(base, { type: 'march', from: at(4, 3), to: at(2, 3) });
    expect(g.pending!.claimant).toBe('ebony');
    expect(g.pending!.stage).toBe('non-active');
    const after = applyDecision(g, { type: 'claim', index: 0 });
    expect(after.scored.ebony).toHaveLength(1);
    expect(after.scored.ebony[0].outOfTurn).toBe(true);
    expect(after.active).toBe('ebony'); // Ivory's turn still ends
  });

  it('handles priority and multiple options correctly', () => {
    // Ivory marches Fern III from (0,2) down to (2,2), completing two lines at once.
    const base = arrange({
      board: [
        [3, 2, 'fern-4a', 'ivory'],
        [4, 2, 'fern-5a', 'ivory'],
        [2, 1, 'fox-3a', 'ebony'],
        [2, 3, 'pearl-3a', 'ebony'],
        [0, 2, 'fern-3a', 'ivory'],
      ],
    });
    // Moving Fern III to (2,2): vertical (2,2)(3,2)(4,2) = Fern III IV V Ivory×3 → Ivory Itsasan.
    // Horizontal (2,1)(2,2)(2,3) = Fox III, Fern III, Pearl III → Portuman, Ebony majority.
    const g = applyAction(base, { type: 'march', from: at(0, 2), to: at(2, 2) });
    expect(g.pending!.claimant).toBe('ebony');
    expect(g.pending!.options.map((a) => a.type)).toEqual(['portuman']);
    expect(g.pending!.deferred.map((a) => a.type)).toEqual(['itsasan']);

    const declined = applyDecision(g, { type: 'decline' });
    expect(declined.phase).toBe('claim');
    expect(declined.pending!.claimant).toBe('ivory');
    expect(declined.pending!.stage).toBe('active');
    const claimed = applyDecision(declined, { type: 'claim', index: 0 });
    expect(claimed.scored.ivory.map((s) => s.type)).toEqual(['itsasan']);
    expect(claimed.scored.ebony).toEqual([]);
    // Only one Accord per action: the Portuman tiles that remain are still on the board.
    expect(claimed.board[at(2, 1)]).not.toBeNull();
    expect(claimed.board[at(2, 3)]).not.toBeNull();
    expect(claimed.phase).toBe('play');

    // If Ebony claims instead, Ivory does not get to claim as well.
    const ebonyTakes = applyDecision(g, { type: 'claim', index: 0 });
    expect(ebonyTakes.phase).toBe('play');
    expect(ebonyTakes.scored.ivory).toEqual([]);
  });

  it('lets a player choose between several of their own Accords', () => {
    const base = arrange({
      board: [
        [3, 2, 'fern-4a', 'ivory'],
        [4, 2, 'fern-5a', 'ivory'],
        [2, 1, 'fox-3a', 'ivory'],
        [2, 3, 'pearl-3a', 'ebony'],
        [0, 2, 'fern-3a', 'ivory'],
      ],
    });
    const g = applyAction(base, { type: 'march', from: at(0, 2), to: at(2, 2) });
    expect(g.pending!.claimant).toBe('ivory');
    expect(g.pending!.options.map((a) => a.type).sort()).toEqual(['itsasan', 'portuman']);
    const pick = g.pending!.options.findIndex((a) => a.type === 'portuman');
    const after = applyDecision(g, { type: 'claim', index: pick });
    expect(after.scored.ivory.map((s) => s.type)).toEqual(['portuman']);
    expect(after.board[at(3, 2)]).not.toBeNull(); // the Itsasan's other tiles stay
  });

  it('leaves declined Accords on the board and does not re-offer them later', () => {
    const g = applyAction(mixed(), { type: 'march', from: at(4, 3), to: at(2, 3) });
    const declined = applyDecision(g, { type: 'decline' });
    expect(declined.phase).toBe('play');
    expect(declined.board.filter(Boolean)).toHaveLength(3);
    expect(declined.quietTurns).toBe(1); // a march followed by a decline is quiet
    // Ebony makes an unrelated move: no claim is offered.
    const e = { ...declined, hands: { ...declined.hands, ebony: ['grist-1a'] } };
    e.stock = e.stock.filter((id) => id !== 'grist-1a');
    const next = applyAction(e, { type: 'deploy', tile: 'grist-1a', to: at(0, 0) });
    expect(next.phase).toBe('play');
  });

  it('a deployment that is declined still resets the quiet counter', () => {
    const base = arrange({
      board: [
        [2, 1, 'pearl-3a', 'ivory'],
        [3, 1, 'fox-3a', 'ivory'],
      ],
      hands: { ivory: ['fern-3a'] },
    });
    const withQuiet = { ...base, quietTurns: 7 };
    const g = applyAction(withQuiet, { type: 'deploy', tile: 'fern-3a', to: at(4, 1) });
    expect(g.phase).toBe('claim');
    expect(applyDecision(g, { type: 'decline' }).quietTurns).toBe(0);
  });
});

describe('victory', () => {
  it('requires three Accords including both types', () => {
    expect(hasConcord([{ type: 'itsasan' }, { type: 'itsasan' }, { type: 'portuman' }])).toBe(true);
    expect(hasConcord([{ type: 'itsasan' }, { type: 'portuman' }, { type: 'portuman' }])).toBe(true);
    expect(hasConcord([{ type: 'itsasan' }, { type: 'itsasan' }, { type: 'itsasan' }])).toBe(false);
    expect(hasConcord([{ type: 'portuman' }, { type: 'portuman' }, { type: 'portuman' }, { type: 'portuman' }])).toBe(false);
    expect(hasConcord([{ type: 'itsasan' }, { type: 'portuman' }])).toBe(false);
  });

  it('ends the game immediately on the Concord, including out of turn', () => {
    const base = arrange({
      board: [
        [2, 1, 'pearl-3a', 'ebony'],
        [2, 2, 'fox-3a', 'ebony'],
        [4, 3, 'fern-3a', 'ivory'],
      ],
    });
    // Give Ebony two Itsasan Accords already, built from tiles taken out of the stock.
    const held = ['grist-1a', 'grist-2a', 'grist-3a', 'grist-1b', 'grist-2b', 'grist-3b'];
    const g0: GameState = {
      ...base,
      stock: base.stock.filter((id) => !held.includes(id)),
      scored: {
        ivory: [],
        ebony: [
          { type: 'itsasan', tiles: held.slice(0, 3), owners: ['ebony', 'ebony', 'ebony'], turn: 1, outOfTurn: false },
          { type: 'itsasan', tiles: held.slice(3), owners: ['ebony', 'ebony', 'ebony'], turn: 2, outOfTurn: false },
        ],
      },
    };
    expect(checkInvariants(g0)).toEqual([]);
    const g = applyAction(g0, { type: 'march', from: at(4, 3), to: at(2, 3) });
    const won = applyDecision(g, { type: 'claim', index: 0 });
    expect(won.phase).toBe('over');
    expect(won.result).toEqual({ type: 'concord', winner: 'ebony' });
    expect(() => applyAction(won, { type: 'pass' })).toThrow(IllegalMoveError);
  });
});

describe('draw', () => {
  it('declares a draw after the configured number of quiet turns', () => {
    let g = arrange({
      board: [
        [4, 0, 'fox-1a', 'ivory'],
        [0, 4, 'fern-5a', 'ebony'],
      ],
      drawQuietTurns: 4,
    });
    const moves = [
      { from: at(4, 0), to: at(3, 0) },
      { from: at(0, 4), to: at(1, 4) },
      { from: at(3, 0), to: at(4, 0) },
      { from: at(1, 4), to: at(0, 4) },
    ];
    for (const [i, m] of moves.entries()) {
      expect(g.phase).toBe('play');
      g = applyAction(g, { type: 'march', ...m });
      expect(g.quietTurns).toBe(i + 1);
    }
    expect(g.phase).toBe('over');
    expect(g.result).toEqual({ type: 'draw', reason: 'quiet' });
  });

  it('can be disabled by setting the limit to 0', () => {
    let g = arrange({ board: [[4, 0, 'fox-1a', 'ivory'], [0, 4, 'fern-5a', 'ebony']], drawQuietTurns: 0 });
    for (let i = 0; i < 30; i++) {
      const acts = legalActions(g).filter((a) => a.type === 'march');
      g = applyAction(g, acts[0]);
    }
    expect(g.phase).toBe('play');
  });
});

describe('conservation', () => {
  it('keeps all 40 tiles, each in exactly one place, through hundreds of random games', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const s of randomGame(seed)) {
        const errors = checkInvariants(s);
        if (errors.length) throw new Error(`seed ${seed}, seq ${s.seq}: ${errors.join('; ')}`);
      }
    }
  });

  it('never mutates the input state', () => {
    const g = createGame({ seed: 9 });
    const copy = JSON.parse(JSON.stringify(g));
    applyAction(g, legalActions(g)[0]);
    expect(g).toEqual(copy);
  });
});
