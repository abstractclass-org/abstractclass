// Checks the store in a browser that opens no store for the site (blocked site data): the tab's memory takes its place.
// A write says that storage is blocked and the memory holds it, so a read finds it in this page's visit. Its own file,
// because db.ts opens the store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbDelete, dbEntries, dbGet, dbKeep, dbKeys, dbPut, dbPutMany, dbReadThenDelete, holdsTabOnly,
         onRefusal, refusedAtOpen, tabOnly } from "./db.ts";

globalThis.indexedDB = { open: () => { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;

test("blocked storage: a write says so, and the tab's memory holds it for this visit", async () => {
  const heard: string[] = [];
  onRefusal(why => heard.push(why));
  assert.equal(holdsTabOnly(), false);
  assert.equal(await dbGet(STORES.games, "a"), undefined);
  assert.deepEqual(heard, ["blocked"]); // the refusal at the open, once
  assert.equal(await refusedAtOpen(), "blocked");
  assert.equal(await dbKeep(STORES.games, "a", { moves: ["x"] }), "blocked");
  assert.equal(await dbPut(STORES.games, "b", 2), false);
  assert.deepEqual(await dbGet(STORES.games, "a"), { moves: ["x"] });
  assert.deepEqual(tabOnly(STORES.games, "a"), { why: "blocked", fault: false });
  assert.equal(tabOnly(STORES.games, "none"), null);
  assert.equal(holdsTabOnly(), true);
  assert.deepEqual(await dbEntries(STORES.games), [["a", { moves: ["x"] }], ["b", 2]]);
  assert.deepEqual(await dbKeys(STORES.games), ["a", "b"]);
  assert.deepEqual(heard, ["blocked"]);
});

test("blocked storage: a read gives a copy, so a change of it changes nothing kept", async () => {
  const read = await dbGet<{ moves: string[] }>(STORES.games, "a");
  read!.moves.push("y");
  assert.deepEqual(await dbGet(STORES.games, "a"), { moves: ["x"] });
});

test("blocked storage: a value that the browser cannot copy is a fault: nothing is kept", async () => {
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await dbKeep(STORES.games, "f", () => 1), "blocked");
  } finally {
    console.error = error;
  }
  assert.equal(await dbGet(STORES.games, "f"), undefined);
  assert.equal(tabOnly(STORES.games, "f"), null);
});

test("blocked storage: many values, a removal and a chosen removal work in the memory", async () => {
  assert.equal(await dbPutMany(STORES.analysis, [["k1", 1], ["k2", 2], ["k3", 3]]), 3);
  assert.equal(await dbDelete(STORES.analysis, "k1"), true);
  assert.equal(await dbReadThenDelete(STORES.analysis, [STORES.games], (keys, entries) => {
    assert.deepEqual(keys, ["k2", "k3"]);
    assert.deepEqual(entries[STORES.games].map(([k]) => k), ["a", "b"]);
    return ["k3"];
  }), false); // the memory let it go, and the store, which this page never read, can hold others
  assert.deepEqual(await dbEntries(STORES.analysis), [["k2", 2]]);
});
