// Checks a record's capture marks against what each move did (docs/design/33-cyanotype.md, item 6), as Hedge
// School's check.ts checks the cut mark. What a move did comes from the engine: describe_game gives each move's
// captured cells and points (request 23). Until the engine's browser build exists, the caller gives them. Problems
// count moves from 1, as strategyjam.org's move list does, and give the move's turn in the record (moveName).
import { moveName } from "@abstractclass/record/check.ts";
import type { ImportBox } from "@abstractclass/record/record.ts";
import { captureText, moveText, type Capture } from "./notation.ts";
import { moveTurn } from "./position.ts";
import type { GameRecord } from "./record.ts";

/** What a move did, from the engine: the opponent cells that it captured, and the points that it scored. */
export interface Effect { captured: number; points: number }

/** A move's effect from what the engine says that it did (describe_game's step): the number of the opponent cells that
 *  it captured, and its points. */
export const effectOf = (did: { captured: Record<string, unknown>; points: number }): Effect =>
  ({ captured: Object.keys(did.captured).length, points: did.points });

export interface Checked {
  problem: string | null; // what is wrong, or null when every mark is right
  captures: (Capture | null)[]; // by move: its capture mark, for the record (markCaptures)
  about?: ImportBox; // with a problem: whether the start or the moves are wrong, where the check can tell
}

/** Checks the record's marks against the moves' effects, one for each move of the record. A move's capture mark is `x`
 *  when it captures opponent cells, `x+N` when it also scores N points. */
export function checkCaptures(record: GameRecord, effects: Effect[]): Checked {
  if (effects.length !== record.moves.length) throw new Error(`${effects.length} effects for ${record.moves.length} moves`);
  const captures = effects.map(e => (e.captured > 0 || e.points > 0 ? { points: e.points } : null));
  const wrong = record.marked.findIndex((m, i) => m && captureText(m) !== captureText(captures[i]));
  if (wrong < 0) return { problem: null, captures };
  const mark = record.marked[wrong]!, actual = captures[wrong];
  const move = moveName("Move", wrong, moveText(record.moves[wrong], mark), moveTurn(record, wrong));
  const named = `${move} has the mark ${captureText(mark)}`;
  const points = (n: number) => (n ? `${n} point${n === 1 ? "" : "s"}` : "no points");
  const problem = !actual ? `${named}, but the move captures no opponent cells.`
    : `${named}. The move scores ${points(actual.points)}, so its mark is ${captureText(actual)}.`;
  return { problem, captures, about: "moves" };
}
