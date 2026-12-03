import { at, createGame, type GameState, type Player, type TileId, ALL_TILE_IDS } from '../src/engine';

/**
 * Build a state with a hand-arranged board. Tiles named in `board` and `hands` are pulled out of
 * the stock, so the 40-tile invariant still holds.
 */
export function arrange(opts: {
  board?: [r: number, c: number, tile: TileId, owner: Player][];
  hands?: Partial<Record<Player, TileId[]>>;
  active?: Player;
  stock?: TileId[];
  drawQuietTurns?: number;
}): GameState {
  const g = createGame({ seed: 7, drawQuietTurns: opts.drawQuietTurns ?? 20 });
  const used = new Set<TileId>();
  const board = g.board.map(() => null) as GameState['board'];
  for (const [r, c, id, owner] of opts.board ?? []) {
    board[at(r, c)] = { tile: id, owner };
    used.add(id);
  }
  const hands = { ivory: opts.hands?.ivory ?? [], ebony: opts.hands?.ebony ?? [] };
  [...hands.ivory, ...hands.ebony].forEach((id) => used.add(id));
  let stock = opts.stock ?? ALL_TILE_IDS.filter((id) => !used.has(id));
  if (opts.stock) {
    // Put the rest of the tiles after the requested stock so all 40 are accounted for.
    stock.forEach((id) => used.add(id));
    stock = [...stock, ...ALL_TILE_IDS.filter((id) => !used.has(id))];
  }
  return { ...g, board, hands, stock, active: opts.active ?? 'ivory' };
}
