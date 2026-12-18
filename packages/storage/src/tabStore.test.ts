// Checks the tab's memory after a write that the browser refuses for space (a full store): the memory holds the write,
// a read joins the store's records and the memory's with no key twice, a later write that the store keeps takes the key
// out of the memory, and a write that fails in another way stays the fault that it is, held in the memory too. A
// browser whose store keeps every write leaves the memory empty. Its own file, because db.ts opens the store once in a
// run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbDelete, dbDeleteWhere, dbEntries, dbEntriesWhere, dbGet, dbGetMany, dbKeep, dbKeys, dbPutMany,
         dbReadThenDelete, holdsTabOnly, onRefusal, refusedAtOpen, tabOnly } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

const db = memoryDb(); // before the first read or write: db.ts opens the store once
const heard: string[] = [];
onRefusal(why => heard.push(why));

test("a store that keeps every write: the memory holds nothing, and nothing is refused", async () => {
  assert.equal(await dbKeep(STORES.games, "old", { n: 1 }), null);
  assert.equal(await dbKeep(STORES.games, "kept", { n: 2 }), null);
  assert.equal(await dbPutMany(STORES.analysis, [["a1", 1], ["a3", 3]]), 2);
  assert.equal(holdsTabOnly(), false);
  assert.equal(await refusedAtOpen(), null);
  assert.deepEqual(heard, []);
});

test("a full store: a new game is held in the tab, and the games kept before stay readable", async () => {
  db.full();
  assert.equal(await dbKeep(STORES.games, "new", { n: 3 }), "full");
  assert.deepEqual(heard, ["full"]);
  assert.equal(holdsTabOnly(), true);
  assert.deepEqual(tabOnly(STORES.games, "new"), { why: "full", fault: false });
  assert.equal(tabOnly(STORES.games, "old"), null);
  assert.deepEqual(await dbGet(STORES.games, "new"), { n: 3 });
  assert.deepEqual(await dbGet(STORES.games, "old"), { n: 1 });
  assert.equal(db.rows(STORES.games).has("new"), false); // the store itself has not changed
});

test("a full store: a refused change of a kept game is read in its place, and the game is not in the tab alone", async () => {
  assert.equal(await dbKeep(STORES.games, "old", { n: 1, reviewed: true }), "full");
  assert.equal(tabOnly(STORES.games, "old"), null); // the store keeps its older value
  assert.deepEqual(await dbGet(STORES.games, "old"), { n: 1, reviewed: true });
  assert.deepEqual(db.rows(STORES.games).get("old"), { n: 1 }); // never changed by the memory
});

test("a read joins the store's records and the memory's: in key order, each key once, the memory's value", async () => {
  assert.equal(await dbPutMany(STORES.analysis, [["a2", 2], ["a3", 30]]), 2);
  assert.deepEqual(await dbEntries(STORES.games), [["kept", { n: 2 }], ["new", { n: 3 }], ["old", { n: 1, reviewed: true }]]);
  assert.deepEqual(await dbKeys(STORES.analysis), ["a1", "a2", "a3"]);
  assert.deepEqual(await dbEntriesWhere(STORES.analysis, k => k !== "a1"), [["a2", 2], ["a3", 30]]);
  assert.deepEqual(await dbGetMany(STORES.analysis, ["a3", "none", "a1"]), [30, undefined, 1]);
  assert.deepEqual(heard, ["full"]); // the first refusal alone
});

test("a write that fails for another reason stays a fault, and the memory holds it with no refusal", async () => {
  db.full(false);
  const errors: unknown[][] = [], log = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    db.hold();
    const kept = dbKeep(STORES.games, "fault", { n: 5 });
    while (!db.puts(STORES.games).includes("fault")) await new Promise(step => setTimeout(step)); // its write is held
    db.release(false); // the transaction fails with no error of space
    assert.equal(await kept, "blocked"); // the fault, as before the memory
    assert.deepEqual(tabOnly(STORES.games, "fault"), { why: "blocked", fault: true });
    assert.deepEqual(await dbGet(STORES.games, "fault"), { n: 5 });
    assert.equal(db.rows(STORES.games).has("fault"), false);
    // Several values in one write: the memory holds them all, and the answer counts them
    db.hold();
    const many = dbPutMany(STORES.analysis, [["f1", 1], ["f2", 2]]);
    while (!db.puts(STORES.analysis).includes("f2")) await new Promise(step => setTimeout(step));
    db.release(false);
    assert.equal(await many, 2);
    assert.deepEqual(tabOnly(STORES.analysis, "f1"), { why: "blocked", fault: true });
    // A value that the browser cannot copy: nothing holds it, and the console says so once
    assert.equal(await dbKeep(STORES.games, "uncopyable", { f: () => 1 }), "blocked");
    assert.equal(tabOnly(STORES.games, "uncopyable"), null);
    assert.equal(await dbGet(STORES.games, "uncopyable"), undefined);
    assert.equal(errors.length, 1);
  } finally { console.error = log; }
  assert.deepEqual(heard, ["full"]); // a fault is no refusal: store_refused is not sent for it
  // A later write that the store keeps takes the fault's keys out of the memory
  assert.equal(await dbKeep(STORES.games, "fault", { n: 6 }), null);
  assert.equal(tabOnly(STORES.games, "fault"), null);
  assert.equal(await dbPutMany(STORES.analysis, [["f1", 1], ["f2", 2]]), 2);
  assert.equal(await dbDeleteWhere(STORES.analysis, k => k.startsWith("f")), true);
  assert.equal(await dbDelete(STORES.games, "fault"), true);
});

test("a later write that the store keeps takes the key out of the memory", async () => {
  assert.equal(await dbKeep(STORES.games, "new", { n: 4 }), null);
  assert.equal(tabOnly(STORES.games, "new"), null);
  assert.deepEqual(db.rows(STORES.games).get("new"), { n: 4 });
  assert.deepEqual(await dbGet(STORES.games, "new"), { n: 4 });
});

test("removals take a key from the store and from the memory", async () => {
  assert.equal(await dbDelete(STORES.games, "old"), true);
  assert.equal(await dbGet(STORES.games, "old"), undefined);
  assert.equal(db.rows(STORES.games).has("old"), false);
  assert.equal(await dbDeleteWhere(STORES.analysis, k => k === "a3"), true);
  assert.deepEqual(await dbEntries(STORES.analysis), [["a1", 1], ["a2", 2]]);
  assert.equal(await dbReadThenDelete(STORES.analysis, [STORES.games], (keys, entries) => {
    assert.deepEqual(keys, ["a1", "a2"]);
    assert.deepEqual(entries[STORES.games].map(([k]) => k), ["kept", "new"]);
    return ["a2"];
  }), true);
  assert.deepEqual(await dbEntries(STORES.analysis), [["a1", 1]]);
  assert.equal(holdsTabOnly(), false);
});
