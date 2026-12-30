// The one maker of positions for the unit tests: the engine's fields, and the review's whole position from them, never a
// cast of the fields that the code read when the test was written. A rule that reads another field then finds it
// (abscls-l05f.51).
import type { GamePosition } from "../../board/described.ts";
import { positionOf, type Position } from "../tak.ts";

/** The engine's fields of a position of 5x5, with the stacks, the flats, the ply and the end that a test gives. */
export const fields = (over: Partial<GamePosition> = {}): GamePosition => ({
  position: "x5/x5/x5/x5/x5 1 1", size: 5, mover: "white", ply: 0, moveNumber: 1, drawClock: 0, stacks: {},
  reserves: { white: { stones: 21, capstones: 1 }, black: { stones: 21, capstones: 1 } }, flats: { white: 0, black: 0 },
  outcome: null, move: null, flattened: null, ...over,
});

/** The empty board of 5x5 with the fields that a case sets. The plies played (`count`) give the player to move. */
export function positionAt(set: Partial<Position> = {}): Position {
  const ply = set.count ?? 0;
  return { ...positionOf(fields({ ply, mover: ply % 2 ? "black" : "white" })), ...set };
}
