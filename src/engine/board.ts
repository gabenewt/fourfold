import type { Placed, Player, Square } from './types';

export const SIZE = 5;
export const SQUARES = SIZE * SIZE;

export const row = (sq: Square) => Math.floor(sq / SIZE);
export const col = (sq: Square) => sq % SIZE;
export const at = (r: number, c: number): Square => r * SIZE + c;
export const inBounds = (r: number, c: number) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** The central 3×3 area. */
export function isHeart(sq: Square): boolean {
  const r = row(sq);
  const c = col(sq);
  return r >= 1 && r <= 3 && c >= 1 && c <= 3;
}

/** Ivory's home edge is the bottom row (row 4); Ebony's is the top row (row 0). */
export function homeRow(player: Player): number {
  return player === 'ivory' ? SIZE - 1 : 0;
}

export function homeSquares(player: Player): Square[] {
  const r = homeRow(player);
  return Array.from({ length: SIZE }, (_, c) => at(r, c));
}

export function other(player: Player): Player {
  return player === 'ivory' ? 'ebony' : 'ivory';
}

/** Algebraic name, files a–e left to right, ranks 1–5 counted from Ivory's edge. */
export function squareName(sq: Square): string {
  return `${'abcde'[col(sq)]}${SIZE - row(sq)}`;
}

export function emptyBoard(): (Placed | null)[] {
  return Array.from({ length: SQUARES }, () => null);
}

const DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/** Rook-style destinations: any number of empty squares orthogonally, no jumping. */
export function marchTargets(board: readonly (Placed | null)[], from: Square): Square[] {
  const out: Square[] = [];
  const r0 = row(from);
  const c0 = col(from);
  for (const [dr, dc] of DIRS) {
    let r = r0 + dr;
    let c = c0 + dc;
    while (inBounds(r, c) && board[at(r, c)] === null) {
      out.push(at(r, c));
      r += dr;
      c += dc;
    }
  }
  return out;
}

/** Every straight run of three consecutive squares (horizontal or vertical) that contains `sq`. */
export function windowsThrough(sq: Square): [Square, Square, Square][] {
  const out: [Square, Square, Square][] = [];
  const r = row(sq);
  const c = col(sq);
  for (let start = c - 2; start <= c; start++) {
    if (start >= 0 && start + 2 < SIZE) out.push([at(r, start), at(r, start + 1), at(r, start + 2)]);
  }
  for (let start = r - 2; start <= r; start++) {
    if (start >= 0 && start + 2 < SIZE) out.push([at(start, c), at(start + 1, c), at(start + 2, c)]);
  }
  return out;
}

/** All 30 three-square windows on the board. */
export const ALL_WINDOWS: readonly [Square, Square, Square][] = (() => {
  const out: [Square, Square, Square][] = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c + 2 < SIZE; c++) out.push([at(r, c), at(r, c + 1), at(r, c + 2)]);
  for (let c = 0; c < SIZE; c++) for (let r = 0; r + 2 < SIZE; r++) out.push([at(r, c), at(r + 1, c), at(r + 2, c)]);
  return out;
})();
