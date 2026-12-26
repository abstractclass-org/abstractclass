// The engine's check of a board brought to the Analysis board, before it replaces the board kept in the browser
// (design 21), for a site whose page checks it by its pool's rules worker: Cyanotype's and Mistak's.
import type { Unreached } from "@abstractclass/engine/protocol.ts";
import { refusedGame } from "./games.ts";

/** What was brought: a record's line, a set-up start alone, or a link's or a file's lines. */
export interface BroughtBoard<R> { kind: "record" | "position" | "link" | "file"; record?: R }

/** A site's checks by the engine's rules, each with the problem that refuses the board, or null. They throw when the
 *  engine failed (EngineFailed). `start` names the start in its problem as `what` says. */
export interface BroughtChecks<R> {
  record: (record: R) => Promise<string | null>;
  start: (start: string, what: Unreached) => Promise<string | null>;
}

/** Why the board brought, `b`, cannot open: its problem for the notice, and the error that the failure counts by
 *  (games.ts, loadFailure). Both are null when it can open, and when nothing was brought. A record is checked from its
 *  start, and else the set-up start `setUp`, if any. The notice says what cannot open, so the problem names the start
 *  by it: "this position: no game can reach it", "this link: no game can reach its start". An engine that fails in
 *  the check refuses nothing, but the board brought does not open either: `failed` reports the failure, and gives the
 *  site's line for it. */
export async function broughtProblem<R>(b: BroughtBoard<R> | undefined, setUp: string | null | undefined,
                                        checks: BroughtChecks<R>, failed: (e: unknown) => string):
    Promise<{ problem: string | null; error: unknown }> {
  if (!b) return { problem: null, error: null };
  const alone = b.kind === "record" || b.kind === "position";
  try {
    const problem = b.record ? await checks.record(b.record)
      : setUp ? await checks.start(setUp, alone ? "it" : "its start") : null;
    return { problem, error: problem ? refusedGame(new Error(problem)) : null };
  } catch (e) {
    return { problem: failed(e), error: e };
  }
}
