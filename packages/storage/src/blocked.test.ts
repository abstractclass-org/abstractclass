// Checks the store in a browser that opens no store for the site (blocked site data): every read answers as if the
// store were empty, and a write keeps nothing and says that storage is blocked. Its own file, because db.ts opens the
// store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbKeep, dbPut } from "./db.ts";

globalThis.indexedDB = { open: () => { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;

test("blocked storage: a read finds nothing, and a write keeps nothing and says that storage is blocked", async () => {
  assert.equal(await dbKeep(STORES.games, "a", 1), "blocked");
  assert.equal(await dbPut(STORES.games, "a", 1), false);
  assert.equal(await dbGet(STORES.games, "a"), undefined);
});
