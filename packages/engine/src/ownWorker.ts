// A check by the engine's rules in a worker of its own, for a page with no engine pool (an import, the Analysis
// board's Import). Each site's record check runs in it: Hedge School's src/lib/game/check.ts, Cyanotype's and Mistak's
// src/lib/review/recordCheck.ts.
import { EngineWorker, loadManifest, type Manifest } from "./client.ts";
import type { EngineError } from "./channel.ts";
import { answered, EngineFailed } from "./startCheck.ts";

/** What `check` answers with the rules of a worker of its own, which ends after it on every path, by the engine's own
 *  answer only (startCheck.ts, answered): the engine's refusal (an EngineError that the check throws) gives `refusal`'s
 *  answer. A worker that does not start throws an EngineFailed with the fault "unstarted" (a site with no engine files
 *  too), and any other failure of the check one with the fault "error". `given`: the engine's files, when the caller has
 *  them already. Without them, the check fetches them. A caller with another answer for a site with no engine files
 *  loads the manifest itself, and gives it. */
export async function inOwnWorker<T>(check: (rules: EngineWorker) => Promise<T>, refusal: (e: EngineError) => T,
                                     given?: Manifest): Promise<T> {
  let rules: EngineWorker | null = null;
  try {
    try {
      const manifest = given ?? await loadManifest();
      if (!manifest) throw new Error("this site has no engine files");
      rules = new EngineWorker();
      await rules.init(manifest);
    } catch (e) {
      throw new EngineFailed("unstarted", e);
    }
    const started = rules;
    return await answered(() => check(started), refusal);
  } finally {
    rules?.terminate();
  }
}
