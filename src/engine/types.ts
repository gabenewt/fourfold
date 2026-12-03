// Core data types for Fourfold. Everything here is plain JSON-serialisable data,
// so a GameState can be persisted, cloned and compared without special handling.

export type Suit = 'fox' | 'fern' | 'grist' | 'pearl';
export type Rank = 1 | 2 | 3 | 4 | 5;
export type Player = 'ivory' | 'ebony';
export type TileId = string;
/** Board index 0..24, row-major. Row 0 is Ebony's home edge, row 4 is Ivory's. */
export type Square = number;

export interface Tile {
  id: TileId;
  suit: Suit;
  rank: Rank;
  /** Which of the two physical copies (0 or 1). */
  copy: 0 | 1;
}

export interface Placed {
  tile: TileId;
  owner: Player;
}

export type AccordType = 'itsasan' | 'portuman';

export interface Accord {
  type: AccordType;
  squares: [Square, Square, Square];
  tiles: [TileId, TileId, TileId];
  owners: [Player, Player, Player];
  /** The player controlling at least two of the three tiles. */
  claimant: Player;
}

export interface ScoredAccord {
  type: AccordType;
  tiles: TileId[];
  owners: Player[];
  turn: number;
  /** True when the claimant was not the player who made the triggering move. */
  outOfTurn: boolean;
}

export type GameMode = 'computer' | 'local';

export interface GameConfig {
  mode: GameMode;
  /** In computer mode, the side the human plays. Ignored in local mode. */
  human: Player;
  /** Draw after this many consecutive quiet turns. 0 disables the rule. */
  drawQuietTurns: number;
  /** Seed for the shuffle, so any game can be reproduced. */
  seed: number;
  handSize: number;
}

export type Action =
  | { type: 'deploy'; tile: TileId; to: Square }
  | { type: 'march'; from: Square; to: Square }
  | { type: 'exchange'; tile: TileId }
  | { type: 'pass' };

export type Decision = { type: 'claim'; index: number } | { type: 'decline' };

export interface PendingClaim {
  /** The player whose Deploy or March created the formation(s). */
  mover: Player;
  /** The player currently being offered the claim. */
  claimant: Player;
  stage: 'non-active' | 'active';
  /** Accords the current claimant may choose between. */
  options: Accord[];
  /** Accords the mover may claim if the non-active player declines. */
  deferred: Accord[];
  /** Whether the triggering move was a Deploy (affects the quiet-turn counter). */
  deployed: boolean;
}

export type Result =
  | { type: 'concord'; winner: Player }
  | { type: 'draw'; reason: 'quiet' };

export type ChronicleKind = 'deploy' | 'march' | 'exchange' | 'pass' | 'claim' | 'decline' | 'concord' | 'draw';

export interface ChronicleEntry {
  turn: number;
  player: Player;
  kind: ChronicleKind;
  text: string;
}

export interface LastClaim {
  /** seq of the state in which the claim happened; lets the UI key its removal animation. */
  seq: number;
  type: AccordType;
  claimant: Player;
  squares: Square[];
  tiles: TileId[];
  owners: Player[];
}

export interface GameState {
  schema: 1;
  config: GameConfig;
  board: (Placed | null)[];
  hands: Record<Player, TileId[]>;
  /** Index 0 is the top of the stock. */
  stock: TileId[];
  scored: Record<Player, ScoredAccord[]>;
  active: Player;
  /** 1-based number of the current individual player turn. */
  turn: number;
  quietTurns: number;
  phase: 'play' | 'claim' | 'over';
  pending: PendingClaim | null;
  result: Result | null;
  chronicle: ChronicleEntry[];
  lastMove: { from: Square | null; to: Square } | null;
  lastClaim: LastClaim | null;
  /** Increments on every successful transition. Used to reject stale or duplicate commands. */
  seq: number;
}
