// Checks what saveUnfinished (game.svelte.ts) answers for a game in progress that it cannot set aside, on a stand-in
// for the engine's rules worker. What the page does then: packages/practice/src/page.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts"; // after svelteModules.ts
import { EngineError, type EngineWorker } from "@abstractclass/engine/client.ts";
import type { KeptPractice } from "./stampduty.ts";

const { saveUnfinished } = await import("./game.svelte.ts");

const kept = (more: Partial<KeptPractice> = {}): KeptPractice => ({
  version: 1, bot: { network: "test", visits: 1, variety: "low" }, human: 0, name: "", seed: 1, moves: ["a", "b"], builds: [],
  started: "2026-12-25T00:00:00.000Z", ...more,
});
/** A rules worker that fails each request with `error`. */
const failing = (error: Error) => ({ describeGame: async () => { throw error; } }) as unknown as EngineWorker;

test("an engine that fails, or refuses the moves, throws: the page reports a failure, and the game stays", async () => {
  for (const error of [new Error("RuntimeError: unreachable"), new EngineError({ id: "g", error: "illegal move", field: "moves" })])
    await assert.rejects(saveUnfinished(kept(), failing(error)), error);
});

test("a kept start that the site cannot read answers null, with no request to the engine", async () => {
  assert.equal(await saveUnfinished(kept({ start: "not a position" }), failing(new Error("asked"))), null);
});
