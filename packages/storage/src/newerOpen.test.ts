// Checks the store in a page of an older version that first asks for the store after a newer version of the site had it:
// the browser opens no older version (VersionError), and the page says the same as one whose store closed (newerTab). Its
// own file, because db.ts opens the store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbKeep, onRefusal, refusedAtOpen } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

test("an open after a newer version had the store: newerTab, and the tab's memory holds the values", async () => {
  const store = memoryDb();
  assert.equal(await store.askVersion(4), "done");
  const heard: string[] = [];
  onRefusal(why => heard.push(why));
  assert.equal(await refusedAtOpen(), "newerTab");
  assert.deepEqual(heard, ["newerTab"]);
  assert.equal(await dbKeep(STORES.games, "a", 1), "newerTab");
  assert.equal(await dbGet(STORES.games, "a"), 1);
  assert.equal(store.rows(STORES.games).size, 0);
});
