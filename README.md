# Fourfold

*Chess positions. Mahjong combinations. Political allegiances.*

A browser prototype of **Fourfold**, the abstract strategy game of Atlas on the planet Holm (*The Holm Chronicles*).
Version 0.1, built for mechanical reliability and playtesting rather than polish.

- Single player against a computer opponent, or two players on one device (with a pass-device screen)
- Game state survives refreshes, closing the tab, and iOS backgrounding
- Undo, legal-move indicators, automatic Accord detection with explicit Claim / Decline, a move chronicle, built-in rules

## Running it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # engine, session, persistence and computer-opponent tests
npm run simulate     # 200 computer-vs-computer games → docs/simulation.md
npm run simulate -- 500 40   # 500 games, draw after 40 quiet turns
npm run build        # static site in dist/
```

The build uses relative paths, so `dist/` can be served from any static host or sub-path.
`.github/workflows/pages.yml` runs the tests, builds, and deploys to GitHub Pages on every push to `main`
(enable Pages → "GitHub Actions" in the repository settings).

## Structure

```
src/engine/        Pure game logic. No DOM, no React.
  types.ts         All state is plain JSON-serialisable data
  tiles.ts         The 40 tiles; each physical tile has a unique id ("fern-3a", "fern-3b")
  board.ts         Coordinates, the Heart, home edges, rook movement, 3-square windows
  accords.ts       Itsasan / Portuman classification, majority, detection through a square
  game.ts          createGame, legalActions, applyAction, applyDecision (claim/decline), victory, draw
  invariants.ts    40-tile conservation and other checks, run after every transition
  session.ts       Undo stack + the single command reducer the UI and computer go through
  persistence.ts   localStorage save/load with validation and recovery
  view.ts          PlayerView: exactly what one player may know
  ai.ts            Heuristic computer opponent (sees only a PlayerView)
src/ui/            React components; they hold no game state of their own
src/App.tsx        Screen layout and interaction
tests/             Vitest suites
scripts/simulate.ts  Computer-vs-computer statistics
```

## Reliability design

Earlier prototypes lost tiles and reset unexpectedly, especially on iOS. This version is built around preventing that:

- **One source of truth.** The whole game is one `GameState` object held in a single reducer. Components render it; they never keep their own copy of the board.
- **Atomic, validated transitions.** Every rule function returns a new state and never mutates its input. After each transition the engine checks that all 40 tiles exist exactly once across board, hands, stock and collections. A transition that fails any check is rejected and the previous state stays in place.
- **Stale-command guard.** Every command carries the `seq` number of the state it was decided against. If the computer's timer fires twice, React re-runs an effect, or the player undoes while the computer is thinking, the stale command is ignored. A test dispatches the same computer move twice and confirms it applies once.
- **UI state is keyed to `seq`.** A selected tile or focused Accord option is ignored once the game moves on, so it can never refer to a tile that has left.
- **Persistence.** The session (game plus undo history) is saved after every change and again on `pagehide`/`visibilitychange`, which iOS fires before discarding a background tab. On load the save is fully validated. If the game is invalid it is kept under `fourfold.session.v1.unreadable` for diagnosis and a new game starts with a visible notice. Invalid undo history is dropped and the game kept. A game only resets when the player chooses New game.
- **No drag-and-drop.** All interaction is tap-to-select, tap-to-place with ordinary buttons, which behaves the same on touch and mouse.

## Implementation decisions

Where the brief left room for interpretation, this is what the prototype does:

| Topic | Decision |
|---|---|
| Orientation | Ivory's home edge is row 1 (bottom), Ebony's row 5 (top). The board rotates so whoever is viewing has their home edge at the bottom. Squares use a–e / 1–5 counted from Ivory's side. |
| Which Accords are offered | Only three-square windows through the **destination** of a Deploy or March. Vacating a square never creates an offer. A formation that already stood on the board is offered again if a move lands on one of its squares. |
| Majority | Three tiles between two players always gives exactly one claimant, so each Accord has a single eligible player. |
| Offer order | The non-active player chooses first from the Accords they control. If they decline or have none, the mover chooses from theirs. If the non-active player claims, the mover gets nothing this move. |
| Quiet-turn counter | Counts individual turns. March, Exchange and Pass are quiet. A Deploy resets it even if the resulting Accord is declined. Any claim resets it, including an out-of-turn one. A draw is declared at the end of the turn that reaches the limit (default 20; set per game, 0 disables). |
| Exchange | The tile goes to the bottom of the stock and the top tile is drawn, so even with one tile left you get a different tile. The replacement takes the same hand position. The chronicle records only "exchanges a tile". |
| Empty stock | Deploy still works, with no replacement, so the hand shrinks. Exchange is unavailable. Pass is offered only when no Deploy, March or Exchange is possible. |
| Turn after a claim | Claiming, or declining, ends the mover's turn as usual, whoever claimed. |
| Victory | Checked immediately after every claim. The Concord ends the game at once, even out of turn. |
| Undo | In a local game it steps back one decision. Against the computer it rewinds to the human's previous decision, skipping the computer's moves. History is capped at 120 steps. Snapshots store only the chronicle's length, which keeps saves small. |
| Allegiance display | Three independent cues: a light or dark frame, a hollow or solid corner pip, and the accessible label. None depends on suit colour. Undeployed tiles in hand have a neutral wooden frame. |
| Computer claims | The computer always claims when offered: it chooses a winning Accord first, then one of the type it lacks, then the one that takes more opposing tiles. |
| Hidden information | The computer receives a `PlayerView`: its own hand, the board, collections, counts, and the unseen tiles in catalogue order. A test confirms the view is identical when the opponent's hand and the stock order are swapped. |

## Computer opponent

A one-ply heuristic (`src/engine/ai.ts`, weights in `DEFAULT_WEIGHTS`). For each legal action it scores:

1. Any Accord the move forms, and who gets to claim it. Handing the opponent first refusal is heavily penalised. A winning claim is always taken.
2. The opponent's best reply. Their marches are fully known; their deployments are weighted by the hypergeometric probability that their concealed hand holds the needed tile.
3. Its own follow-up threats, with a bonus for two independent threats, which cannot both be blocked.
4. Open two-tile formations in the Heart (its own, and the opponent's to block), tiles in the Heart, development, crowding, and a little pressure to deploy as the quiet counter rises.

It beats a random player in 72% of games (28% draws, 0 losses) and a "greedy" version of itself that ignores threats in 55% (42% draws, 3% losses). It does no real search, so a patient human should find it beatable.

## Playtesting findings (simulation)

Full numbers are in [docs/simulation.md](docs/simulation.md) (500 games, 20-turn draw rule) and [docs/simulation-quiet40.md](docs/simulation-quiet40.md).

| | 20 quiet turns | 40 quiet turns |
|---|---|---|
| Ivory (first player) wins | 17.8% | 19.2% |
| Ebony wins | 14.6% | 16.8% |
| Draws | 67.6% | 64.0% |
| Average length (individual turns) | 110 | 139 |
| Itsasan share of claims | 14.8% | — |
| Mixed-allegiance Accords | 32.8% of claims | — |
| Out-of-turn claims | 1.4% of claims | — |

What stands out:

- **Itsasan is the bottleneck, and probably the main source of draws.** Only about one claim in seven is Itsasan. In 185 of 338 drawn games a player held three or more Accords but lacked one type, and 37% of player-games ended with two or more Accords all of the same type. The count of completing tiles explains much of it: an open Portuman pair can be finished by four tiles (two suits × two copies), an open Itsasan pair by only two, and only in the right position.
- **The draw rate is not mainly the quiet-turn rule.** Doubling the limit to 40 barely changes it (67.6% → 64.0%). Games run out of useful material rather than time.
- **Congestion is real.** 57% of turns are taken with 15 or more tiles on the board, and in 22% of turns the player's home edge is full while they still hold tiles.
- **Exchange allows indefinite stalling.** One weight setting made both computers exchange every turn, and every game ended in a draw at turn 20 without a tile placed. Nothing in the rules discourages a player who is happy with a draw from doing this.
- **First-player advantage looks small** (17.8% vs 14.6%, n = 500). That gap is within noise.
- **Appropriation happens** (a third of all claims include an enemy tile). Out-of-turn claims are rare because the computer avoids gifting them. Human players will probably give them away more often.

These numbers come from one heuristic opponent and say as much about it as about the rules. Per the brief, **no rules were changed**. They are recorded as questions for Phase 5.

## Open mechanical questions

From the brief, with what the simulations suggest so far:

- *Are Itsasan and Portuman comparably difficult?* No, by a wide margin (≈15% vs 85% of claims). Worth testing with humans before considering changes, such as letting Itsasan ranks be in any order, adding copies, or a lower threshold for one type.
- *Are frequent draws a result of computer strategy or mechanical design?* The draw rate falls as the computer gets stronger (90% → 68% during development), so strategy matters. But most remaining draws are the type bottleneck, which looks mechanical.
- *Is the 5×5 board too restrictive?* Congestion figures suggest pressure. The Heart rule already rules out the home edges and outer files as Accord lines.
- *Should Exchange be limited?* See the stalling finding above.
- *Is three Accords a satisfying threshold?* Decisive games average about 92 individual turns.

## Known limitations

- Verified in a Chromium-based browser at desktop size and at an emulated 375×812 phone viewport. **Not yet checked on a real iPhone in Safari.** That is the most important check left before playtesting.
- Two tabs open on the same game will overwrite each other's saves.
- Undo can be used to see which tile a deployment would draw. That is acceptable for a playtest build.
- Sound and animation are minimal by design. The only effect is a short rise-and-fade when Accord tiles are claimed, so their removal reads as intentional.
