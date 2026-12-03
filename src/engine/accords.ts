import { ALL_WINDOWS, isHeart, windowsThrough } from './board';
import { tile } from './tiles';
import type { Accord, AccordType, Placed, Player, Square, TileId } from './types';

/** Classify three tiles in line order. Returns null if they form no Accord. */
export function classify(ids: readonly [TileId, TileId, TileId]): AccordType | null {
  const [a, b, c] = ids.map(tile);
  if (a.suit === b.suit && b.suit === c.suit) {
    const ascending = b.rank === a.rank + 1 && c.rank === b.rank + 1;
    const descending = b.rank === a.rank - 1 && c.rank === b.rank - 1;
    return ascending || descending ? 'itsasan' : null;
  }
  if (a.rank === b.rank && b.rank === c.rank && new Set([a.suit, b.suit, c.suit]).size === 3) {
    return 'portuman';
  }
  return null;
}

export function majority(owners: readonly Player[]): Player {
  const ivory = owners.filter((o) => o === 'ivory').length;
  return ivory >= 2 ? 'ivory' : 'ebony';
}

/** Evaluate one three-square window. Requires all occupied and at least one square in the Heart. */
export function evaluateWindow(board: readonly (Placed | null)[], squares: readonly [Square, Square, Square]): Accord | null {
  const p0 = board[squares[0]];
  const p1 = board[squares[1]];
  const p2 = board[squares[2]];
  if (!p0 || !p1 || !p2) return null;
  if (!isHeart(squares[0]) && !isHeart(squares[1]) && !isHeart(squares[2])) return null;
  const tiles: [TileId, TileId, TileId] = [p0.tile, p1.tile, p2.tile];
  const type = classify(tiles);
  if (!type) return null;
  const owners: [Player, Player, Player] = [p0.owner, p1.owner, p2.owner];
  return { type, squares: [squares[0], squares[1], squares[2]], tiles, owners, claimant: majority(owners) };
}

/** All valid Accords whose three squares include `sq` (the destination of the last move). */
export function accordsThrough(board: readonly (Placed | null)[], sq: Square): Accord[] {
  const out: Accord[] = [];
  for (const w of windowsThrough(sq)) {
    const a = evaluateWindow(board, w);
    if (a) out.push(a);
  }
  return out;
}

/** Every valid Accord currently on the board (used by tests and analysis, not by the turn rules). */
export function allAccords(board: readonly (Placed | null)[]): Accord[] {
  const out: Accord[] = [];
  for (const w of ALL_WINDOWS) {
    const a = evaluateWindow(board, w);
    if (a) out.push(a);
  }
  return out;
}

export function isMixedAllegiance(owners: readonly Player[]): boolean {
  return new Set(owners).size > 1;
}
