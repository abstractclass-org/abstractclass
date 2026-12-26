// Checks the store in a page whose open another tab blocks: that tab holds an older version of the database open, so
// the browser fires `blocked` at this page's request. The refusal has its own kind, and the tab's memory takes the
// store's place for the visit. The browser still opens the database when the other tab closes: db.ts then closes that
// connection, which nothing uses. Its own file, because db.ts opens the store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbGet, dbKeep, onRefusal, refusedAtOpen, tabOnly } from "./db.ts";

let opens = 0, closed = 0;
const request = { result: { close: () => { closed++; } } } as unknown as IDBOpenDBRequest;
globalThis.indexedDB = {
  open: () => {
    opens++;
    queueMicrotask(() => request.onblocked!({} as IDBVersionChangeEvent));
    return request;
  },
} as unknown as IDBFactory;

test("an open that another tab blocks: a refusal of its own kind, and the tab's memory holds the values", async () => {
  const heard: string[] = [];
  onRefusal(why => heard.push(why));
  assert.equal(await refusedAtOpen(), "otherTab");
  assert.equal(await dbKeep(STORES.games, "a", 1), "otherTab");
  assert.deepEqual(tabOnly(STORES.games, "a"), { why: "otherTab", fault: false });
  assert.equal(await dbGet(STORES.games, "a"), 1);
  assert.deepEqual(heard, ["otherTab"]);
});

test("the other tab closes: the late connection closes, and the page keeps the tab's memory", async () => {
  assert.equal(closed, 0);
  request.onsuccess!({} as Event);
  assert.equal(closed, 1);
  assert.equal(await refusedAtOpen(), "otherTab");
  assert.equal(await dbGet(STORES.games, "a"), 1);
  assert.equal(opens, 1);
});
