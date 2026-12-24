// A line of the view as Cyanotype's board draws it (board/Board.svelte), for the review's board (ReviewBoard.svelte) and
// the image of a line (board/image.ts).
import type { LineMove } from "@abstractclass/review/game.ts";
import type { BoardLineMove } from "../board/Board.svelte";
import { boardMove } from "../board/described.ts";
import type { Hand } from "../board/position.ts";
import { moveName } from "../game/notation.ts";
import { engineStep, moveBefore, type Blueprints } from "./blueprints.ts";

/** A line as the board draws it, from the hands `hands` where it starts: each move that the rules have played with
 *  what it did and the hands after it, and the others where they stand. */
export function boardLine(line: readonly LineMove<Blueprints>[], hands: readonly [Hand, Hand]): BoardLineMove[] {
  let before = hands;
  return line.map(l => {
    if (!l.step) return { move: moveBefore(l.move, l.player, before) };
    const move = boardMove(engineStep(moveName(l.move), l.player, l.step), before, "after");
    before = l.step.blueprints;
    return { move, hands: l.step.blueprints };
  });
}
