// The error report of an engine that failed in a check of what a player brings: a record, a position, a file or a
// link (Hedge School's design 17, "Error reports"). The page shows the site's line for it (engineLines.ts) and counts
// the import or the load as `engine`. The engine's own words go in this report only.
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";

/** Sends the failure `e` of a way in by `engineError` (Analytics.engineError), as a `load` report, when the engine
 *  failed in the check (EngineFailed). Any other failure is no fault of the engine, such as a record that the site does
 *  not read, the rules' refusal, or a game that the browser does not keep: it sends nothing. */
export function reportCheck(e: unknown, engineError: (error: unknown, kind: "load") => void): void {
  if (e instanceof EngineFailed) engineError(e, "load");
}
