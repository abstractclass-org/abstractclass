// The error report of an engine that failed in a check of what a player brings (a record, a position, a file or a
// link), or as a game or a board opened: at its start, or at a kept line (Hedge School's design 17, "Error reports").
// The page shows the site's line for it (engineLines.ts), and counts the import or the load that a check fails as
// `engine`. The engine's own words go in this report only.
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";

/** Sends the failure `e` of a way in by `engineError` (Analytics.engineError), as a `load` report, when the engine
 *  failed in the check, or as the game or the board opened (GameAnalysis.openFailure): an EngineFailed. Any other
 *  failure is no fault of the engine, such as a record that the site does not read, the rules' refusal, or a game that
 *  the browser does not keep: it sends nothing, and so does a game that opened with no failure (null). */
export function reportCheck(e: unknown, engineError: SendsLoad): void {
  if (e instanceof EngineFailed) engineError(e, "load");
}
type SendsLoad = (error: unknown, kind: "load") => void;

/** Counts how the game of a review opened, `g` (GameAnalysis), and answers whether the review goes on. Else the page
 *  shows why:
 *  - The engine failed as it read the game: its one `load` report (reportCheck). So does a kept line that it failed to
 *    read, and the review goes on.
 *  - The rules refused the game, or the site refused its record (`refused`: a mark that the rules do not confirm): the
 *    event `engine_error` of the kind `rules` alone, as the fault is in the game.
 *  - The page ended the engine: nothing. */
export function reviewOpens(g: { rulesReady: boolean; refused: boolean; openFailure: EngineFailed | null },
                            refused: boolean, engineError: SendsLoad,
                            track: (name: string, params: { error_kind: "rules" }) => void): boolean {
  reportCheck(g.openFailure, engineError);
  if (refused || g.refused) track("engine_error", { error_kind: "rules" });
  return g.rulesReady && !refused;
}
