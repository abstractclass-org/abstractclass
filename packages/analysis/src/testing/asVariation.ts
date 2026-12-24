// The labels by edge that a review's own turns take as a variation's: for each turn of two moves, its two moves judged
// from the review's results as the view judges a variation's (ReviewView.svelte, branchLabel). So a label snapshot's test
// can compare them with the game's own (design 10).
import type { Game, GameTypes } from "../game.ts";
import type { Label } from "../labels.ts";
import { earlierIndex, judgeBranchMove, labelInTurn, valuesAfter, type Review } from "../model.ts";

/** A turn of two moves: its number, its moves' names, and their labels by edge: the game's (`game`), each move's judged
 *  alone (`alone`), and with the variation's whole turn (`variation`). `best`: the engine's best turn, by its moves' names. */
export interface TurnAsVariation {
  turn: number; moves: string[]; best: string[]; game: (Label | null)[]; alone: (Label | null)[]; variation: (Label | null)[];
}

export function turnsAsVariations<G extends GameTypes>(game: Game<G>, R: Review<G>, minVisits: number): TurnAsVariation[] {
  const { analysis, moves, positions, seconds } = R.data, opens = game.turn(positions[0]?.count ?? 0).first;
  return R.turns.filter(t => t.edges.length === 2).map(t => {
    const alone = t.edges.map(({ index: i, player, edge }) => {
      const earlier = earlierIndex(k => moves[k - 1].player, i, player, opens);
      return judgeBranchMove(game, analysis[i], valuesAfter(positions[i + 1], analysis[i + 1], R.kind, minVisits), player, edge,
                             R.kind, minVisits, seconds?.[i], earlier === undefined ? undefined : analysis[earlier]);
    });
    const played = t.edges.map(e => e.edge);
    return {
      turn: t.number, moves: played.map(m => game.moveName(m)), best: (t.best ?? []).map(m => game.moveName(m)),
      game: t.edges.map(e => e.label), alone,
      variation: alone.map((label, k) => labelInTurn(game, label, !!analysis[t.start + k]?.book && !!analysis[t.start + k + 1]?.book,
                                                     played, analysis[t.start], analysis[t.start + 1])),
    };
  });
}
