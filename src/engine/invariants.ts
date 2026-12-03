import { SQUARES } from './board';
import { ALL_TILE_IDS, TILE_COUNT, isTileId } from './tiles';
import type { GameState, TileId } from './types';

/** Where every tile currently is. Used by the invariant check and by the UI's debug output. */
export function tileLocations(state: GameState): Map<TileId, string[]> {
  const seen = new Map<TileId, string[]>();
  const note = (id: TileId, where: string) => {
    const list = seen.get(id) ?? [];
    list.push(where);
    seen.set(id, list);
  };
  state.board.forEach((p, sq) => p && note(p.tile, `board:${sq}`));
  for (const pl of ['ivory', 'ebony'] as const) {
    state.hands[pl].forEach((id) => note(id, `hand:${pl}`));
    state.scored[pl].forEach((acc, i) => acc.tiles.forEach((id) => note(id, `scored:${pl}:${i}`)));
  }
  state.stock.forEach((id) => note(id, 'stock'));
  return seen;
}

/** Returns a list of problems; empty means the state is sound. */
export function checkInvariants(state: GameState): string[] {
  const errors: string[] = [];
  if (!state || typeof state !== 'object') return ['state is not an object'];
  if (state.schema !== 1) errors.push('unknown schema');
  if (!Array.isArray(state.board) || state.board.length !== SQUARES) errors.push('board must have 25 squares');
  if (errors.length) return errors;

  for (const p of state.board) {
    if (p !== null && (!isTileId(p.tile) || (p.owner !== 'ivory' && p.owner !== 'ebony'))) {
      errors.push('board contains a malformed tile');
    }
  }
  const locations = tileLocations(state);
  let total = 0;
  for (const [id, where] of locations) {
    if (!isTileId(id)) errors.push(`unknown tile id ${id}`);
    if (where.length > 1) errors.push(`tile ${id} is in ${where.length} places: ${where.join(', ')}`);
    total += where.length;
  }
  if (total !== TILE_COUNT) errors.push(`expected ${TILE_COUNT} tiles in play, found ${total}`);
  for (const id of ALL_TILE_IDS) if (!locations.has(id)) errors.push(`tile ${id} is missing`);

  for (const pl of ['ivory', 'ebony'] as const) {
    if (state.hands[pl].length > state.config.handSize) errors.push(`${pl} hand is too large`);
    for (const acc of state.scored[pl]) if (acc.tiles.length !== 3) errors.push('a scored Accord must hold 3 tiles');
  }
  if (state.phase === 'claim' && (!state.pending || state.pending.options.length === 0)) {
    errors.push('claim phase without options');
  }
  if (state.phase !== 'claim' && state.pending) errors.push('pending claim outside the claim phase');
  if (state.phase === 'over' && !state.result) errors.push('game over without a result');
  if (state.phase !== 'over' && state.result) errors.push('result recorded but game not over');
  if (!(state.quietTurns >= 0)) errors.push('quiet-turn counter is invalid');
  return errors;
}

export class InvariantError extends Error {}

export function assertInvariants(state: GameState): void {
  const errors = checkInvariants(state);
  if (errors.length) throw new InvariantError(`Game state invariant violated: ${errors.join('; ')}`);
}
