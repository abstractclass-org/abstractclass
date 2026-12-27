// Checks the store in a page whose open upgrades the database for longer than OPEN_WAIT: an upgrade that has begun is
// not blocked by another tab, so the page waits for it. Its own file, because db.ts opens the store once in a run. Run:
// npm test.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { OPEN_WAIT, refusedAtOpen } from "./db.ts";

const request = { result: { objectStoreNames: { contains: () => true } } } as unknown as IDBOpenDBRequest;
globalThis.indexedDB = { open: () => request } as unknown as IDBFactory;

test("an open that upgrades for a long time: the page has the store after it", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const refused = refusedAtOpen();
  mock.timers.tick(OPEN_WAIT - 1);
  request.onupgradeneeded!({} as IDBVersionChangeEvent);
  mock.timers.tick(OPEN_WAIT);
  request.onsuccess!({} as Event);
  assert.equal(await refused, null);
});
