// Checks the store in a browser whose open request fails with an error that is not about space: the kind is "blocked".
// An open that another tab blocks has a kind of its own (otherTab.test.ts). Its own file, because db.ts opens the store
// once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { refusedAtOpen } from "./db.ts";

globalThis.indexedDB = {
  open: () => {
    const request = { error: new DOMException("failed", "UnknownError") } as unknown as IDBOpenDBRequest;
    queueMicrotask(() => request.onerror!({} as Event));
    return request;
  },
} as unknown as IDBFactory;

test("an open request that fails for another reason than space or another tab: blocked", async () => {
  assert.equal(await refusedAtOpen(), "blocked");
});
