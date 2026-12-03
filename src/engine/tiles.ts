import type { Rank, Suit, Tile, TileId } from './types';

export const SUITS: readonly Suit[] = ['fox', 'fern', 'grist', 'pearl'];
export const RANKS: readonly Rank[] = [1, 2, 3, 4, 5];

export const SUIT_NAMES: Record<Suit, string> = {
  fox: 'Fox',
  fern: 'Fern',
  grist: 'Grist',
  pearl: 'Pearl',
};

export const RANK_NUMERALS: Record<Rank, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };

export const RANK_TITLES: Record<Rank, string> = {
  1: 'Freeman',
  2: 'Bannerman',
  3: 'Knight',
  4: 'Reeve',
  5: 'Lord',
};

/** Build the 40-tile set: 4 suits × 5 ranks × 2 copies, each with a unique id like "fern-3b". */
function buildTiles(): Tile[] {
  const tiles: Tile[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      for (const copy of [0, 1] as const) {
        tiles.push({ id: `${suit}-${rank}${copy === 0 ? 'a' : 'b'}`, suit, rank, copy });
      }
    }
  }
  return tiles;
}

export const ALL_TILES: readonly Tile[] = buildTiles();
export const ALL_TILE_IDS: readonly TileId[] = ALL_TILES.map((t) => t.id);
export const TILE_COUNT = ALL_TILES.length;

const BY_ID = new Map<TileId, Tile>(ALL_TILES.map((t) => [t.id, t]));
const ORDER = new Map<TileId, number>(ALL_TILES.map((t, i) => [t.id, i]));

export function tile(id: TileId): Tile {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`Unknown tile id: ${id}`);
  return t;
}

export function isTileId(id: unknown): id is TileId {
  return typeof id === 'string' && BY_ID.has(id);
}

/** Canonical catalogue order, used to sort tile lists so they leak no ordering information. */
export function tileOrder(id: TileId): number {
  return ORDER.get(id) ?? -1;
}

export function tileName(id: TileId): string {
  const t = tile(id);
  return `${SUIT_NAMES[t.suit]} ${RANK_NUMERALS[t.rank]}`;
}

/** "fern-3" — identifies the suit/rank kind without the copy letter. */
export function tileKind(id: TileId): string {
  const t = tile(id);
  return `${t.suit}-${t.rank}`;
}
