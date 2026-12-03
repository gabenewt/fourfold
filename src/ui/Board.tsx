import { col, homeRow, isHeart, row, squareName, type GameState, type Player, type Square } from '../engine';
import { TileFace, tileLabel } from './TileFace';

interface Props {
  game: GameState;
  /** When true the board is rotated so Ebony's home edge is at the bottom. */
  flipped: boolean;
  selected: Square | null;
  targets: ReadonlySet<Square>;
  /** Squares of the Accord(s) currently on offer. */
  offered: ReadonlySet<Square>;
  /** Squares of the Accord option the player is focusing on. */
  focused: ReadonlySet<Square>;
  selectable: (sq: Square) => boolean;
  onSquare: (sq: Square) => void;
}

const FILES = 'abcde';

export function Board({ game, flipped, selected, targets, offered, focused, selectable, onSquare }: Props) {
  const order = Array.from({ length: 25 }, (_, i) => (flipped ? 24 - i : i));
  const claim = game.lastClaim && game.lastClaim.seq === game.seq ? game.lastClaim : null;
  const files = flipped ? [...FILES].reverse() : [...FILES];
  const ranks = flipped ? [1, 2, 3, 4, 5] : [5, 4, 3, 2, 1];
  const homeOf = (sq: Square): Player | null =>
    row(sq) === homeRow('ivory') ? 'ivory' : row(sq) === homeRow('ebony') ? 'ebony' : null;

  return (
    <div className="board-frame">
      <div className="board-ranks" aria-hidden="true">
        {ranks.map((r) => (
          <span key={r}>{r}</span>
        ))}
      </div>
      <div className={`board ${flipped ? 'flipped' : ''}`} role="grid" aria-label="Fourfold board">
        {order.map((sq) => {
          const p = game.board[sq];
          const isTarget = targets.has(sq);
          const canSelect = selectable(sq);
          const home = homeOf(sq);
          const lastTo = game.lastMove?.to === sq;
          const lastFrom = game.lastMove?.from === sq;
          const ghost = claim ? claim.squares.indexOf(sq) : -1;
          const classes = [
            'sq',
            isHeart(sq) ? 'heart' : 'outer',
            home ? `home-${home}` : '',
            isTarget ? 'target' : '',
            selected === sq ? 'selected' : '',
            offered.has(sq) ? 'offered' : '',
            focused.has(sq) ? 'focused' : '',
            lastTo ? 'last-to' : '',
            lastFrom ? 'last-from' : '',
            canSelect ? 'selectable' : '',
          ]
            .filter(Boolean)
            .join(' ');
          const label = p
            ? `${squareName(sq)}: ${tileLabel(p.tile, p.owner)}${isTarget ? '' : ''}`
            : `${squareName(sq)}${isTarget ? ', available' : ''}`;
          const interactive = isTarget || canSelect;
          return (
            <button
              type="button"
              key={sq}
              className={classes}
              role="gridcell"
              aria-label={label}
              aria-pressed={selected === sq || undefined}
              disabled={!interactive}
              onClick={() => onSquare(sq)}
              data-square={squareName(sq)}
              style={{ gridRow: (flipped ? 4 - row(sq) : row(sq)) + 1, gridColumn: (flipped ? 4 - col(sq) : col(sq)) + 1 }}
            >
              {p && (
                <span className="tile" key={p.tile}>
                  <TileFace id={p.tile} owner={p.owner} />
                </span>
              )}
              {ghost >= 0 && claim && (
                <span className="tile ghost" key={`ghost-${claim.seq}`} aria-hidden="true">
                  <TileFace id={claim.tiles[ghost]} owner={claim.owners[ghost]} />
                </span>
              )}
              {isTarget && !p && <span className="target-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="board-files" aria-hidden="true">
        {files.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
    </div>
  );
}
