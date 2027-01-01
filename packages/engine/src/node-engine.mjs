// The engine's CPU module in Node, through the engine's own library, as a worker runs it (worker.ts): for the checks
// that run outside a browser. It reads what fetch-engine.mjs wrote to a site's static/engine. Every site takes it:
// its checks and scripts. It also starts the practice bot in Node (nodePracticeBot, nodeCpuEvaluator), as the page's
// CPU form starts it. Only checks, scripts and tests import this module: no page does, so no page's bundle holds it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { Worker } from "node:worker_threads";
import { fileOf, libraryOf, modelOf, moduleOf } from "./client.ts";
import { lockedFields, manifestEntry } from "./engineLock.ts";
import { loadLibrary, sizesOption } from "./library.ts";

/** @param {string} root */
const manifestPath = root => join(root, "static", "engine", "manifest.json");
/** Whether a site's static/engine holds an engine (fetch-engine.mjs ran), the lock's or another: for a script that
 *  measures the engine that is there. A script that needs the lock's calls assertLockEngine.
 *  @param {string} root */
export const hasEngine = root => existsSync(manifestPath(root));
/** The manifest of static/engine under `root`.
 *  @param {string} root
 *  @returns {import("./client.ts").Manifest} */
export const readManifest = root => JSON.parse(readFileSync(manifestPath(root), "utf8"));

/** The first difference between the engine that `manifest` names and the lock's, in words, or null. It compares what
 *  the engine step wrote with the lock, in the lock's order, and reads no engine file. A local engine is the lock's
 *  while the lock names it: its entry has the local file's SHA-256, as a release's has. The same bytes from another
 *  place are the same engine (manifestEntry).
 *  @param {import("./client.ts").Manifest} manifest
 *  @param {import("./engineLock.ts").Lock} lock
 *  @returns {string | null} */
function differenceOf(manifest, lock) {
  // ONNX Runtime's files come from the installed package, not from the lock.
  const held = manifest.artifacts.filter(a => a.kind !== "ort-glue" && a.kind !== "ort-wasm");
  const nameOf = (/** @type {import("./client.ts").Artifact} */ a) =>
    a.released ? a.id : `${a.id} (a file on this machine)`;
  /** The first field that differs, of those that either has. @param {object} have @param {object} want */
  const fieldOf = (have, want) =>
    Object.keys({ ...want, ...have }).find(f => !isDeepStrictEqual(Reflect.get(have, f), Reflect.get(want, f)));
  for (const [i, a] of lock.artifacts.entries()) {
    const have = held[i];
    if (!have) return `it lacks ${a.id} (${a.file})`;
    if (have.id !== a.id) return `it holds ${nameOf(have)} where the lock names ${a.id} (${a.file})`;
    const field = fieldOf(lockedFields(have), manifestEntry(a));
    if (field) return `the ${field} of ${nameOf(have)} is not the lock's`;
  }
  const more = held[lock.artifacts.length];
  if (more) return `it holds ${nameOf(more)}, which the lock does not name`;
  const field = fieldOf({ protocol: manifest.protocol, sizes: manifest.sizes },
                        { protocol: lock.protocol, sizes: lock.sizes });
  return field ? `the ${field} is not the lock's` : null;
}

/** Why static/engine under `root` is not the engine that the site's engine.lock.json names (`why`, null when it is),
 *  and what brings that engine (`first`), in words.
 *  @param {string} root
 *  @returns {{ why: string | null, first: string }} */
export function lockFault(root) {
  const site = resolve(root), lockFile = join(site, "engine.lock.json"), folder = join(site, "static", "engine");
  if (!existsSync(lockFile)) return { why: `There is no engine.lock.json in ${site}`, first: "Get it back from Git" };
  /** @type {import("./engineLock.ts").Lock} */
  const lock = JSON.parse(readFileSync(lockFile, "utf8"));
  // --deploy refuses a lock that names a local file.
  const deploy = lock.artifacts.every(a => a.source.release) ? " -- --deploy" : "";
  const first = `Run \`npm run engine${deploy}\` in ${site}`;
  if (!hasEngine(root)) return { why: `There is no engine in ${folder}`, first };
  const difference = differenceOf(readManifest(root), lock);
  return { why: difference && `${folder} is not the engine of engine.lock.json: ${difference}`, first };
}

/** Refuses an engine in static/engine under `root` that is not the one of the site's engine.lock.json, or none: for a
 *  script whose result must come from the site's engine, such as a file that the tests keep. The engine tests have the
 *  same rule (testing/engineTests.ts).
 *  @param {string} root */
export function assertLockEngine(root) {
  const { why, first } = lockFault(root);
  if (why) throw new Error(`${why}. ${first} first.`);
}

/** The manifest of static/engine under `root`, and `call`, which sends a request to the CPU module and parses its reply.
 *  With `network` (a network's id in the manifest), the module has that network, for analyses. The types are for the
 *  sites' tests, which import this module (TypeScript checks it there).
 *  @param {string} root
 *  @param {{ network?: string }} [options] */
export async function nodeEngine(root, { network } = {}) {
  const manifest = readManifest(root);
  const module = moduleOf(manifest), library = libraryOf(manifest);
  if (!module || !library) throw new Error("static/engine/manifest.json lacks the CPU module or its library");
  const lib = await loadLibrary(pathToFileURL(join(root, "static", library.url)).href);
  const engine = await lib.createCpuEngine(await WebAssembly.compile(readFileSync(join(root, "static", module.url))));
  if (network) {
    const model = modelOf(manifest, network);
    if (!model) throw new Error(`static/engine/manifest.json has no network ${network}`);
    engine.setModel(readFileSync(join(root, "static", model.url)));
    const loaded = JSON.parse(engine.call({ id: "load", action: "load_model", name: network })); // as the worker loads it
    if (loaded.error) throw new Error(`load_model ${network}: ${loaded.error}`);
  }
  return { manifest, module, call: (/** @type {object} */ request) => JSON.parse(engine.call(request)) };
}

/** The last reply of a search that `call` (nodeEngine's) runs in slices until it ends, as the engine's worker runs a
 *  review's (channel.ts, searchInSlices). Throws the engine's error, and an error for a search that does not end.
 *  @param {(request: object) => any} call
 *  @param {{ moves: string[], maxVisits: number, [field: string]: unknown }} request the search, with no id
 *  @returns {import("./protocol.ts").AnalysisReply} */
export function searchToEnd(call, request) {
  const id = "q", most = 4000; // more slices than any search of the tests takes
  let reply = call({ ...request, id });
  for (let n = 0; reply.isDuringSearch && n < most; n++) reply = call({ id, action: "continue" });
  if (reply.error || reply.isDuringSearch)
    throw new Error(`the search after "${request.moves.join(" ")}": ${reply.error ?? `no end in ${most} slices`}`);
  return reply;
}

/** A module of static/engine, compiled once for the process (as client.ts's compile does for a page), by its path. A path
 *  keeps its file while a process runs: the engine step writes all its files before it starts a bot. `import` keeps the
 *  libraries by their paths too.
 *  @type {Map<string, Promise<WebAssembly.Module>>} */
const compiled = new Map();

/** @param {string} path */
function compileFile(path) {
  let module = compiled.get(path);
  if (!module) compiled.set(path, module = WebAssembly.compile(readFileSync(path)));
  return module;
}

/** The path of the file of a kind (and name, client.ts's fileOf) in the manifest of static/engine under `root`. An error
 *  when the manifest has none.
 *  @param {string} root
 *  @param {import("./client.ts").Manifest} manifest
 *  @param {import("./client.ts").ArtifactKind} kind
 *  @param {string} [name] */
function pathOf(root, manifest, kind, name) {
  const artifact = fileOf(manifest, kind, name);
  if (!artifact) throw new Error(`static/engine/manifest.json has no ${kind}${name ? ` ${name}` : ""}`);
  return join(root, "static", artifact.url);
}

/** The practice bot's CPU evaluator (cpu_evaluator.mjs), with its workers in worker_threads and the manifest's sizes, as
 *  the site's worker starts it (packages/practice/src/botFormsWorker.ts): `workers` workers, and at most `maxRows` rows in
 *  a batch. The caller ends its workers with `release()`: the process does not end while they run. A start that fails
 *  ends them itself.
 *  @param {string} root
 *  @param {import("./client.ts").Manifest} manifest
 *  @param {{ model: import("./client.ts").Artifact, workers?: number, maxRows: number }} options `model`: the network, an
 *    artifact of the manifest */
export async function nodeCpuEvaluator(root, manifest, { model, workers = 1, maxRows }) {
  const library = pathToFileURL(pathOf(root, manifest, "cpu-evaluator-library", "cpu_evaluator.mjs"));
  const workerFile = pathToFileURL(pathOf(root, manifest, "cpu-evaluator-library", "cpu_eval_worker.mjs"));
  const module = await compileFile(pathOf(root, manifest, "practice-evaluator"));
  /** @type {import("./library.ts").CpuEvaluatorLibrary} */
  const lib = await import(library.href);
  // The library does not end its workers when one of them fails at its start.
  /** @type {Worker[]} */
  const started = [];
  const makeWorker = () => {
    const worker = new Worker(workerFile);
    started.push(worker);
    return /** @type {any} */ (worker);
  };
  try {
    return await lib.createCpuEvaluator(module, readFileSync(join(root, "static", model.url)),
                                        { workers, maxRows, makeWorker, ...sizesOption(manifest) });
  } catch (e) {
    await Promise.all(started.map(worker => worker.terminate()));
    throw e;
  }
}

/** A practice bot in Node, from the files of the manifest of static/engine under `root`, with its network set: the
 *  one-thread bot (practice-module), or, with `maxBatch`, the threaded bot (practice-threaded-module) on its CPU
 *  evaluator, as the site's CPU form runs it (packages/practice/src/botForms.ts). It runs the CPU module only. The
 *  threaded bot needs JSPI (library.ts, hasJspi). The caller sends the game's start command and the settings.
 *
 *  `bot.command` gives the reply at once for the one-thread bot, and as a promise for the threaded bot: `await` it for
 *  either. `release()` ends the evaluator's workers that the call started, and not an `evaluator` that the caller gave.
 *  Call it when the bot is done: the process does not end while the workers run. The one-thread bot has no workers, so
 *  its `release()` does nothing.
 *  @param {string} root the site's folder, with static/engine
 *  @param {import("./client.ts").Manifest} manifest the manifest of static/engine under `root`
 *  @param {{ model: import("./client.ts").Artifact, maxBatch?: undefined, workers?: undefined, evaluator?: undefined }
 *    | { model: import("./client.ts").Artifact, maxBatch: number, workers?: number,
 *        evaluator?: Pick<import("./library.ts").CpuEvaluator, "sizes" | "evaluate"> }} options
 *    `model`: the network, an artifact of the manifest. The rest is the threaded bot's. `maxBatch` asks for it, and is the
 *    most positions in one batch: as a rule, the search threads that the start command gives (`tak-start SEED THREADS`).
 *    `workers`: the workers of the evaluator that the call starts (1). `evaluator`: in its place, one that the caller
 *    started, with a check around it or for several bots.
 *  @returns {Promise<{ bot: { command(line: string): string | Promise<string>, stats?(): { positions: number, batches: number } },
 *    release(): Promise<unknown> }>} */
export async function nodePracticeBot(root, manifest, { model, maxBatch, workers, evaluator }) {
  const bytes = readFileSync(join(root, "static", model.url));
  /** @type {import("./library.ts").PracticeLibrary} */
  const lib = await import(pathToFileURL(pathOf(root, manifest, "practice-library")).href);
  if (maxBatch === undefined) {
    const bot = await lib.createPracticeBot(await compileFile(pathOf(root, manifest, "practice-module")));
    bot.setModel(bytes);
    return { bot, release: async () => {} };
  }
  const module = await compileFile(pathOf(root, manifest, "practice-threaded-module"));
  const own = evaluator ? null : await nodeCpuEvaluator(root, manifest, { model, workers, maxRows: maxBatch });
  try {
    const bot = await lib.createBatchedPracticeBot(module, evaluator ?? own, { maxBatch });
    await bot.setModel(bytes);
    return { bot, release: async () => own?.release() };
  } catch (e) {
    await own?.release();
    throw e;
  }
}

/** The engine repository's checkout beside this repository's, found from `from` up: `engines/` beside an ancestor,
 *  as the organization's folder holds both (also from a worktree, which is deeper). Null when there is none (CI).
 *  @param {string} from */
export function enginesCheckout(from) {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    const found = join(dir, "engines");
    if (existsSync(join(found, "games")) && existsSync(join(found, "runs"))) return found;
    if (dirname(dir) === dir) return null;
  }
}
