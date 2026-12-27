// Checks the store in a page whose open gets no answer: the browser fires `blocked` only at the first open that waits
// alone, so a later load or tab waits in silence until the older tab closes. After OPEN_WAIT the open counts as blocked by
// another tab, and a late connection closes. Its own file, because db.ts opens the store once in a run. Run: npm test.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { OPEN_WAIT, STORES, dbGet, dbKeep, refusedAtOpen } from "./db.ts";

let closed = 0;
const request = { result: { close: () => { closed++; } } } as unknown as IDBOpenDBRequest;
globalThis.indexedDB = { open: () => request } as unknown as IDBFactory;

test("an open with no answer: it waits as long as a slow one takes, then another tab blocks it", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let answer: string | null = "none yet";
  const kept = dbKeep(STORES.games, "a", 1), refused = refusedAtOpen().then(why => (answer = why));
  mock.timers.tick(OPEN_WAIT - 1);
  await new Promise(done => setImmediate(done));
  assert.equal(answer, "none yet");
  mock.timers.tick(1);
  assert.equal(await refused, "otherTab");
  assert.equal(await kept, "otherTab");
  assert.equal(await dbGet(STORES.games, "a"), 1); // the tab's memory
  request.onsuccess!({} as Event); // the older tab closes
  assert.equal(closed, 1);
  assert.equal(await refusedAtOpen(), "otherTab");
});
