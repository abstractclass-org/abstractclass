// Checks the store in a page while another tab deletes the database: the browser asks the page to close, as for a newer
// version. The page closes, and its next call opens the store anew. No newer version of the site is there, so nothing is
// refused or said. Its own file, because db.ts opens the store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbKeep, holdsTabOnly, onNewerTab, onRefusal, refusedAtOpen } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

test("a deletion of the database: the page closes, and then keeps its changes in the new store", async () => {
  const store = memoryDb(), heard: string[] = [];
  onRefusal(why => heard.push(why));
  onNewerTab(() => heard.push("told"));
  assert.equal(await dbKeep(STORES.games, "a", 1), null);
  assert.equal(await store.askVersion(null), "done");
  assert.equal(await dbGet(STORES.games, "a"), undefined); // deleted with the database
  assert.equal(await dbKeep(STORES.games, "b", 2), null);
  assert.deepEqual([...store.rows(STORES.games)], [["b", 2]]);
  assert.equal(await refusedAtOpen(), null);
  assert.equal(holdsTabOnly(), false);
  assert.deepEqual(heard, []);
});
