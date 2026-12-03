import { MiniTiles } from './Panels';
import { MoonIcon } from './TileFace';

export function Rules() {
  return (
    <article className="rules">
      <p className="rules-lede">
        <em>Chess positions. Mahjong combinations. Political allegiances.</em> Fourfold is played across Atlas, from
        tavern tables to the halls of the Houses. You do not capture your rival’s tiles — you draw them into your own
        Accords.
      </p>

      <h3>The pieces</h3>
      <p>
        Forty tiles: four suits — <b>Fox</b>, <b>Fern</b>, <b>Grist</b> and <b>Pearl</b> — each ranked I to V (Freeman,
        Bannerman, Knight, Reeve, Lord), two of each. Rank does not affect movement.
      </p>
      <p>
        A tile’s suit and its allegiance are separate. When you deploy a tile it becomes yours: <b>Ivory</b> tiles have a
        light frame and a hollow corner mark, <b>Ebony</b> tiles a dark frame and a solid mark.
      </p>

      <h3>The board</h3>
      <p>
        A 5×5 board, empty at the start. The central 3×3 is <b>the Heart</b>. Your <b>home edge</b> is the row nearest
        you. Each player holds five concealed tiles; thirty form the stock. Ivory moves first.
      </p>

      <h3>On your turn, do one thing</h3>
      <ul>
        <li>
          <b>Deploy</b> — place a tile from your hand on an empty square of your home edge, then draw a replacement.
        </li>
        <li>
          <b>March</b> — move one of your tiles any distance in a straight line, up, down, left or right, through empty
          squares only. No diagonals, no jumping, no capturing.
        </li>
        <li>
          <b>Exchange</b> — return a tile from your hand to the bottom of the stock and draw the top one. Not possible once
          the stock is empty.
        </li>
      </ul>
      <p>If nothing is possible, you pass.</p>

      <h3>Accords</h3>
      <p>
        Three tiles in consecutive squares in a straight row or column (never diagonal), with at least one in the Heart.
      </p>
      <p>
        <MoonIcon type="itsasan" /> <b>Itsasan</b>, after the water moon: one suit, three consecutive ranks in order.
      </p>
      <p className="rules-example">
        <MiniTiles tiles={['fern-1a', 'fern-2a', 'fern-3a']} /> <MiniTiles tiles={['pearl-5a', 'pearl-4a', 'pearl-3a']} />
      </p>
      <p>
        <MoonIcon type="portuman" /> <b>Portuman</b>, after the volcanic moon: three different suits of the same rank, in
        any order.
      </p>
      <p className="rules-example">
        <MiniTiles tiles={['fox-3a', 'fern-3a', 'pearl-3a']} />
      </p>

      <h3>Claiming</h3>
      <p>
        You may claim an Accord if you control <b>at least two</b> of its three tiles — the third may be your rival’s.
        The three tiles leave the board for good and join your collection.
      </p>
      <p className="rules-example">
        <MiniTiles tiles={['fern-2a', 'fern-3a', 'fern-4a']} owners={['ivory', 'ebony', 'ivory']} /> Ivory may claim this.
      </p>
      <p>
        After each Deploy or March, any Accords through the square just moved to are offered. If the move gave your rival
        control of one, <b>they choose first</b>. If they decline (or have none), the mover may claim one of theirs. Only
        one Accord is claimed per move, and nothing is claimed automatically. A declined Accord stays on the board and is
        not offered again until a later move involves it.
      </p>

      <h3>The Concord</h3>
      <p>
        You win the moment you hold <b>three Accords including at least one of each kind</b> — even if you claim the
        third on your rival’s move. Three of one kind is not enough.
      </p>

      <h3>Draws</h3>
      <p>
        For playtesting, the game is drawn after 20 consecutive turns (by either player) without a deployment or a
        claim. You can change this number when starting a new game.
      </p>
    </article>
  );
}
