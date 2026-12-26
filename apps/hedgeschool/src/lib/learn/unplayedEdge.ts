// The Learn page's line for an edge that the engine did not play on the step's board.
import { EngineError } from "@abstractclass/engine/client.ts";
import { engineLine } from "@abstractclass/site/engineLines.ts";

/** The line for the error `err` of the engine's check of an edge. `wrong`: the rules do not allow the edge, which the
 *  engine names in the moves field (an edge entered before the engine gave the legal edges). `failed`: any other error
 *  is no mistake of the player's, so it gets the site's line for an engine with an error. */
export const unplayedEdge = (err: unknown): { wrong: string | null; failed: string | null } =>
  err instanceof EngineError && err.field === "moves"
    ? { wrong: "The rules do not allow this edge.", failed: null }
    : { wrong: null, failed: engineLine("error") };
