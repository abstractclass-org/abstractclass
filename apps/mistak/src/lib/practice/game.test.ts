// Checks what saveUnfinished (game.svelte.ts) answers for a game in progress that it cannot set aside, on a stand-in
// for the engine's rules worker, and that such a game goes neither into Your games nor to the site. What the page does
// then: packages/practice/src/page.test.ts. Run: npm test.
import { registerHooks } from "node:module";
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts"; // after svelteModules.ts
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { GamePosition } from "../board/described.ts";
import { emptyBoard } from "../game/tps.ts";
import type { KeptPractice } from "./takumi.ts";

// A build that stores the practice games, as the live site's: buildValues.ts gives one that sends none.
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    return url.endsWith("/edition.ts")
      ? { ...loaded, source: String(loaded.source).replace("import.meta.env = {", '$& VITE_STORE_PRACTICE_GAMES: "on",') } : loaded;
  },
});
// The browser's stores: Your games, and the queue of the games that go to the site
const db = memoryDb(), items = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v),
  removeItem: (k: string) => void items.delete(k),
} });
const { saveUnfinished } = await import("./game.svelte.ts");

const kept = (more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: "test", visits: 1, variety: "low" }, human: 0, name: "", seed: 1, moves: ["a1", "b1"], builds: [],
  started: "2026-12-25T00:00:00.000Z", start: emptyBoard(6), ...more,
});
/** A rules worker whose answer to describe_game is `answer`'s. */
const worker = (answer: () => { positions: Partial<GamePosition>[] }) =>
  ({ describeGame: async () => ({ reply: answer() }) }) as unknown as EngineWorker;
/** A rules worker that fails each request with `error`. */
const failing = (error: Error) => worker(() => { throw error; });
/** The games put into Your games and those sent to the site from now on, as counts. */
function watch(t: TestContext) {
  const before = db.puts("games").length;
  const sent = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 204 }));
  return () => ({ kept: db.puts("games").length - before, sent: sent.mock.callCount() });
}

test("a game that the rules take goes into Your games and to the site", async t => {
  const counts = watch(t);
  assert.ok(await saveUnfinished(kept(), worker(() => ({ positions: [{}, {}, {}] }))));
  assert.deepEqual(counts(), { kept: 1, sent: 1 });
});

test("an engine that fails, or refuses the moves, throws: the page reports a failure, and the game stays", async t => {
  const counts = watch(t);
  for (const error of [new Error("RuntimeError: unreachable"), new EngineError({ id: "g", error: "illegal move", field: "moves" })])
    await assert.rejects(saveUnfinished(kept(), failing(error)), error);
  assert.deepEqual(counts(), { kept: 0, sent: 0 });
});

test("a kept game with no start, or one that the site cannot read, answers null, with no request to the engine", async t => {
  const counts = watch(t);
  for (const start of [undefined, "not a position"])
    assert.equal(await saveUnfinished(kept({ start }), failing(new Error("asked"))), null);
  assert.deepEqual(counts(), { kept: 0, sent: 0 });
});
