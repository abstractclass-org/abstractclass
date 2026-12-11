// Checks the Node start of a practice bot (nodePracticeBot, nodeCpuEvaluator) on a static/engine of made-up files: a
// practice library and a CPU evaluator's library that log each call, and empty WebAssembly modules. The real files are
// checked where they exist: the sites' engine tests and the engine step (practice-check.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Artifact, ArtifactKind, Manifest } from "./client.ts";
import { nodeCpuEvaluator, nodePracticeBot } from "./node-engine.mjs";

const EMPTY_MODULE = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
const NETWORK = new Uint8Array([1, 2, 3]);
// The made-up libraries log into a list (`log`), which each test reads and empties. A library's own count of evaluators
// starts again for each static/engine, since each test imports its own copy.
const LIBRARY = `
export async function createPracticeBot(module) {
  globalThis.fakeLog.push(["one-thread bot", module instanceof WebAssembly.Module]);
  return { command: line => "= " + line, setModel: bytes => globalThis.fakeLog.push(["model", [...bytes]]) };
}
export async function createBatchedPracticeBot(module, evaluator, options) {
  globalThis.fakeLog.push(["threaded bot", module instanceof WebAssembly.Module, evaluator.name, options.maxBatch]);
  return { command: async line => "= " + line, setModel: async bytes => globalThis.fakeLog.push(["model", [...bytes]]) };
}`;
const EVALUATOR_LIBRARY = `
let count = 0;
export async function createCpuEvaluator(module, model, options) {
  const name = "evaluator " + ++count;
  globalThis.fakeLog.push([name, module instanceof WebAssembly.Module, [...model], options.workers, options.maxRows,
                           options.sizes ?? null, typeof options.makeWorker]);
  return { name, sizes: options.sizes, evaluate: async () => ({}), release: async () => globalThis.fakeLog.push(["release " + name]) };
}`;
const log: unknown[][] = [];
(globalThis as unknown as { fakeLog: unknown[][] }).fakeLog = log;
const taken = () => log.splice(0);

/** A static/engine under a new folder, with a manifest that lists each file by kind. */
function engine(sizes?: { board: number; policyChannels: number }) {
  const root = mkdtempSync(join(tmpdir(), "node-engine-test-"));
  const dir = join(root, "static", "engine");
  mkdirSync(dir, { recursive: true });
  const artifacts: Artifact[] = [];
  const add = (kind: ArtifactKind, file: string, bytes: Uint8Array | string) => {
    writeFileSync(join(dir, file), bytes);
    artifacts.push({ id: file, kind, url: `/engine/${file}` } as unknown as Artifact);
  };
  add("practice-library", "practice_bot.mjs", LIBRARY);
  add("practice-module", "one.wasm", EMPTY_MODULE);
  add("practice-threaded-module", "threaded.wasm", EMPTY_MODULE);
  add("practice-evaluator", "eval.wasm", EMPTY_MODULE);
  add("cpu-evaluator-library", "cpu_evaluator.mjs", EVALUATOR_LIBRARY);
  add("cpu-evaluator-library", "cpu_eval_worker.mjs", "");
  add("model", "model.bin", NETWORK);
  const manifest: Manifest = { artifacts, ...(sizes ? { sizes } : {}) };
  return { root, manifest, model: artifacts.at(-1)! };
}

test("the one-thread bot starts with its network, and releasing it does nothing", async () => {
  const e = engine();
  const { bot, release } = await nodePracticeBot(e.root, e.manifest, { model: e.model });
  assert.deepEqual(taken(), [["one-thread bot", true], ["model", [1, 2, 3]]]);
  assert.equal(bot.command("name"), "= name");
  await release();
  assert.deepEqual(taken(), []);
});

test("the threaded bot starts its CPU evaluator with the manifest's sizes, and release ends it", async () => {
  const sizes = { board: 67, policyChannels: 6 };
  const e = engine(sizes);
  const { bot, release } = await nodePracticeBot(e.root, e.manifest, { model: e.model, maxBatch: 4, workers: 2 });
  assert.deepEqual(taken(), [["evaluator 1", true, [1, 2, 3], 2, 4, sizes, "function"],
                             ["threaded bot", true, "evaluator 1", 4], ["model", [1, 2, 3]]]);
  assert.equal(await bot.command("name"), "= name");
  await release();
  assert.deepEqual(taken(), [["release evaluator 1"]]);
});

test("the evaluator takes one worker and as many rows as the batch, and no sizes when the manifest gives none", async () => {
  const e = engine();
  await nodePracticeBot(e.root, e.manifest, { model: e.model, maxBatch: 3 });
  const [evaluator] = taken();
  assert.deepEqual(evaluator.slice(3), [1, 3, null, "function"]);
});

test("an evaluator that the caller gives is used, and release leaves it alone", async () => {
  const e = engine();
  const mine = { name: "mine", sizes: undefined, evaluate: async () => ({}) };
  const { release } = await nodePracticeBot(e.root, e.manifest, { model: e.model, maxBatch: 2, evaluator: mine });
  assert.deepEqual(taken(), [["threaded bot", true, "mine", 2], ["model", [1, 2, 3]]]);
  await release();
  assert.deepEqual(taken(), []);
});

test("one evaluator serves several bots, and its workers end with its own release", async () => {
  const e = engine();
  const evaluator = await nodeCpuEvaluator(e.root, e.manifest, { model: e.model, workers: 1, maxRows: 2 });
  const first = await nodePracticeBot(e.root, e.manifest, { model: e.model, maxBatch: 2, evaluator });
  const second = await nodePracticeBot(e.root, e.manifest, { model: e.model, maxBatch: 2, evaluator });
  await first.release();
  await second.release();
  assert.deepEqual(taken().map(line => line[0]), ["evaluator 1", "threaded bot", "model", "threaded bot", "model"]);
  await evaluator.release();
  assert.deepEqual(taken(), [["release evaluator 1"]]);
});

test("a manifest without a file of the bot gives an error that names it", async () => {
  const e = engine();
  const manifest = { artifacts: e.manifest.artifacts.filter(a => a.kind !== "practice-threaded-module") };
  await assert.rejects(nodePracticeBot(e.root, manifest, { model: e.model, maxBatch: 2 }),
                       /static\/engine\/manifest\.json has no practice-threaded-module/);
  assert.deepEqual(taken().map(line => line[0]), ["evaluator 1", "release evaluator 1"]);
});
