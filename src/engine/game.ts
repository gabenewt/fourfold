import { accordsThrough } from './accords';
import { emptyBoard, homeSquares, marchTargets, other, squareName } from './board';
import { assertInvariants } from './invariants';
import { makeRng, shuffle } from './rng';
import { ALL_TILE_IDS, tileName } from './tiles';
import type {
  Accord,
  AccordType,
  Action,
  ChronicleEntry,
  ChronicleKind,
  Decision,
  GameConfig,
  GameState,
  Player,
  ScoredAccord,
} from './types';

export class IllegalMoveError extends Error {}

export const DEFAULT_CONFIG: GameConfig = {
  mode: 'computer',
  human: 'ivory',
  drawQuietTurns: 20,
  seed: 1,
  handSize: 5,
};

export const ACCORD_NAMES: Record<AccordType, string> = { itsasan: 'Itsasan', portuman: 'Portuman' };
export const PLAYER_NAMES: Record<Player, string> = { ivory: 'Ivory', ebony: 'Ebony' };

// ---------------------------------------------------------------------------
// Setup

export function createGame(partial: Partial<GameConfig> = {}): GameState {
  const config: GameConfig = { ...DEFAULT_CONFIG, ...partial };
  const deck = shuffle(ALL_TILE_IDS, makeRng(config.seed));
  const hands: Record<Player, string[]> = { ivory: [], ebony: [] };
  // Deal alternately, one tile at a time.
  for (let i = 0; i < config.handSize * 2; i++) {
    hands[i % 2 === 0 ? 'ivory' : 'ebony'].push(deck[i]);
  }
  const state: GameState = {
    schema: 1,
    config,
    board: emptyBoard(),
    hands,
    stock: deck.slice(config.handSize * 2),
    scored: { ivory: [], ebony: [] },
    active: 'ivory',
    turn: 1,
    quietTurns: 0,
    phase: 'play',
    pending: null,
    result: null,
    chronicle: [],
    lastMove: null,
    lastClaim: null,
    seq: 0,
  };
  assertInvariants(state);
  return state;
}

// ---------------------------------------------------------------------------
// Queries

/** The player who must act next: the active player, or whoever is being offered a claim. */
export function decider(state: GameState): Player | null {
  if (state.phase === 'over') return null;
  if (state.phase === 'claim') return state.pending!.claimant;
  return state.active;
}

export function deployTargets(state: GameState, player: Player = state.active): number[] {
  return homeSquares(player).filter((sq) => state.board[sq] === null);
}

export function marchableFrom(state: GameState, from: number): number[] {
  const p = state.board[from];
  if (!p || p.owner !== state.active) return [];
  return marchTargets(state.board, from);
}

/** All legal actions for the active player. Pass appears only when nothing else is possible. */
export function legalActions(state: GameState): Action[] {
  if (state.phase !== 'play') return [];
  const me = state.active;
  const out: Action[] = [];
  const hand = state.hands[me];
  const targets = deployTargets(state, me);
  for (const t of hand) for (const to of targets) out.push({ type: 'deploy', tile: t, to });
  state.board.forEach((p, from) => {
    if (p && p.owner === me) for (const to of marchTargets(state.board, from)) out.push({ type: 'march', from, to });
  });
  if (state.stock.length > 0) for (const t of hand) out.push({ type: 'exchange', tile: t });
  if (out.length === 0) out.push({ type: 'pass' });
  return out;
}

export function isLegal(state: GameState, action: Action): boolean {
  if (state.phase !== 'play') return false;
  const me = state.active;
  switch (action.type) {
    case 'deploy':
      return state.hands[me].includes(action.tile) && deployTargets(state, me).includes(action.to);
    case 'march':
      return marchableFrom(state, action.from).includes(action.to);
    case 'exchange':
      return state.stock.length > 0 && state.hands[me].includes(action.tile);
    case 'pass':
      return legalActions(state).every((a) => a.type === 'pass');
  }
}

export function accordCounts(state: GameState, player: Player): Record<AccordType, number> {
  const counts = { itsasan: 0, portuman: 0 };
  for (const s of state.scored[player]) counts[s.type]++;
  return counts;
}

export function hasConcord(scored: readonly { type: AccordType }[]): boolean {
  return (
    scored.length >= 3 && scored.some((s) => s.type === 'itsasan') && scored.some((s) => s.type === 'portuman')
  );
}

// ---------------------------------------------------------------------------
// Transitions. Each returns a new state and never mutates its input.

function clone(state: GameState): GameState {
  return {
    ...state,
    config: { ...state.config },
    board: state.board.map((p) => (p ? { ...p } : null)),
    hands: { ivory: [...state.hands.ivory], ebony: [...state.hands.ebony] },
    stock: [...state.stock],
    scored: { ivory: [...state.scored.ivory], ebony: [...state.scored.ebony] },
    pending: state.pending,
    chronicle: [...state.chronicle],
  };
}

function log(s: GameState, player: Player, kind: ChronicleKind, text: string) {
  const entry: ChronicleEntry = { turn: s.turn, player, kind, text };
  s.chronicle.push(entry);
}

export function applyAction(state: GameState, action: Action): GameState {
  if (state.phase !== 'play') throw new IllegalMoveError(`Cannot act during the ${state.phase} phase`);
  if (!isLegal(state, action)) throw new IllegalMoveError(`Illegal action: ${JSON.stringify(action)}`);
  const s = clone(state);
  const me = s.active;
  const name = PLAYER_NAMES[me];
  s.lastClaim = null;

  switch (action.type) {
    case 'deploy': {
      s.hands[me] = s.hands[me].filter((t) => t !== action.tile);
      s.board[action.to] = { tile: action.tile, owner: me };
      const drawn = s.stock.shift();
      if (drawn) s.hands[me].push(drawn);
      s.lastMove = { from: null, to: action.to };
      log(s, me, 'deploy', `${name} deploys ${tileName(action.tile)} to ${squareName(action.to)}`);
      return afterPlacement(s, action.to, true);
    }
    case 'march': {
      const moving = s.board[action.from]!;
      s.board[action.from] = null;
      s.board[action.to] = moving;
      s.lastMove = { from: action.from, to: action.to };
      log(
        s,
        me,
        'march',
        `${name} marches ${tileName(moving.tile)} ${squareName(action.from)}–${squareName(action.to)}`,
      );
      return afterPlacement(s, action.to, false);
    }
    case 'exchange': {
      const idx = s.hands[me].indexOf(action.tile);
      s.stock.push(action.tile); // to the bottom
      const drawn = s.stock.shift()!; // from the top
      s.hands[me][idx] = drawn; // keep the replacement in the same hand position
      s.lastMove = null;
      log(s, me, 'exchange', `${name} exchanges a tile`);
      return finishTurn(s, false);
    }
    case 'pass': {
      s.lastMove = null;
      log(s, me, 'pass', `${name} passes`);
      return finishTurn(s, false);
    }
  }
}

/** After a Deploy or March: look for Accords through the destination and open a claim phase if any. */
function afterPlacement(s: GameState, dest: number, deployed: boolean): GameState {
  const mover = s.active;
  const found = accordsThrough(s.board, dest);
  const forOpponent = found.filter((a) => a.claimant !== mover);
  const forMover = found.filter((a) => a.claimant === mover);
  if (forOpponent.length > 0) {
    s.phase = 'claim';
    s.pending = { mover, claimant: other(mover), stage: 'non-active', options: forOpponent, deferred: forMover, deployed };
  } else if (forMover.length > 0) {
    s.phase = 'claim';
    s.pending = { mover, claimant: mover, stage: 'active', options: forMover, deferred: [], deployed };
  } else {
    return finishTurn(s, deployed);
  }
  return commit(s);
}

export function applyDecision(state: GameState, decision: Decision): GameState {
  if (state.phase !== 'claim' || !state.pending) throw new IllegalMoveError('No claim is pending');
  const s = clone(state);
  const pending = s.pending!;
  const deployed = pending.deployed;
  const claimant = pending.claimant;
  s.lastClaim = null;

  if (decision.type === 'decline') {
    log(
      s,
      claimant,
      'decline',
      `${PLAYER_NAMES[claimant]} declines ${pending.options.length > 1 ? 'the available Accords' : `the ${ACCORD_NAMES[pending.options[0].type]} Accord`}`,
    );
    if (pending.stage === 'non-active' && pending.deferred.length > 0) {
      s.pending = {
        mover: pending.mover,
        claimant: pending.mover,
        stage: 'active',
        options: pending.deferred,
        deferred: [],
        deployed,
      };
      return commit(s);
    }
    s.phase = 'play';
    s.pending = null;
    return finishTurn(s, deployed);
  }

  const accord = pending.options[decision.index];
  if (!accord) throw new IllegalMoveError(`No Accord option ${decision.index}`);
  claim(s, accord, claimant, pending.mover);
  s.phase = 'play';
  s.pending = null;
  if (hasConcord(s.scored[claimant])) {
    s.phase = 'over';
    s.result = { type: 'concord', winner: claimant };
    log(s, claimant, 'concord', `${PLAYER_NAMES[claimant]} achieves the Concord`);
    return commit(s);
  }
  return finishTurn(s, true);
}

function claim(s: GameState, accord: Accord, claimant: Player, mover: Player) {
  for (const sq of accord.squares) s.board[sq] = null;
  const scored: ScoredAccord = {
    type: accord.type,
    tiles: [...accord.tiles],
    owners: [...accord.owners],
    turn: s.turn,
    outOfTurn: claimant !== mover,
  };
  s.scored[claimant] = [...s.scored[claimant], scored];
  const appropriated = accord.owners.filter((o) => o !== claimant).length;
  s.lastClaim = {
    seq: s.seq + 1,
    type: accord.type,
    claimant,
    squares: [...accord.squares],
    tiles: [...accord.tiles],
    owners: [...accord.owners],
  };
  log(
    s,
    claimant,
    'claim',
    `${PLAYER_NAMES[claimant]} claims ${accord.type === 'itsasan' ? 'an' : 'a'} ${ACCORD_NAMES[accord.type]} Accord: ${accord.tiles.map(tileName).join(' · ')}` +
      (appropriated ? ` (appropriating ${appropriated} ${PLAYER_NAMES[other(claimant)]} tile)` : '') +
      (claimant !== mover ? ' — out of turn' : ''),
  );
}

/** End the active player's turn: update the quiet counter, check the draw rule, pass the turn. */
function finishTurn(s: GameState, productive: boolean): GameState {
  s.quietTurns = productive ? 0 : s.quietTurns + 1;
  const limit = s.config.drawQuietTurns;
  if (limit > 0 && s.quietTurns >= limit) {
    s.phase = 'over';
    s.result = { type: 'draw', reason: 'quiet' };
    log(s, s.active, 'draw', `Draw — ${limit} consecutive turns without a deployment or claim`);
    return commit(s);
  }
  s.active = other(s.active);
  s.turn += 1;
  s.phase = 'play';
  return commit(s);
}

function commit(s: GameState): GameState {
  s.seq = s.seq + 1;
  assertInvariants(s);
  return s;
}
