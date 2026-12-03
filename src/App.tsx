import { useEffect, useMemo, useState } from 'react';
import {
  ACCORD_NAMES,
  PLAYER_NAMES,
  canUndo,
  deployTargets,
  legalActions,
  marchableFrom,
  other,
  randomSeed,
  tileName,
  type GameConfig,
  type Player,
  type Square,
  type TileId,
} from './engine';
import { Board } from './ui/Board';
import { ClaimPrompt, Chronicle, Hand, MiniTiles, Modal, NewGameForm, PlayerStrip } from './ui/Panels';
import { Rules } from './ui/Rules';
import { MoonIcon } from './ui/TileFace';
import { useGame } from './ui/useGame';

type Selection = { seq: number; kind: 'hand'; tile: TileId } | { seq: number; kind: 'board'; square: Square };

export function App() {
  const { session, game, dispatch, decider, computerToMove, notice, dismissNotice } = useGame();
  const [rawSelection, setSelection] = useState<Selection | null>(null);
  const [rawFocus, setFocus] = useState<{ seq: number; index: number } | null>(null);
  const [modal, setModal] = useState<'rules' | 'new' | null>(null);
  const [revealed, setRevealed] = useState<Player | null>(null);

  // UI-only state is tied to the seq it was made in, so it can never outlive the game state it refers to.
  const selection = rawSelection && rawSelection.seq === game.seq ? rawSelection : null;
  const focus = rawFocus && rawFocus.seq === game.seq ? rawFocus.index : 0;

  const local = game.config.mode === 'local';
  const over = game.phase === 'over';
  const viewer: Player = local ? (decider ?? revealed ?? game.active) : game.config.human;
  const covered = local && !over && decider !== null && revealed !== decider;
  const opponent = other(viewer);
  const myDecision = !computerToMove && decider === viewer && !covered;
  const canPlay = myDecision && game.phase === 'play';
  const flipped = viewer === 'ebony';

  const targets = useMemo(() => {
    if (!canPlay || !selection) return new Set<Square>();
    if (selection.kind === 'hand') return new Set(deployTargets(game, viewer));
    return new Set(marchableFrom(game, selection.square));
  }, [canPlay, selection, game, viewer]);

  const offered = useMemo(
    () => new Set(game.phase === 'claim' ? game.pending!.options.flatMap((a) => a.squares) : []),
    [game],
  );
  const focused = useMemo(
    () => new Set(game.phase === 'claim' && myDecision ? (game.pending!.options[focus]?.squares ?? []) : []),
    [game, focus, myDecision],
  );

  const legal = useMemo(() => (canPlay ? legalActions(game) : []), [canPlay, game]);
  const mustPass = canPlay && legal.length === 1 && legal[0].type === 'pass';

  const selectable = (sq: Square) => canPlay && game.board[sq]?.owner === viewer && marchableFrom(game, sq).length > 0;

  const onSquare = (sq: Square) => {
    if (!canPlay) return;
    if (selection && targets.has(sq)) {
      const action =
        selection.kind === 'hand'
          ? ({ type: 'deploy', tile: selection.tile, to: sq } as const)
          : ({ type: 'march', from: selection.square, to: sq } as const);
      dispatch({ type: 'act', seq: game.seq, action });
      return;
    }
    if (selectable(sq)) {
      setSelection(selection?.kind === 'board' && selection.square === sq ? null : { seq: game.seq, kind: 'board', square: sq });
    }
  };

  const onHand = (id: TileId) => {
    if (!canPlay) return;
    setSelection(selection?.kind === 'hand' && selection.tile === id ? null : { seq: game.seq, kind: 'hand', tile: id });
  };

  const startNew = (c: Partial<GameConfig>) => {
    dispatch({ type: 'new', config: { ...c, seed: randomSeed() } });
    setRevealed(null);
    setModal(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal(null);
        setSelection(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const justClaimed = game.lastClaim && game.lastClaim.seq === game.seq ? game.lastClaim : null;
  const lastEntry = game.chronicle[game.chronicle.length - 1];

  let status: string;
  if (over) {
    status =
      game.result!.type === 'concord'
        ? `${PLAYER_NAMES[game.result!.winner]} achieves the Concord.`
        : `Drawn — ${game.config.drawQuietTurns} turns passed without a deployment or a claim.`;
  } else if (justClaimed && lastEntry) {
    status = [...game.chronicle].reverse().find((c) => c.kind === 'claim')?.text ?? lastEntry.text;
  } else if (computerToMove) {
    status = game.phase === 'claim' ? `${PLAYER_NAMES[decider!]} is weighing an Accord…` : `${PLAYER_NAMES[decider!]} is considering…`;
  } else if (mustPass) {
    status = 'No move is possible. You must pass.';
  } else if (selection?.kind === 'hand') {
    status = `Deploy ${tileName(selection.tile)} to a marked square on your home edge, or exchange it.`;
  } else if (selection?.kind === 'board') {
    status = `March ${tileName(game.board[selection.square]!.tile)} to a marked square.`;
  } else {
    status = 'Choose a tile from your hand to deploy, or one of your tiles on the board to march.';
  }

  const stripLabel = (p: Player) =>
    local ? (p === viewer ? 'to play' : '') : p === game.config.human ? 'you' : 'computer';

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="wordmark">Fourfold</h1>
        <nav className="topbar-actions">
          <button type="button" className="btn" onClick={() => setModal('new')}>
            New game
          </button>
          <button type="button" className="btn" onClick={() => dispatch({ type: 'undo' })} disabled={!canUndo(session)}>
            Undo
          </button>
          <button type="button" className="btn" onClick={() => setModal('rules')}>
            Rules
          </button>
        </nav>
      </header>

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button type="button" className="btn btn-quiet" onClick={dismissNotice}>
            Dismiss
          </button>
        </div>
      )}

      <main className="layout">
        <div className="play-col">
          <PlayerStrip game={game} player={opponent} label={stripLabel(opponent)} showCount active={decider === opponent} />

          <div className="board-area">
            <Board
              game={game}
              flipped={flipped}
              selected={selection?.kind === 'board' ? selection.square : null}
              targets={targets}
              offered={offered}
              focused={focused}
              selectable={selectable}
              onSquare={onSquare}
            />
            {over && (
              <div className="result-banner" role="status">
                <p className="result-title">{game.result!.type === 'concord' ? 'The Concord' : 'A Draw'}</p>
                <p>{status}</p>
                <button type="button" className="btn btn-primary" onClick={() => setModal('new')}>
                  New game
                </button>
              </div>
            )}
          </div>

          <div className="prompt">
            {game.phase === 'claim' && myDecision ? (
              <ClaimPrompt
                game={game}
                you={local ? null : game.config.human}
                focus={focus}
                onFocus={(i) => setFocus({ seq: game.seq, index: i })}
                onClaim={(i) => dispatch({ type: 'decide', seq: game.seq, decision: { type: 'claim', index: i } })}
                onDecline={() => dispatch({ type: 'decide', seq: game.seq, decision: { type: 'decline' } })}
              />
            ) : (
              !over && (
                <p className={`status-line ${justClaimed ? 'announce' : ''} ${computerToMove ? 'waiting' : ''}`} aria-live="polite">
                  {status}
                </p>
              )
            )}
          </div>

          <PlayerStrip game={game} player={viewer} label={stripLabel(viewer)} showCount={false} active={decider === viewer} />
          <Hand
            tiles={covered ? [] : game.hands[viewer]}
            selected={selection?.kind === 'hand' ? selection.tile : null}
            disabled={!canPlay}
            onSelect={onHand}
          />
          <div className="actions">
            <button
              type="button"
              className="btn"
              disabled={!canPlay || selection?.kind !== 'hand' || game.stock.length === 0}
              onClick={() => selection?.kind === 'hand' && dispatch({ type: 'act', seq: game.seq, action: { type: 'exchange', tile: selection.tile } })}
              title={game.stock.length === 0 ? 'The stock is empty' : 'Return the selected tile to the bottom of the stock and draw the top tile'}
            >
              Exchange
            </button>
            {mustPass && (
              <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: 'act', seq: game.seq, action: { type: 'pass' } })}>
                Pass
              </button>
            )}
            {selection && (
              <button type="button" className="btn btn-quiet" onClick={() => setSelection(null)}>
                Cancel
              </button>
            )}
          </div>
        </div>

        <aside className="side-col">
          <section className="card status-card" aria-label="Game status">
            <dl>
              <div>
                <dt>Turn</dt>
                <dd>{game.turn}</dd>
              </div>
              <div>
                <dt>To move</dt>
                <dd>{over ? '—' : PLAYER_NAMES[decider ?? game.active]}</dd>
              </div>
              <div>
                <dt>Stock</dt>
                <dd>{game.stock.length}</dd>
              </div>
              <div>
                <dt>Quiet turns</dt>
                <dd>
                  {game.quietTurns}
                  {game.config.drawQuietTurns > 0 ? ` / ${game.config.drawQuietTurns}` : ''}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card" aria-label="Claimed Accords">
            <h2 className="card-title">Collections</h2>
            {(['ivory', 'ebony'] as const).map((p) => (
              <div key={p} className="collection">
                <h3>
                  <span className={`allegiance-chip chip-${p}`} aria-hidden="true" /> {PLAYER_NAMES[p]}
                </h3>
                {game.scored[p].length === 0 ? (
                  <p className="hint">No Accords yet.</p>
                ) : (
                  <ul>
                    {game.scored[p].map((a, i) => (
                      <li key={i}>
                        <MoonIcon type={a.type} /> <span className="collection-type">{ACCORD_NAMES[a.type]}</span>
                        <MiniTiles tiles={a.tiles} owners={a.owners} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>

          <details className="card chronicle-card" open>
            <summary className="card-title">Chronicle</summary>
            <Chronicle entries={game.chronicle} />
          </details>
        </aside>
      </main>

      {covered && (
        <div className="pass-screen" role="dialog" aria-modal="true" aria-label={`Pass to ${PLAYER_NAMES[decider!]}`}>
          <div className="pass-card">
            <span className={`allegiance-chip big chip-${decider}`} aria-hidden="true" />
            <h2>Pass the device to {PLAYER_NAMES[decider!]}</h2>
            {game.phase === 'claim' ? (
              <p>
                {PLAYER_NAMES[game.pending!.mover]}’s move formed an Accord {PLAYER_NAMES[decider!]} may claim.
              </p>
            ) : lastEntry ? (
              <p>Last move: {lastEntry.text}.</p>
            ) : (
              <p>Ivory opens the game.</p>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setRevealed(decider)}>
              I am {PLAYER_NAMES[decider!]} — reveal my hand
            </button>
          </div>
        </div>
      )}

      {modal === 'rules' && (
        <Modal title="How to play Fourfold" onClose={() => setModal(null)}>
          <Rules />
        </Modal>
      )}
      {modal === 'new' && (
        <Modal title="New game" onClose={() => setModal(null)}>
          <NewGameForm current={game.config} onStart={startNew} />
        </Modal>
      )}
    </div>
  );
}
