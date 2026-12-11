// The engine's CPU module in Node, through the engine's own library, as a worker runs it (worker.ts): for the checks
// that run outside a browser. It reads what fetch-engine.mjs wrote to a site's static/engine. Every site takes it:
// its checks and scripts. It also starts the practice bot in Node (nodePracticeBot, nodeCpuEvaluator), as the page's
// CPU form starts it. Only checks, scripts and tests import this module: no page does, so no page's bundle holds it.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { fileOf, libraryOf, modelOf, moduleOf } from "./client.ts";
import { loadLibrary, sizesOption } from "./library.ts";

/** The manifest of static/engine under `root`, and `call`, which sends a request to the CPU module and parses its reply.
 *  With `network` (a network's id in the manifest), the module has that network, for analyses. The types are for the
 *  sites' tests, which import this module (TypeScript checks it there).
 *  @param {string} root
 *  @param {{ network?: string }} [options] */
export async function nodeEngine(root, { network } = {}) {
  const manifest = JSON.parse(readFileSync(join(root, "static", "engine", "manifest.json"), "utf8"));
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

/** A module of static/engine, compiled once for the process (as client.ts's compile does for a page), by its path.
 *  @type {Map<string, Promise<WebAssembly.Module>>} */
const compiled = new Map();

/** @param {string} path */
function compileFile(path) {
  let module = compiled.get(path);
  if (!module) compiled.set(path, module = WebAssembly.compile(readFileSync(path)));
  return module;
}

/** The file of a kind (and name, client.ts's fileOf) in the manifest of static/engine under `root`: its artifact and its
 *  path. An error when the manifest has none.
 *  @param {string} root
 *  @param {import("./client.ts").Manifest} manifest
 *  @param {import("./client.ts").ArtifactKind} kind
 *  @param {string} [name] */
function fileIn(root, manifest, kind, name) {
  const artifact = fileOf(manifest, kind, name);
  if (!artifact) throw new Error(`static/engine/manifest.json has no ${kind}${name ? ` ${name}` : ""}`);
  return { artifact, path: join(root, "static", artifact.url) };
}

/** The practice bot's CPU evaluator (cpu_evaluator.mjs), with its workers in worker_threads and the manifest's sizes, as
 *  the site's worker starts it (packages/practice/src/botFormsWorker.ts): `workers` workers, and at most `maxRows` rows in
 *  a batch. The caller ends its workers with `release()`.
 *  @param {string} root
 *  @param {import("./client.ts").Manifest} manifest
 *  @param {{ model: import("./client.ts").Artifact, workers?: number, maxRows: number }} options `model`: the network, an
 *    artifact of the manifest */
export async function nodeCpuEvaluator(root, manifest, { model, workers = 1, maxRows }) {
  const pool = fileIn(root, manifest, "cpu-evaluator-library", "cpu_evaluator.mjs");
  const worker = pathToFileURL(fileIn(root, manifest, "cpu-evaluator-library", "cpu_eval_worker.mjs").path);
  const evaluator = fileIn(root, manifest, "practice-evaluator").path;
  /** @type {import("./library.ts").CpuEvaluatorLibrary} */
  const lib = await import(pathToFileURL(pool.path).href);
  return lib.createCpuEvaluator(await compileFile(evaluator), readFileSync(join(root, "static", model.url)),
    { workers, maxRows, makeWorker: () => /** @type {any} */ (new Worker(worker)), ...sizesOption(manifest) });
}

/** A practice bot in Node, from the files of the manifest of static/engine under `root`, with its network set: the
 *  one-thread bot (practice-module), or, with `maxBatch`, the threaded bot (practice-threaded-module) on its CPU
 *  evaluator, as the site's CPU form runs it (packages/practice/src/botForms.ts). It runs the CPU module only. The
 *  threaded bot needs JSPI (library.ts, hasJspi). The caller sends the game's start command and the settings.
 *
 *  `bot.command` gives the reply at once for the one-thread bot, and as a promise for the threaded bot: `await` it for
 *  either. `release()` ends the evaluator's workers that the call started (the one-thread bot has none: it does
 *  nothing), and not an `evaluator` that the caller gave.
 *  @param {string} root the site's folder, with static/engine
 *  @param {import("./client.ts").Manifest} manifest the manifest of static/engine under `root`
 *  @param {{ model: import("./client.ts").Artifact, maxBatch?: number, workers?: number, maxRows?: number,
 *    evaluator?: Pick<import("./library.ts").CpuEvaluator, "sizes" | "evaluate"> }} options
 *    `model`: the network, an artifact of the manifest. `maxBatch`: the threaded bot's largest batch of positions (the
 *    form's search threads or rows); none: the one-thread bot. `workers` (1) and `maxRows` (`maxBatch`): the evaluator
 *    that the call starts. `evaluator`: one that the caller started, with a check around it or for several bots.
 *  @returns {Promise<{ bot: { command(line: string): string | Promise<string>, stats?(): { positions: number, batches: number } },
 *    release(): Promise<unknown> }>} */
export async function nodePracticeBot(root, manifest, { model, maxBatch, workers = 1, maxRows = maxBatch, evaluator }) {
  const bytes = readFileSync(join(root, "static", model.url));
  /** @type {import("./library.ts").PracticeLibrary} */
  const lib = await import(pathToFileURL(fileIn(root, manifest, "practice-library").path).href);
  if (maxBatch === undefined) {
    const bot = await lib.createPracticeBot(await compileFile(fileIn(root, manifest, "practice-module").path));
    bot.setModel(bytes);
    return { bot, release: async () => {} };
  }
  const own = evaluator ? null : await nodeCpuEvaluator(root, manifest, { model, workers, maxRows: /** @type {number} */ (maxRows) });
  try {
    const bot = await lib.createBatchedPracticeBot(await compileFile(fileIn(root, manifest, "practice-threaded-module").path),
                                                   evaluator ?? own, { maxBatch });
    await bot.setModel(bytes);
    return { bot, release: async () => own?.release() };
  } catch (e) {
    await own?.release();
    throw e;
  }
}

/** Whether a site's static/engine holds an engine (fetch-engine.mjs ran): the checks that need it skip without it.
 *  @param {string} root */
export const hasEngine = root => existsSync(join(root, "static", "engine", "manifest.json"));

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
