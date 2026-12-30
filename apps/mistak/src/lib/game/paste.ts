// Moves pasted in the Analysis board's Import (Hedge School's design 21, item 5; docs/design/34-tak-site.md, "The
// Analysis board and its starts"): a game record in PTN, finished or not, or a plain list of PTN's moves. The position
// field gives the start apart, in TPS. A Tak record names its start in a `TPS` tag, or its size in a `Size` tag: the
// shared withStartTag writes a `Position` tag, which Mistak's reader refuses, so the start goes in as Tak's own tag
// here. Moves that name no size and come with no position are of the size of the board on screen. The reader is the
// import's (takeRecord): it refuses a size, an opening or a komi that the network does not learn. A record that cannot
// be read says where, by line and column, as on the two other sites.
import { errorText } from "@abstractclass/engine/errors.ts";
import { aboutBox, pastedError, withTags } from "@abstractclass/record/record.ts";
import { editablePosition } from "../editor/position.ts";
import { RecordError, startOf, takeRecord, type GameRecord } from "./record.ts";
import { readPosition, setUpStart, writePosition } from "./tps.ts";

export interface Pasted { record: GameRecord; recordText: string }

/** A position given apart (the Import's position field, the address's `position`) as the board keeps its start, in
 *  TPS. Throws an Error that says what is wrong with it, in the board editor's words (editablePosition): a text that
 *  is no TPS, or a size that the network does not learn. The error is about the Import's position. */
export function givenStart(text: string): string {
  const p = editablePosition(text);
  if (typeof p === "string") throw aboutBox(new Error(p), "position");
  return writePosition(p);
}

/** A tag whose value goes by the board's size, in the reader (record.ts): the size's and the komi's. */
const SIZED_TAG = /^\[\s*(?:Size|Komi)\s/i;
/** The words of the shared reader for a number that does not fit. PTN counts each number, not the first alone, from the
 *  start's number and its player. */
const WRONG_NUMBER = /where the notation gives/;
/** Whether a record's text has the tag `name`, in any case, as the reader takes it. */
const hasTag = (text: string, name: string): boolean => new RegExp(`\\[\\s*${name}\\s`, "i").test(text);

/** The tags that give the pasted text its start: the position given apart (a set-up start in a `TPS` tag, an empty board
 *  as its `Size`), else the size of the board on screen when the text names none. A tag that the text has already
 *  stays the text's own, and pasted checks it against the position given. */
function startTags(text: string, start: string | undefined, size: number): Record<string, string> {
  if (hasTag(text, "TPS")) return {};
  const setUp = setUpStart(start);
  if (setUp) return { TPS: setUp };
  const read = start ? readPosition(start) : null;
  const side = read && typeof read !== "string" ? read.size : size;
  return hasTag(text, "Size") ? {} : { Size: String(side) };
}

/** The pasted text read as a record, from `position` (TPS) when the start is given apart, else from the standard start of
 *  `size`, the board's on screen, when the text names no size. The record's own start must then be that position.
 *  Throws an Error that says what is wrong, and where in the text. */
export function readPasted(text: string, position: string | null, size: number): Pasted {
  const start = position ? givenStart(position) : undefined;
  const recordText = withTags(text, startTags(text, start, size));
  let record: GameRecord;
  try {
    record = takeRecord(recordText);
  } catch (e) {
    if (!(e instanceof RecordError)) throw new Error(errorText(e));
    const problem = pastedError(e, text, recordText);
    // A position given apart gives the board's size and the numbers, so it can be the wrong one of the two boxes
    const fromStart = SIZED_TAG.test(recordText.slice(e.offset)) || WRONG_NUMBER.test(e.message);
    throw fromStart ? aboutBox(problem, undefined) : problem;
  }
  if (start && startOf(record.tags) !== start) throw new Error("the record's start is not the position that you gave");
  return { record, recordText };
}
