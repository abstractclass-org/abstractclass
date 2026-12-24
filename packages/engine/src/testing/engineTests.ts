// The rule of every engine test, for the sites' unit tests: a test that needs the engine's files (static/engine, which
// `npm run engine` writes) fails where they are missing, or are not the ones that the site's engine.lock.json names (a
// rebase can bring a new lock). Its error gives the command that fetches them. So a run of a site's unit tests that is
// green has run them all, on the lock's engine. With SKIP_ENGINE_TESTS=1 such a test skips, for a run that means to
// leave the engine out. A test's other reasons to skip (no JSPI in this Node) stay its own `skip`.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test, type TestFn, type TestOptions } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { fileOf, type Artifact, type ArtifactKind, type Manifest } from "../client.ts";
import { hasJspi } from "../library.ts";
import { hasEngine, readManifest } from "../node-engine.mjs";

/** node:test's `test`, as the engine tests call it. */
export interface EngineTest {
  (name: string, fn: TestFn): Promise<void>;
  (name: string, options: TestOptions, fn: TestFn): Promise<void>;
}

// What the engine step copies from a file's entry in the lock to the manifest (fetch-engine.mjs), beside its id. Left
// out: `bytes`, which the SHA-256 covers, and where the bytes come from and lie (`source`, `dir` and `file`: the
// manifest's `released` and `url`), since the same bytes in another place are the same engine.
const FIELDS =
  ["kind", "interface", "sha256", "displayName", "graphOf", "search", "sameSearchAs", "maxThreads"] as const;

/** A site's engine.lock.json, as far as this rule reads it. */
interface Lock extends Pick<Manifest, "protocol" | "sizes"> {
  artifacts: (Pick<Artifact, "id"> & Partial<Pick<Artifact, (typeof FIELDS)[number]>>
    & { file: string; source: { release?: object } })[];
}

/** The first difference between the engine that `manifest` names and the lock's, in words, or null. It compares what
 *  the engine step wrote with the lock, in the lock's order, and reads no engine file. A local engine is the lock's
 *  while the lock names it: its entry has the local file's SHA-256, as a release's has. */
function differenceOf(manifest: Manifest, lock: Lock): string | null {
  // ONNX Runtime's files come from the installed package, not from the lock.
  const held = manifest.artifacts.filter(a => a.kind !== "ort-glue" && a.kind !== "ort-wasm");
  const nameOf = (a: Artifact) => a.released ? a.id : `${a.id} (a file on this machine)`;
  for (const [i, a] of lock.artifacts.entries()) {
    const have = held[i];
    if (!have) return `it lacks ${a.id} (${a.file})`;
    if (have.id !== a.id) return `it holds ${nameOf(have)} where the lock names ${a.id} (${a.file})`;
    // The manifest has null for an interface that the lock does not give.
    const field = FIELDS.find(f => !isDeepStrictEqual(have[f] ?? null, a[f] ?? null));
    if (field) return `the ${field} of ${nameOf(have)} is not the lock's`;
  }
  const more = held[lock.artifacts.length];
  if (more) return `it holds ${nameOf(more)}, which the lock does not name`;
  const field = (["protocol", "sizes"] as const).find(f => !isDeepStrictEqual(manifest[f], lock[f]));
  return field ? `the ${field} is not the lock's` : null;
}

/** Why the engine tests of the site in the folder `root` cannot run, and what to do first, or the manifest of its
 *  static/engine when they can. */
function engineOf(root: string, kinds: readonly ArtifactKind[]):
    { manifest: Manifest } | { why: string; first: string } {
  const site = resolve(root), lockFile = join(site, "engine.lock.json"), folder = join(site, "static", "engine");
  if (!existsSync(lockFile)) return { why: `There is no engine.lock.json in ${site}`, first: "Get it back from Git" };
  const lock: Lock = JSON.parse(readFileSync(lockFile, "utf8"));
  // --deploy refuses a lock that names a local file.
  const deploy = lock.artifacts.every(a => a.source.release) ? " -- --deploy" : "";
  const first = `Run \`npm run engine${deploy}\` in ${site}`;
  if (!hasEngine(root)) return { why: `There is no engine in ${folder}`, first };
  const manifest = readManifest(root), difference = differenceOf(manifest, lock);
  if (difference) return { why: `${folder} is not the engine of engine.lock.json: ${difference}`, first };
  const lacks = kinds.filter(kind => !fileOf(manifest, kind));
  if (lacks.length > 0) return { why: `There is no ${lacks.join(" and no ")} in ${folder}`, first };
  return { manifest };
}

/** The engine tests of the site in the folder `root`, which need its lock's engine files, with a file of each of
 *  `kinds`. `manifest`: the manifest of static/engine, or null when the files are not there or not the lock's: a test
 *  file that starts the engine for several tests does so only with a manifest. `engineTest`: node:test's own `test`
 *  when the files are there. When they are not, each test that it makes fails with the command, or skips with
 *  SKIP_ENGINE_TESTS=1, and its body does not run.
 *  `run` is for this rule's own tests. */
export function engineTests(root: string, kinds: readonly ArtifactKind[] = [], run: EngineTest = test):
    { engineTest: EngineTest; manifest: Manifest | null } {
  const engine = engineOf(root, kinds);
  if ("manifest" in engine) return { engineTest: run, manifest: engine.manifest };
  const { why, first } = engine;
  const engineTest = (name: string) => process.env.SKIP_ENGINE_TESTS === "1"
    ? run(name, { skip: `${why} (SKIP_ENGINE_TESTS=1)` }, () => {})
    : run(name, () => {
      throw new Error(`${why}. ${first} first. ` +
                      "To skip the engine tests on purpose, set the environment variable SKIP_ENGINE_TESTS to 1.");
    });
  return { engineTest, manifest: null };
}

/** The `skip` of an engine test that runs the threaded practice bot, which needs JSPI (library.ts, hasJspi). */
export const NEEDS_JSPI = hasJspi() ? false : "no JSPI in this Node (Node 24.21 and later have it)";
