// A check by the engine's rules in a worker of its own, for a page with no engine pool (an import, the Analysis
// board's Import). Each site's record check runs in it: Hedge School's src/lib/game/check.ts, Cyanotype's and Mistak's
// src/lib/review/recordCheck.ts.
import { EngineWorker, loadManifest, type Manifest } from "./client.ts";
import { errorText } from "./errors.ts";

/** What `check` answers with the rules of a worker of its own, which ends after it on every path. `failed` gives the
 *  answer when the check cannot run or throws: its problem is the error's text, or that the site has no engine files.
 *  `given`: the engine's files, when the caller has them already. Without them, the check fetches them. A caller with
 *  another answer for a site with no engine files loads the manifest itself, and gives it. */
export async function inOwnWorker<T>(check: (rules: EngineWorker) => Promise<T>, failed: (problem: string) => T,
                                     given?: Manifest): Promise<T> {
  let rules: EngineWorker | null = null;
  try {
    const manifest = given ?? await loadManifest();
    if (!manifest) return failed("this site has no engine files");
    rules = new EngineWorker();
    await rules.init(manifest);
    return await check(rules);
  } catch (e) {
    return failed(errorText(e));
  } finally {
    rules?.terminate();
  }
}
