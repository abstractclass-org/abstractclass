// The one maker of positions for the unit tests: a whole position, never a cast of the fields that the code read when
// the test was written. A rule that reads another field then finds it (abscls-l05f.51).
import { madeBoard, readPosition } from "#lib/editor/position.ts";
import { STANDARD_START } from "#lib/engine/notation.ts";
import type { Position } from "../enclosure.ts";

/** The standard start with the fields that a case sets. The edges played (`count`) give the mover and the edges left,
 *  as the notation's turns do. The board stays the start's where the case sets none. */
export function positionAt(set: Partial<Position> = {}): Position {
  const count = set.count ?? 0;
  return { ...madeBoard({ ...readPosition(STANDARD_START), count }), count, ...set };
}
