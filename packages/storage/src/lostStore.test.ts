// Checks the store in a page whose connection the browser closed by itself, with no `versionchange`. Safari does it to a
// page that it keeps for Back, when a newer version of the site asks for the store. The page's next call opens the store
// again, and so hears what it missed. Its own file, because a newer version closes the store for the rest of a run. Run:
// npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbKeep, dbUpdate, onRefusal, refusedAtOpen, tabOnly } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

const store = memoryDb();
const heard: string[] = [];
onRefusal(why => heard.push(why));

test("a connection that the browser closed: the next calls open the store again, and are kept", async () => {
  assert.equal(await dbKeep(STORES.games, "kept", 1), null);
  store.lose();
  const [read, written] = await Promise.all([dbGet(STORES.games, "kept"), dbKeep(STORES.games, "next", 2)]);
  assert.deepEqual([read, written, store.rows(STORES.games).get("next")], [1, null, 2]);
  assert.equal(await refusedAtOpen(), null);
});

test("a newer version took the store meanwhile: the next change says so, and is no fault", async () => {
  store.full();
  assert.equal(await dbKeep(STORES.games, "refused", 0), "full");
  store.full(false);
  store.lose();
  assert.equal(await store.askVersion(4), "done");
  assert.equal(await dbKeep(STORES.games, "late", 3), "newerTab");
  assert.deepEqual(tabOnly(STORES.games, "late"), { why: "newerTab", fault: false });
  assert.deepEqual(heard, ["full", "newerTab"]); // each reason once, also after another one
});

test("a store that the page did not read as it closed can hold the game: a change of its variations stays", async () => {
  assert.equal(await dbUpdate<string[]>(STORES.branches, "kept", () => ["b"], STORES.games), "newerTab");
  assert.deepEqual(await dbGet(STORES.branches, "kept"), ["b"]);
});
