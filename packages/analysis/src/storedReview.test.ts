// Checks the annotated record of a stored game (storedReview.ts, annotatedFromStore) when the engine does not start, or
// fails at one of the game's variations: no record comes, since one without that variation would say nothing of it. The
// failure is the engine's (EngineFailed), which each site gives in its own words. A variation that the rules refuse is
// another case: it drops, and the record comes without it. Nor does a record come where the browser does not give the
// variations, which is no failure of the engine. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { PROTOCOL } from "@abstractclass/engine/protocol.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { STORES, dbGet, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { analysisKey, keyMoves } from "./cache.ts";
import type { KeptBranches } from "./kept.ts";
import { wordFields, words } from "./testing/game.ts";

const db = memoryDb();

/** The lines that the engine's module traps on, and those that its rules refuse. */
let traps: string[] = [], refuses: string[] = [];
/** Whether the engine's module does not load in the worker. */
let unloaded = false;

/** The rules worker: it starts, then describes the positions of a line, traps on it or refuses it. */
class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: unknown = null;
  postMessage(m: { type: string; id: number; request?: { moves: string[] } }) {
    const line = m.request?.moves.join(" ") ?? "";
    const reply = m.type === "init" ? { id: "v", protocol: PROTOCOL, build: "b", search: SEARCH, rules: "r", model: null, trained: [] }
      : refuses.includes(line) ? { id: "g", error: "illegal move", field: "moves" }
      : { id: "g", positions: Array.from({ length: m.request!.moves.length + 1 }, (_, k) => wordFields(k)) };
    const data = m.type === "init" && unloaded ? { type: "error", id: m.id, message: "TypeError: Failed to fetch" }
      : traps.includes(line) ? { type: "error", id: m.id, message: "RuntimeError: unreachable" }
      : { type: "reply", id: m.id, reply, ms: 0, memory: 0 };
    setImmediate(() => this.onmessage?.({ data }));
  }
  terminate() {}
}
globalThis.Worker = FakeWorker as unknown as typeof Worker;
globalThis.fetch = (async () => new Response("")) as typeof fetch;
WebAssembly.compileStreaming = (async () => ({})) as unknown as typeof WebAssembly.compileStreaming;

const { annotatedFromStore, openStored } = await import("./storedReview.ts");

const SEARCH = "the-search", MODEL = "a1".repeat(32), VISITS = 256;
const MANIFEST = { artifacts: [
  { kind: "module", id: "module", url: "/engine/module/engine.wasm" },
  { kind: "gpu-library", id: "library", url: "/engine/library/library.mjs" },
  { kind: "model", id: "net", url: "/engine/net/model.bin", sha256: MODEL },
] } as unknown as Manifest;

/** The game a b c, reviewed, with three variations: x, a y and a b z. They load in this order. */
const MOVES = ["a", "b", "c"];
const VARIATIONS: KeptBranches = { version: 2, nodes: [["x", 0], ["a y", 1], ["a b z", 2]] };
await dbPut(STORES.games, "g", {});
await dbPut(STORES.branches, "g", VARIATIONS);
for (const line of [[], ["a"], ["a", "b"], ["x"], ["a", "y"], ["a", "b", "z"]])
  await dbPut(STORES.analysis, analysisKey(SEARCH, MODEL, keyMoves(null, line), VISITS),
              { blueWin: 0.5, visits: VISITS, lead: line.length, spread: 1, candidates: [] });

/** The stored game's record by an engine that traps on `trap` and refuses `refuse`: here the game's values, then its
 *  variations. `unstarted`: the engine's module does not load. */
function exported({ trap = [], refuse = [], unstarted = false }: { trap?: string[]; refuse?: string[]; unstarted?: boolean } = {}) {
  [traps, refuses, unloaded] = [trap, refuse, unstarted];
  return annotatedFromStore({
    game: words, id: "g", moves: MOVES, komi: 0,
    open: async (g, visits, search, model) => {
      const problem = await openStored(g, visits, search, model, async () => null);
      return problem === false ? g.error : problem;
    },
  }, MANIFEST, "net", VISITS, { blue: "Ann", red: "Bo" }, (data, branches) =>
    `${data.moves.map((m, i) => `${m.edge} ${data.analysis[i]?.lead}`).join(", ")}; ${Object.keys(branches).join(", ")}`);
}
const RECORD = "a 0, b 1, c 2; x, a y, a b z";

test("a stored game's record holds the stored values and each variation", async () => {
  assert.equal(await exported(), RECORD);
});

for (const line of ["x", "a y", "a b z"]) {
  test(`an engine that fails at the variation ${line}: no record, the engine's failure, and the store keeps each variation`, async () => {
    await assert.rejects(exported({ trap: [line] }), (e: unknown) => e instanceof EngineFailed && e.fault === "error"
      && e.cause instanceof Error && e.cause.message === "RuntimeError: unreachable");
    assert.deepEqual(await dbGet(STORES.branches, "g"), VARIATIONS);
    assert.equal(await exported(), RECORD); // a new load of the engine gives the whole record
  });
}

test("an engine that does not start is the engine's failure too, and the next export starts it again", async () => {
  await assert.rejects(exported({ unstarted: true }), (e: unknown) => e instanceof EngineFailed && e.fault === "unstarted"
    && e.cause instanceof Error && e.cause.message === "TypeError: Failed to fetch");
  assert.equal(await exported(), RECORD);
});

test("an engine that fails at the game itself is the engine's failure too, and a game that the rules refuse is not", async () => {
  await assert.rejects(exported({ trap: ["a b c"] }), (e: unknown) => e instanceof EngineFailed && e.fault === "error");
  await assert.rejects(exported({ refuse: ["a b c"] }), (e: unknown) => !(e instanceof EngineFailed) && /illegal move/.test(String(e)));
});

test("a variation that the rules refuse drops, and the record comes with the others", async () => {
  assert.equal(await exported({ refuse: ["a y"] }), "a 0, b 1, c 2; x, a b z");
});

test("a browser that does not give the variations: no record, no failure of the engine, and the next export has them", async () => {
  db.fail(2, "readonly", STORES.branches); // the read and its second try
  await assert.rejects(exported(), (e: unknown) => e instanceof Error && !(e instanceof EngineFailed) && /did not give/.test(e.message));
  assert.ok(await exported());
});
