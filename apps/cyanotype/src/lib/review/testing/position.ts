// The one maker of positions for the unit tests: a whole position, never a cast of the fields that the code read when
// the test was written. A rule that reads another field then finds it, and a new field of Position is an error of the
// type check here, and here alone (abscls-l05f.51).
import { moverOf } from "@abstractclass/analysis/turns.ts";
import { starsOf } from "../../board/position.ts";
import { readPosition, STANDARD_START } from "../../game/position.ts";
import type { Position } from "../blueprints.ts";

/** The standard start with the fields that a case sets. The moves played (`count`) give the mover and the moves left,
 *  as the notation's turns do. The board and the hands stay the start's where the case sets none. */
export function positionAt(set: Partial<Position> = {}): Position {
  const start = readPosition(STANDARD_START), count = set.count ?? start.ply, { player, left } = moverOf(count);
  return { ...start, scores: [0, 0], ply: count, count, player, movesLeft: left, over: false,
           stars: starsOf(start.cells), ...set };
}
