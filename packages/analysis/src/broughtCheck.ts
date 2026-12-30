// The engine's check of a board brought to the Analysis board, before it replaces the board kept in the browser
// (design 21): Cyanotype's and Mistak's pages check all that is brought here (broughtProblem), and Hedge School's a
// link's and a file's lines (linesProblem). The board's load finds the refused moves of the variations (analysis.svelte.ts,
// loadBoard), after the player chose which board to keep. The main line is checked before that question.
import type { Unreached } from "@abstractclass/engine/protocol.ts";
import { refusedGame } from "./games.ts";
import { mainLine, type KeptBoard } from "./kept.ts";

/** What was brought: a record's line, a set-up start alone, or a link's or a file's lines, and its board. */
export interface BroughtBoard<R> { kind: "record" | "position" | "link" | "file"; record?: R; board: KeptBoard }
/** A board's whole main line, its set-up start and its komi. */
export type BroughtLine = Pick<KeptBoard, "main" | "start" | "komi">;

/** A site's checks by the engine's rules, each with the problem that refuses the board, or null. They throw when the
 *  engine failed (EngineFailed). `start` names the start in its problem as `what` says, and `line` the move that the
 *  rules refuse, in the site's words. */
export interface BroughtChecks<R> {
  record: (record: R) => Promise<string | null>;
  start: (start: string, what: Unreached) => Promise<string | null>;
  line: (line: BroughtLine) => Promise<string | null>;
}

/** Why a link's or a file's `board` cannot open, or null: its set-up start `setUp`, if any, then its main line, which
 *  the board shows first and which must be whole. A refused move in a variation is no problem here: the board opens
 *  without it (loadBoard). An engine that fails in the start's check throws. One that fails in the main line's check
 *  refuses nothing: the board opens, its load meets the engine again and shows a failure there, and `unchecked` gets this
 *  failure for the opening's one report (boardOpens). */
export async function linesProblem(board: KeptBoard, setUp: string | null | undefined,
                                   checks: Pick<BroughtChecks<never>, "start" | "line">,
                                   unchecked: (e: unknown) => void): Promise<string | null> {
  const problem = setUp ? await checks.start(setUp, "its start") : null, main = mainLine(board.nodes, board.main);
  if (problem || !main.length) return problem;
  try {
    return await checks.line({ main, start: board.start, komi: board.komi });
  } catch (e) {
    unchecked(e);
    return null;
  }
}

/** Why the board brought, `b`, cannot open: its problem for the notice, and the error that the failure counts by
 *  (games.ts, loadFailure). Both are null when it can open, and when nothing was brought. A record is checked from its
 *  start, and else the set-up start `setUp`, if any. The notice says what cannot open, so the problem names the start
 *  by it: "this position: no game can reach it", "this link: no game can reach its start". An engine that fails in
 *  the check refuses nothing, but the board brought does not open either: `failed` reports the failure, and gives the
 *  site's line for it. `unchecked` is linesProblem's, for a link's or a file's main line. */
export async function broughtProblem<R>(b: BroughtBoard<R> | undefined, setUp: string | null | undefined,
                                        checks: BroughtChecks<R>, failed: (e: unknown) => string,
                                        unchecked: (e: unknown) => void):
    Promise<{ problem: string | null; error: unknown }> {
  if (!b) return { problem: null, error: null };
  try {
    const problem = b.record ? await checks.record(b.record)
      : b.kind === "link" || b.kind === "file" ? await linesProblem(b.board, setUp, checks, unchecked)
      : setUp ? await checks.start(setUp, "it") : null;
    return { problem, error: problem ? refusedGame(new Error(problem)) : null };
  } catch (e) {
    return { problem: failed(e), error: e };
  }
}
