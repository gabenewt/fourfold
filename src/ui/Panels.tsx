import { useState, type ReactNode } from 'react';
import {
  ACCORD_NAMES,
  PLAYER_NAMES,
  accordCounts,
  hasConcord,
  type Accord,
  type ChronicleEntry,
  type GameConfig,
  type GameState,
  type Player,
  type TileId,
} from '../engine';
import { MoonIcon, TileFace, tileLabel } from './TileFace';

export function AccordTally({ game, player }: { game: GameState; player: Player }) {
  const c = accordCounts(game, player);
  const total = c.itsasan + c.portuman;
  const won = hasConcord(game.scored[player]);
  return (
    <div className="tally" aria-label={`${PLAYER_NAMES[player]} has ${c.itsasan} Itsasan and ${c.portuman} Portuman Accords`}>
      <span className={`tally-item ${c.itsasan ? 'has' : ''}`} title="Itsasan Accords (one suit, consecutive ranks)">
        <MoonIcon type="itsasan" /> {c.itsasan}
      </span>
      <span className={`tally-item ${c.portuman ? 'has' : ''}`} title="Portuman Accords (three suits, one rank)">
        <MoonIcon type="portuman" /> {c.portuman}
      </span>
      <span className="tally-total" title="The Concord needs three Accords including both kinds">
        {won ? 'Concord' : `${Math.min(total, 3)}/3`}
      </span>
    </div>
  );
}

export function PlayerStrip({
  game,
  player,
  label,
  showCount,
  active,
}: {
  game: GameState;
  player: Player;
  label: string;
  showCount: boolean;
  active: boolean;
}) {
  return (
    <section className={`strip strip-${player} ${active ? 'is-active' : ''}`} aria-label={`${PLAYER_NAMES[player]} summary`}>
      <span className={`allegiance-chip chip-${player}`} aria-hidden="true" />
      <span className="strip-name">
        {PLAYER_NAMES[player]}
        <span className="strip-role">{label}</span>
      </span>
      {showCount && (
        <span className="concealed" title="Concealed tiles in hand">
          {Array.from({ length: game.hands[player].length }, (_, i) => (
            <span key={i} className="tile-back" />
          ))}
          <span className="sr-only">{game.hands[player].length} concealed tiles</span>
        </span>
      )}
      <AccordTally game={game} player={player} />
    </section>
  );
}

export function Hand({
  tiles,
  selected,
  disabled,
  onSelect,
}: {
  tiles: readonly TileId[];
  selected: TileId | null;
  disabled: boolean;
  onSelect: (id: TileId) => void;
}) {
  return (
    <div className="hand" role="group" aria-label="Your concealed hand">
      {tiles.map((id) => (
        <button
          type="button"
          key={id}
          className={`hand-tile ${selected === id ? 'selected' : ''}`}
          aria-pressed={selected === id}
          aria-label={tileLabel(id)}
          disabled={disabled}
          onClick={() => onSelect(id)}
        >
          <TileFace id={id} />
        </button>
      ))}
      {tiles.length === 0 && <p className="hand-empty">Your hand is empty.</p>}
    </div>
  );
}

export function MiniTiles({ tiles, owners }: { tiles: readonly TileId[]; owners?: readonly Player[] }) {
  return (
    <span className="mini-tiles">
      {tiles.map((t, i) => (
        <span key={t} className="mini-tile">
          <TileFace id={t} owner={owners?.[i] ?? null} />
        </span>
      ))}
    </span>
  );
}

export function ClaimPrompt({
  game,
  focus,
  onFocus,
  onClaim,
  onDecline,
  you,
}: {
  game: GameState;
  /** In a game against the computer, the human's side, so the prompt can say "you". */
  you: Player | null;
  focus: number;
  onFocus: (i: number) => void;
  onClaim: (i: number) => void;
  onDecline: () => void;
}) {
  const p = game.pending!;
  const isYou = you === p.claimant;
  const who = isYou ? 'you' : PLAYER_NAMES[p.claimant];
  const whose = isYou ? 'your' : `${PLAYER_NAMES[p.claimant]}’s`;
  const mover = you === p.mover ? 'Your' : `${PLAYER_NAMES[p.mover]}’s`;
  const some = p.options.length > 1 ? 'Accords' : 'an Accord';
  const intro =
    p.stage === 'non-active'
      ? `${mover} move formed ${some} that ${who} ${isYou ? 'control' : 'controls'}, so ${who} ${isYou ? 'choose' : 'chooses'} first.`
      : `${mover} move formed ${some} ${who} ${isYou ? 'control' : 'controls'}.`;
  return (
    <div className="claim" role="region" aria-live="polite" aria-label="Accord claim">
      <h2 className="claim-title">
        {p.options.length > 1 ? 'Accords available' : `${ACCORD_NAMES[p.options[0].type]} Accord available`} to {who}
      </h2>
      <p className="claim-intro">{intro} Claiming moves all three tiles from the board into {whose} collection.{p.options.length > 1 ? ' Only one may be claimed.' : ''}</p>
      <ul className="claim-options">
        {p.options.map((a: Accord, i: number) => (
          <li key={a.squares.join('-')} className={focus === i ? 'focused' : ''}>
            <button type="button" className="claim-option" onClick={() => onFocus(i)} aria-pressed={focus === i}>
              <MoonIcon type={a.type} size={18} />
              <span className="claim-type">{ACCORD_NAMES[a.type]}</span>
              <MiniTiles tiles={a.tiles} owners={a.owners} />
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onClaim(i)}>
              Claim
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-quiet" onClick={onDecline}>
        Decline
      </button>
    </div>
  );
}

export function Chronicle({ entries }: { entries: readonly ChronicleEntry[] }) {
  if (entries.length === 0) return <p className="chronicle-empty">No moves yet. Ivory begins.</p>;
  return (
    <ol className="chronicle" reversed>
      {[...entries].reverse().map((e, i) => (
        <li key={entries.length - i} className={`chron chron-${e.kind} chron-${e.player}`}>
          <span className="chron-turn">{e.turn}</span>
          <span>{e.text}</span>
        </li>
      ))}
    </ol>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="btn btn-quiet" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function NewGameForm({ current, onStart }: { current: GameConfig; onStart: (c: Partial<GameConfig>) => void }) {
  const [mode, setMode] = useState(current.mode);
  const [human, setHuman] = useState<Player>(current.human);
  const [quiet, setQuiet] = useState(current.drawQuietTurns);
  return (
    <form
      className="new-game"
      onSubmit={(e) => {
        e.preventDefault();
        onStart({ mode, human, drawQuietTurns: quiet });
      }}
    >
      <fieldset>
        <legend>Opponent</legend>
        <label>
          <input type="radio" name="mode" checked={mode === 'computer'} onChange={() => setMode('computer')} /> The computer
        </label>
        <label>
          <input type="radio" name="mode" checked={mode === 'local'} onChange={() => setMode('local')} /> Another player on this device
        </label>
      </fieldset>
      {mode === 'computer' && (
        <fieldset>
          <legend>You play</legend>
          <label>
            <input type="radio" name="side" checked={human === 'ivory'} onChange={() => setHuman('ivory')} /> Ivory (moves first)
          </label>
          <label>
            <input type="radio" name="side" checked={human === 'ebony'} onChange={() => setHuman('ebony')} /> Ebony
          </label>
        </fieldset>
      )}
      <fieldset>
        <legend>Draw rule</legend>
        <label className="inline">
          Draw after
          <input
            type="number"
            min={0}
            max={200}
            value={quiet}
            onChange={(e) => setQuiet(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
          />
          quiet turns <span className="hint">(0 = never)</span>
        </label>
      </fieldset>
      <p className="hint">Starting a new game replaces the game in progress.</p>
      <button type="submit" className="btn btn-primary">
        Begin
      </button>
    </form>
  );
}
