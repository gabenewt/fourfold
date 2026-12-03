import { ALL_TILE_IDS } from './tiles';
import type { GameConfig, PendingClaim, Placed, Player, ScoredAccord, TileId } from './types';
import type { GameState } from './types';

/**
 * What one player is entitled to know. The computer opponent only ever receives a PlayerView,
 * so it cannot use the opponent's concealed hand or the stock order even by accident.
 */
export interface PlayerView {
  me: Player;
  active: Player;
  config: GameConfig;
  board: readonly (Placed | null)[];
  hand: readonly TileId[];
  opponentHandCount: number;
  stockCount: number;
  scored: Record<Player, readonly ScoredAccord[]>;
  /** Tiles this player cannot see (opponent hand + stock), in catalogue order. */
  unseen: readonly TileId[];
  phase: GameState['phase'];
  quietTurns: number;
  /** The pending claim, only when this player is the one being offered it. */
  pending: PendingClaim | null;
  seq: number;
}

export function viewFor(state: GameState, me: Player): PlayerView {
  const opp: Player = me === 'ivory' ? 'ebony' : 'ivory';
  const visible = new Set<TileId>(state.hands[me]);
  for (const p of state.board) if (p) visible.add(p.tile);
  for (const pl of ['ivory', 'ebony'] as const) for (const a of state.scored[pl]) a.tiles.forEach((t) => visible.add(t));
  return {
    me,
    active: state.active,
    config: state.config,
    board: state.board,
    hand: [...state.hands[me]],
    opponentHandCount: state.hands[opp].length,
    stockCount: state.stock.length,
    scored: state.scored,
    unseen: ALL_TILE_IDS.filter((id) => !visible.has(id)),
    phase: state.phase,
    quietTurns: state.quietTurns,
    pending: state.pending && state.pending.claimant === me ? state.pending : null,
    seq: state.seq,
  };
}
