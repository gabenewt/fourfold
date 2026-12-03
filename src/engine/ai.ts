// A one-ply heuristic computer opponent.
//
// It sees only a PlayerView (no opponent hand, no stock order). For each legal action it asks:
//   1. Does this move form an Accord, and who gets to claim it?
//   2. After that, what is the best Accord the opponent could form next turn?
//      (Their marches are fully known; their deployments are estimated from the unseen tiles.)
//   3. What Accords could I form on my following turn?
//   4. Small positional terms: tiles in the Heart, development, hand usefulness.

import { accordsThrough } from './accords';
import { ALL_WINDOWS, homeSquares, isHeart, marchTargets, other } from './board';
import { hasConcord } from './game';
import { tile, tileKind } from './tiles';
import type { Accord, AccordType, Action, Decision, Placed, Player, TileId } from './types';
import type { PlayerView } from './view';

type Board = (Placed | null)[];

export interface AiWeights {
  win: number;
  missingType: number;
  sameType: number;
  surplusType: number;
  appropriation: number;
  threat: number;
  potential: number;
  heart: number;
  deploy: number;
  /** Deployment penalty per tile already on the board beyond `crowdStart`. */
  crowding: number;
  crowdStart: number;
  /** Weight of a second, independent threat in my potential. */
  secondThreat: number;
  /** Value of an open two-tile formation (a pair waiting for its third tile). */
  structure: number;
  /** Extra deployment bonus per quiet turn, so the computer avoids drifting into a draw. */
  quietPressure: number;
  noise: number;
}

export const DEFAULT_WEIGHTS: AiWeights = {
  win: 10000,
  missingType: 450,
  sameType: 300,
  surplusType: 120,
  appropriation: 25,
  threat: 0.9,
  potential: 0.3,
  heart: 6,
  deploy: 10,
  crowding: 4,
  crowdStart: 12,
  secondThreat: 0.6,
  structure: 30,
  quietPressure: 2,
  noise: 4,
};

interface Ctx {
  me: Player;
  /** Kind ("fern-3") → number of copies the opponent might hold or draw. */
  unseenByKind: Map<string, number>;
  handKinds: Set<string>;
  opp: Player;
  scored: Record<Player, AccordType[]>;
  /** One representative unseen tile id per suit/rank kind, with how many of that kind are unseen. */
  unseenKinds: { id: TileId; count: number }[];
  unseenTotal: number;
  oppHand: number;
  w: AiWeights;
}

/** How much an Accord of `type` is worth to a player who already holds `held`. */
function accordValue(held: readonly AccordType[], type: AccordType, w: AiWeights): number {
  if (hasConcord([...held, type].map((t) => ({ type: t })))) return w.win;
  const same = held.filter((t) => t === type).length;
  if (same === 0) return w.missingType;
  if (same === 1 && held.length < 2) return w.sameType;
  return w.surplusType;
}

function bestFor(accords: readonly Accord[], player: Player, ctx: Ctx): { accord: Accord; value: number } | null {
  let best: { accord: Accord; value: number } | null = null;
  for (const a of accords) {
    const v =
      accordValue(ctx.scored[player], a.type, ctx.w) +
      a.owners.filter((o) => o !== player).length * ctx.w.appropriation;
    if (!best || v > best.value) best = { accord: a, value: v };
  }
  return best;
}

/**
 * Value to `mover` of having just placed a tile at `dest`. Positive if the mover would claim,
 * negative if the opponent gets first refusal on something (they would take it).
 */
function placementValue(board: Board, dest: number, mover: Player, ctx: Ctx): number {
  const found = accordsThrough(board, dest);
  if (found.length === 0) return 0;
  const rival = other(mover);
  const forRival = found.filter((a) => a.claimant === rival);
  if (forRival.length) return -bestFor(forRival, rival, ctx)!.value;
  return bestFor(found, mover, ctx)!.value;
}

/** Best Accord gain `player` can reach with one march, given the board. */
function bestMarchGain(board: Board, player: Player, ctx: Ctx): number {
  let best = 0;
  for (let from = 0; from < board.length; from++) {
    const p = board[from];
    if (!p || p.owner !== player) continue;
    for (const to of marchTargets(board, from)) {
      board[from] = null;
      board[to] = p;
      const v = placementValue(board, to, player, ctx);
      board[to] = null;
      board[from] = p;
      if (v > best) best = v;
    }
  }
  return best;
}

/** Best Accord gain from deploying one of `hand` (known tiles). */
export function bestDeployGain(board: Board, player: Player, hand: readonly TileId[], ctx: Ctx): number {
  let best = 0;
  for (const sq of homeSquares(player)) {
    if (board[sq]) continue;
    for (const id of hand) {
      board[sq] = { tile: id, owner: player };
      const v = placementValue(board, sq, player, ctx);
      board[sq] = null;
      if (v > best) best = v;
    }
  }
  return best;
}

/** Probability that a hand of `h` unseen tiles holds at least one of `k` specific tiles out of `u`. */
function holdsProbability(u: number, k: number, h: number): number {
  if (k <= 0 || h <= 0 || u <= 0) return 0;
  let none = 1;
  for (let i = 0; i < h; i++) none *= Math.max(0, u - k - i) / (u - i);
  return 1 - none;
}

/** Expected best gain from an opponent deployment, estimated from the unseen tiles. */
function expectedOppDeployGain(board: Board, ctx: Ctx): number {
  let best = 0;
  for (const sq of homeSquares(ctx.opp)) {
    if (board[sq]) continue;
    for (const { id, count } of ctx.unseenKinds) {
      board[sq] = { tile: id, owner: ctx.opp };
      const v = placementValue(board, sq, ctx.opp, ctx);
      board[sq] = null;
      if (v > 0) {
        const ev = v * holdsProbability(ctx.unseenTotal, count, ctx.oppHand);
        if (ev > best) best = ev;
      }
    }
  }
  return best;
}

function opponentThreat(board: Board, ctx: Ctx): number {
  return Math.max(bestMarchGain(board, ctx.opp, ctx), expectedOppDeployGain(board, ctx));
}

/**
 * My prospects next turn. Counts distinct target squares, because the opponent can usually
 * block only one of them: a double threat is worth much more than a single one.
 */
function myPotential(board: Board, hand: readonly TileId[], ctx: Ctx): number {
  const byDest = new Map<number, number>();
  const note = (sq: number, v: number) => {
    if (v > (byDest.get(sq) ?? 0)) byDest.set(sq, v);
  };
  for (let from = 0; from < board.length; from++) {
    const p = board[from];
    if (!p || p.owner !== ctx.me) continue;
    for (const to of marchTargets(board, from)) {
      board[from] = null;
      board[to] = p;
      note(to, placementValue(board, to, ctx.me, ctx));
      board[to] = null;
      board[from] = p;
    }
  }
  for (const sq of homeSquares(ctx.me)) {
    if (board[sq]) continue;
    for (const id of hand) {
      board[sq] = { tile: id, owner: ctx.me };
      note(sq, placementValue(board, sq, ctx.me, ctx));
      board[sq] = null;
    }
  }
  const top = [...byDest.values()].sort((a, b) => b - a);
  return (top[0] ?? 0) + ctx.w.secondThreat * (top[1] ?? 0);
}

const HEART_WINDOWS = ALL_WINDOWS.filter((w) => w.some(isHeart));

/** Kinds ("fern-3") that would complete a window holding two tiles and one empty square. */
function completers(a: TileId, b: TileId, emptyIndex: number, posA: number, posB: number): string[] {
  const ta = tile(a);
  const tb = tile(b);
  const out: string[] = [];
  if (ta.suit === tb.suit) {
    // Ranks must step by one along the line: rank at position i = r0 + i*d.
    const d = (tb.rank - ta.rank) / (posB - posA);
    if (d === 1 || d === -1) {
      const r = ta.rank + d * (emptyIndex - posA);
      if (r >= 1 && r <= 5) out.push(`${ta.suit}-${r}`);
    }
  } else if (ta.rank === tb.rank) {
    for (const suit of ['fox', 'fern', 'grist', 'pearl']) if (suit !== ta.suit && suit !== tb.suit) out.push(`${suit}-${ta.rank}`);
  }
  return out;
}

/** Open two-tile formations in the Heart: positive for mine, negative for the opponent's. */
function structureScore(board: Board, hand: readonly TileId[], ctx: Ctx): number {
  const handKinds = new Set(hand.map(tileKind));
  let score = 0;
  for (const w of HEART_WINDOWS) {
    let empty = -1;
    const filled: number[] = [];
    for (let i = 0; i < 3; i++) {
      if (board[w[i]]) filled.push(i);
      else if (empty === -1) empty = i;
      else empty = -2;
    }
    if (filled.length !== 2 || empty < 0) continue;
    const pa = board[w[filled[0]]]!;
    const pb = board[w[filled[1]]]!;
    const needs = completers(pa.tile, pb.tile, empty, filled[0], filled[1]);
    if (!needs.length) continue;
    const mine = (pa.owner === ctx.me ? 1 : 0) + (pb.owner === ctx.me ? 1 : 0);
    const inHand = needs.some((k) => handKinds.has(k));
    const outThere = needs.reduce((n, k) => n + (ctx.unseenByKind.get(k) ?? 0), 0);
    if (mine === 2) score += ctx.w.structure * (inHand ? 1 : Math.min(1, outThere / 3) * 0.4);
    else if (mine === 0) score -= ctx.w.structure * 0.6 * Math.min(1, outThere / 2);
    else if (inHand) score += ctx.w.structure * 0.4;
  }
  return score;
}

/** Rough usefulness of a tile: how many tiles on the board it could combine with. */
function usefulness(id: TileId, board: Board): number {
  const t = tile(id);
  let score = 0;
  board.forEach((p, sq) => {
    if (!p) return;
    const o = tile(p.tile);
    const weight = isHeart(sq) ? 1.5 : 1;
    if (o.suit === t.suit && Math.abs(o.rank - t.rank) <= 2 && o.rank !== t.rank) score += weight;
    if (o.rank === t.rank && o.suit !== t.suit) score += weight;
  });
  return score;
}

function buildCtx(view: PlayerView, w: AiWeights): Ctx {
  const kinds = new Map<string, { id: TileId; count: number }>();
  for (const id of view.unseen) {
    const k = tileKind(id);
    const entry = kinds.get(k);
    if (entry) entry.count++;
    else kinds.set(k, { id, count: 1 });
  }
  return {
    me: view.me,
    unseenByKind: new Map([...kinds].map(([k, v]) => [k, v.count])),
    handKinds: new Set(view.hand.map(tileKind)),
    opp: other(view.me),
    scored: {
      ivory: view.scored.ivory.map((s) => s.type),
      ebony: view.scored.ebony.map((s) => s.type),
    },
    unseenKinds: [...kinds.values()],
    unseenTotal: view.unseen.length,
    oppHand: view.opponentHandCount,
    w,
  };
}

/** Enumerate legal actions from the view alone (mirrors game.legalActions). */
export function viewActions(view: PlayerView): Action[] {
  const out: Action[] = [];
  const targets = homeSquares(view.me).filter((sq) => view.board[sq] === null);
  for (const t of view.hand) for (const to of targets) out.push({ type: 'deploy', tile: t, to });
  view.board.forEach((p, from) => {
    if (p && p.owner === view.me) for (const to of marchTargets(view.board, from)) out.push({ type: 'march', from, to });
  });
  if (view.stockCount > 0) for (const t of view.hand) out.push({ type: 'exchange', tile: t });
  if (out.length === 0) out.push({ type: 'pass' });
  return out;
}

export function scoreAction(view: PlayerView, action: Action, ctx: Ctx): number {
  const w = ctx.w;
  const board: Board = view.board.map((p) => p);
  let hand = view.hand;
  let score = 0;
  let dest: number | null = null;

  if (action.type === 'deploy') {
    board[action.to] = { tile: action.tile, owner: ctx.me };
    hand = hand.filter((t) => t !== action.tile);
    dest = action.to;
    const onBoard = view.board.filter(Boolean).length;
    score += w.deploy - w.crowding * Math.max(0, onBoard - w.crowdStart) + w.quietPressure * view.quietTurns;
  } else if (action.type === 'march') {
    board[action.to] = board[action.from];
    board[action.from] = null;
    dest = action.to;
  } else if (action.type === 'exchange') {
    hand = hand.filter((t) => t !== action.tile);
    const avg = ctx.unseenKinds.length
      ? ctx.unseenKinds.reduce((s, k) => s + usefulness(k.id, board), 0) / ctx.unseenKinds.length
      : 0;
    score += (avg - usefulness(action.tile, board)) * 4 - 6;
  }

  // Immediate Accord consequences, then remove the claimed tiles so later terms see the real board.
  let scored = ctx.scored;
  if (dest !== null) {
    const found = accordsThrough(board, dest);
    if (found.length) {
      const forOpp = found.filter((a) => a.claimant === ctx.opp);
      const pick = forOpp.length ? bestFor(forOpp, ctx.opp, ctx)! : bestFor(found, ctx.me, ctx)!;
      const claimant = forOpp.length ? ctx.opp : ctx.me;
      score += claimant === ctx.me ? pick.value : -pick.value - 50;
      if (claimant === ctx.me && pick.value >= w.win) return 1e9; // winning move
      for (const sq of pick.accord.squares) board[sq] = null;
      scored = { ...scored, [claimant]: [...scored[claimant], pick.accord.type] };
    }
  }
  const after: Ctx = { ...ctx, scored };

  score -= w.threat * opponentThreat(board, after);
  score += w.potential * myPotential(board, hand, after);
  score += structureScore(board, hand, after);

  for (let sq = 0; sq < board.length; sq++) {
    const p = board[sq];
    if (p && isHeart(sq)) score += p.owner === ctx.me ? w.heart : -w.heart / 3;
  }
  return score;
}

export function chooseAction(view: PlayerView, rng: () => number = Math.random, w: AiWeights = DEFAULT_WEIGHTS): Action {
  const actions = viewActions(view);
  if (actions.length === 1) return actions[0];
  const ctx = buildCtx(view, w);
  let best = actions[0];
  let bestScore = -Infinity;
  for (const a of actions) {
    const s = scoreAction(view, a, ctx) + rng() * w.noise;
    if (s > bestScore) {
      bestScore = s;
      best = a;
    }
  }
  return best;
}

export function chooseDecision(view: PlayerView, w: AiWeights = DEFAULT_WEIGHTS): Decision {
  const pending = view.pending;
  if (!pending || pending.options.length === 0) return { type: 'decline' };
  const ctx = buildCtx(view, w);
  let bestIndex = 0;
  let bestValue = -Infinity;
  pending.options.forEach((a, i) => {
    const v = accordValue(ctx.scored[ctx.me], a.type, w) + a.owners.filter((o) => o !== ctx.me).length * w.appropriation;
    if (v > bestValue) {
      bestValue = v;
      bestIndex = i;
    }
  });
  // Claiming always adds an Accord and never hurts the claimant's collection, so the computer always claims.
  return { type: 'claim', index: bestIndex };
}
