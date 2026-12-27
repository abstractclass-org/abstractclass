// Checks a result of the engine that a page writes twice as a newer version of the site takes the store: the first write
// ends in the store, which the page then reads no more, and the second one stays in the tab's memory. Its own file,
// because db.ts opens the store once in a run, and no write of a game may run at that moment. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbPutMany } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

const store = memoryDb();

test("a result written again as the store closes stays in the tab, also when its first write ends late", async () => {
  store.hold();
  const first = dbPutMany(STORES.analysis, [["result", 1]]);
  await new Promise(done => setTimeout(done, 5)); // its transaction has begun, and has not ended
  const newer = store.askVersion(4), second = dbPutMany(STORES.analysis, [["result", 2]]);
  await new Promise(done => setTimeout(done, 5));
  store.release();
  assert.equal(await newer, "done");
  assert.deepEqual([await first, await second], [1, 1]);
  assert.equal(store.rows(STORES.analysis).get("result"), 1);
  assert.equal(await dbGet(STORES.analysis, "result"), 2);
});
