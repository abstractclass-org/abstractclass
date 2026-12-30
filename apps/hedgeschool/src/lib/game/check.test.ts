// Checks what the checks of a record and of a position answer when the engine does not start (check.ts): each throws
// the engine's failure in the site's line, and answers no game or position unchecked, so nothing is kept. The browser's
// fetch and Worker are stand-ins. And the words for a start that the engine cannot read, by where the start stands. The
// checks by the engine's rules themselves run in the browser tests. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineError } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { checkMoves, checkPosition, gameRefused } from "./check.ts";
import { importRecord } from "./import.ts";
import { parseRecord } from "./record.ts";

const TEXT = "1. D10-G10 2. N11-Q10 L10-N11 *", RECORD = parseRecord(TEXT);
const unstarted = (cause: RegExp) => (e: unknown) => e instanceof EngineFailed && e.fault === "unstarted"
  && e.message === "The engine did not start. Load the page again." && e.cause instanceof Error && cause.test(e.cause.message);
/** The browser's Worker, which Node lacks. It takes no request: a manifest that names no module fails before one. */
globalThis.Worker = class { terminate() {} } as unknown as typeof Worker;

const NO_MODULE = /^the manifest lacks the CPU module/;
/** The answers for the engine's manifest that start no engine, each with the cause that the failure keeps. */
const ANSWERS: [string, () => Promise<Response>, RegExp][] = [
  ["the manifest answers 404", async () => new Response(null, { status: 404 }), /^this site has no engine files$/],
  ["the manifest does not come", async () => { throw new TypeError("Failed to fetch"); }, /^Failed to fetch$/],
  ["the manifest names no module", async () => Response.json({ artifacts: [] }), NO_MODULE],
];
for (const [name, answer, cause] of ANSWERS) {
  test(`${name}: no record and no position passes unchecked`, async () => {
    globalThis.fetch = answer as typeof fetch;
    await assert.rejects(checkMoves(RECORD), unstarted(cause));
    await assert.rejects(checkPosition("A10-D10,D10-E13* Q10-T10 r2 0/0 1"), unstarted(cause));
    await assert.rejects(importRecord(TEXT, RECORD), unstarted(cause)); // the paste's and the import page's
  });
}

test("a manifest that the caller gives (a review file's load) and that names no module: no record passes unchecked", async () => {
  await assert.rejects(checkMoves(RECORD, { artifacts: [] }), unstarted(NO_MODULE));
});

test("a start that the engine cannot read: one that the Import gives apart has the words of a position with no moves", () => {
  const error = "a position has 5 fields, not 3", refused = new EngineError({ id: "", error, field: "position" });
  assert.deepEqual(gameRefused(refused, true),
                   { problem: `Hedge School cannot read the position: ${refused.message}`, cuts: null, about: "position" });
  assert.deepEqual(gameRefused(refused), // in the record's own tag: the Import's, a link's and a kept game's
                   { problem: `The engine refused the game: ${refused.message}`, cuts: null, about: "position" });
  const other = new EngineError({ id: "", error: "too many moves", field: "moves" });
  assert.equal(gameRefused(other, true).problem, `The engine refused the game: ${other.message}`);
});
