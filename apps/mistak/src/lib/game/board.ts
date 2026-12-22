// The Analysis board's tree by link and from a record (Hedge School's design 21, item 7; docs/design/34-tak-site.md,
// "The Analysis board and its starts"). The link is the shared one (@abstractclass/analysis/boardLink.ts), with Tak's
// moves (share.ts): `/analysis#packed=…&at=…`. Each Tak board has a start, in TPS: its size's empty board, or a set-up
// position (design 34, "What the sites share", item 1). The start names the size, so the board's moves and the keys
// of its results are those of its size. The link carries the start in its tags as `Position`, and a komi as `Komi`
// (Hedge School's design 24), within the komi limit of the board's size (komi.ts).
import * as shared from "@abstractclass/analysis/boardLink.ts";
import { boardOfLine, keptKomiProblem as sharedKeptKomiProblem, type KeptBoard } from "@abstractclass/analysis/kept.ts";
import { komiLimit, TRAINED_SIZES } from "./komi.ts";
import { startOf, type GameRecord } from "./record.ts";
import { TAK_CODE } from "./share.ts";
import { readPosition, setUpStart, writePosition } from "./tps.ts";

/** A board of a record's line: a node for each of its positions, from the record's start (its `TPS` tag, or its size's
 *  empty board), at its komi. The record's reader keeps the line only, so its variations stay behind. */
export const boardOfRecord = (record: GameRecord): KeptBoard =>
  boardOfLine(record.moves, startOf(record.tags), record.komi);

/** The tags of a board's record (the Analysis board's export): its size, its komi when it has one, and its start `start`
 *  when it is a set-up start. */
export function boardTags(start: string | null, komi: number): Record<string, string> {
  const setUp = setUpStart(start), position = readPosition(start ?? "");
  return { ...(typeof position === "string" ? {} : { Size: String(position.size) }), ...(komi ? { Komi: String(komi) } : {}),
           ...(setUp ? { TPS: setUp } : {}) };
}

/** Why the board kept here cannot open at its komi, or null: a komi beyond its size's limit (komi.ts). */
const keptKomiProblem = (board: KeptBoard | null): string | null =>
  sharedKeptKomiProblem(board, komiLimit, "flats");

/** The link to a board: its tree, and the position on screen as its place on the main line (`at`, 0 at the start).
 *  `via` names the site's own page that made the link (an analysis file), for the board's notice when it fails. */
export const boardLink = (origin: string, board: KeptBoard, at: number, via?: string): string =>
  shared.boardLink(origin, board, at, TAK_CODE, via);

/** A board's start in TPS's one spelling, from a link's `Position` tag or a file's board, which `what` names. Throws
 *  when there is no start, or a start that is not a position of a size that the network learns. */
export function boardStart(position: string | undefined, what: string): string {
  if (position === undefined) throw new Error(`${what} has no position`);
  const read = readPosition(position);
  if (typeof read === "string") throw new Error(`the position of ${what} is not TPS: ${read}`);
  if (!TRAINED_SIZES.includes(read.size)) {
    throw new Error(`the board of ${what} is ${read.size} × ${read.size}: the engine learned the sizes ` +
                    `${TRAINED_SIZES.map(n => `${n} × ${n}`).join(" and ")} only`);
  }
  return writePosition(read);
}

/** Why the board kept here cannot open, or null: no start of a size that the network learns, or a komi beyond its
 *  size's limit (komi.ts). The Analysis board's notice names it "your analysis" (keptBoardNotice). */
export function keptBoardProblem(board: KeptBoard | null): string | null {
  if (!board) return null;
  try {
    boardStart(board.start, "your analysis");
  } catch (e) {
    return (e as Error).message;
  }
  return keptKomiProblem(board);
}

/** A board from a link's `packed` and `at`. Throws an Error that says what is wrong with the link, also for a komi
 *  beyond its size's limit (komi.ts). */
export const readBoardLink = (packed: string, at: string | null): { board: KeptBoard; at: number } =>
  shared.readBoardLink(packed, at, TAK_CODE, p => boardStart(p, "the link"), komiLimit, "flats");
