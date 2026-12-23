// The rule of every engine test, for the sites' unit tests: a test that needs the engine's files (static/engine, which
// `npm run engine` writes) fails where they are missing, and its error gives the command that fetches them. So a run of
// a site's unit tests that is green has run them all. With SKIP_ENGINE_TESTS=1 such a test skips, for a run that means
// to leave the engine out. A test's other reasons to skip (no JSPI in this Node) stay its own `skip`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, type TestFn, type TestOptions } from "node:test";
import { fileOf, type ArtifactKind, type Manifest } from "../client.ts";
import { hasEngine } from "../node-engine.mjs";

/** node:test's `test`, as the engine tests call it. */
export interface EngineTest {
  (name: string, fn: TestFn): Promise<void>;
  (name: string, options: TestOptions, fn: TestFn): Promise<void>;
}

/** The engine tests of the site in the folder `root`, which need its engine files, with a file of each of `kinds`.
 *  `manifest`: the manifest of static/engine, or null when a file is missing: a test file that starts the engine for
 *  several tests does so only with a manifest. `engineTest`: node:test's own `test` when the files are there. When one
 *  is missing, each test that it makes fails with the command, or skips with SKIP_ENGINE_TESTS=1, and its body does
 *  not run.
 *  `skips` and `run` are for this rule's own tests. */
export function engineTests(root: string, kinds: readonly ArtifactKind[] = [],
                            { skips = process.env.SKIP_ENGINE_TESTS === "1", run = test as EngineTest } = {}):
    { engineTest: EngineTest; manifest: Manifest | null } {
  const found: Manifest | null = hasEngine(root)
    ? JSON.parse(readFileSync(join(root, "static", "engine", "manifest.json"), "utf8")) : null;
  const lacks = found && kinds.filter(kind => !fileOf(found, kind));
  if (lacks?.length === 0) return { engineTest: run, manifest: found };
  const why = `${lacks ? `no ${lacks.join(" and no ")}` : "no engine"} in ${join(root, "static", "engine")}`;
  const engineTest = (name: string) => skips
    ? run(name, { skip: `${why} (SKIP_ENGINE_TESTS=1)` }, () => {})
    : run(name, () => {
      throw new Error(`${why}. Run \`npm run engine -- --deploy\` in ${root} first. ` +
                      "To skip the engine tests on purpose, set SKIP_ENGINE_TESTS=1.");
    });
  return { engineTest, manifest: null };
}
