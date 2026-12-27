// Checks the store in a page of an older version, when a newer version of the site opens the database in another tab: the
// page closes its connection, so that the newer one can upgrade. A write that runs then is kept, a later one goes to the
// tab's memory, and the games and the variations that the store had stay readable. Its own file, because db.ts opens the
// store once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbDelete, dbDeleteWhere, dbEntries, dbEntriesWhere, dbGet, dbGetMany, dbKeep, dbKeys, dbRead,
         dbReadThenDelete, dbUpdate, holdsTabOnly, onRefusal, refusedAtOpen, tabOnly } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

const store = memoryDb();
const heard: string[] = [];
onRefusal(why => heard.push(why));

test("a write that runs as the newer version asks is kept, and the newer version gets the store after it", async () => {
  assert.equal(await dbKeep(STORES.games, "kept", { n: 1 }), null);
  assert.equal(await dbKeep(STORES.branches, "kept", ["b1"]), null);
  assert.equal(await dbKeep(STORES.analysis, "result", 1), null);
  store.hold();
  const running = dbKeep(STORES.games, "running", { n: 2 }), changing = dbUpdate(STORES.games, "kept", () => ({ n: 3 }));
  await new Promise(done => setTimeout(done, 5)); // both transactions have begun, and neither has ended
  let asked: string | null = null;
  const newer = store.askVersion(4).then(answer => (asked = answer));
  assert.deepEqual(heard, ["newerTab"]); // the page hears it at that moment
  const after = dbKeep(STORES.games, "after", { n: 4 });
  await new Promise(done => setTimeout(done, 5));
  assert.equal(asked, null); // the running writes come first
  store.release();
  assert.equal(await newer, "done");
  assert.equal(await running, null);
  assert.equal(await changing, null);
  assert.deepEqual([...store.rows(STORES.games)], [["kept", { n: 3 }], ["running", { n: 2 }]]);
  assert.equal(await after, "newerTab"); // told as not kept, and held in the tab
  assert.deepEqual(tabOnly(STORES.games, "after"), { why: "newerTab", fault: false });
  assert.equal(tabOnly(STORES.games, "running"), null);
  assert.equal(await refusedAtOpen(), "newerTab");
  assert.deepEqual(heard, ["newerTab"]);
  assert.equal(holdsTabOnly(), true);
});

test("after it, the page reads the games and the variations as the store had them, with the tab's changes", async () => {
  assert.deepEqual(await dbGet(STORES.games, "kept"), { n: 3 });
  assert.deepEqual(await dbRead(STORES.branches, "kept"), { value: ["b1"], unread: false });
  assert.deepEqual(await dbKeys(STORES.games), ["after", "kept", "running"]);
  assert.deepEqual(await dbEntries(STORES.games), [["after", { n: 4 }], ["kept", { n: 3 }], ["running", { n: 2 }]]);
  assert.deepEqual(await dbEntriesWhere(STORES.games, k => k === "kept"), [["kept", { n: 3 }]]);
  assert.deepEqual(await dbGetMany(STORES.games, ["running", "none", "after"]), [{ n: 2 }, undefined, { n: 4 }]);
  assert.equal(await dbGet(STORES.analysis, "result"), undefined); // an analysis is not read as the store closes
});

test("after it, a change is made to the store's value and stays in the tab", async () => {
  const outcome = await dbUpdate<{ n: number; name?: string }>(STORES.games, "kept", old => ({ ...old!, name: "x" }));
  assert.equal(outcome, "newerTab");
  assert.deepEqual(await dbGet(STORES.games, "kept"), { n: 3, name: "x" });
  assert.deepEqual(store.rows(STORES.games).get("kept"), { n: 3 });
});

test("after it, a variation of a game that the store has stays in the tab, and one of a deleted game does not", async () => {
  const kept = await dbUpdate<string[]>(STORES.branches, "running", () => ["b2"], STORES.games);
  assert.equal(kept, "newerTab");
  assert.deepEqual(await dbGet(STORES.branches, "running"), ["b2"]);
  await dbUpdate<string[]>(STORES.branches, "none", () => ["b3"], STORES.games);
  assert.equal(await dbGet(STORES.branches, "none"), undefined);
});

test("after it, no removal is told as made: the store still holds the records", async () => {
  assert.equal(await dbDelete(STORES.games, "running"), false);
  assert.deepEqual(await dbGet(STORES.games, "running"), { n: 2 });
  assert.equal(await dbDeleteWhere(STORES.analysis, () => true), false);
  assert.equal(await dbReadThenDelete(STORES.analysis, [STORES.games], () => ["result"]), false);
  assert.equal(store.rows(STORES.analysis).get("result"), 1);
});

test("a page that listens after it hears it at once, and the refusal is told once", () => {
  const late: string[] = [];
  onRefusal(why => late.push(why));
  assert.deepEqual([late, heard], [["newerTab"], ["newerTab"]]);
});

test("after it, each read of the store's records gives a copy, as the browser's reads do", async () => {
  const reads = [async () => (await dbGet<{ n: number }>(STORES.games, "running"))!,
                 async () => (await dbGetMany<{ n: number }>(STORES.games, ["running"]))[0]!,
                 async () => (await dbEntriesWhere<{ n: number }>(STORES.games, k => k === "running"))[0][1]];
  for (const read of reads) {
    (await read()).n = 9;
    assert.deepEqual(await read(), { n: 2 });
  }
});
