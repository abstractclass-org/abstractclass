// Checks the tab's memory after a write that the browser refuses for space (a full store): the memory holds the write,
// a read joins the store's records and the memory's with no key twice, a later write that the store keeps takes the key
// out of the memory, and a write that fails in another way stays the fault that it is, held in the memory too. A
// browser whose store keeps every write leaves the memory empty. Its own file, because db.ts opens the store once in a
// run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORES, dbRead, dbUpdate, dbDelete, dbDeleteWhere, dbEntries, dbEntriesWhere, dbGet, dbGetMany, dbKeep, dbKeys, dbPutMany,
         dbReadThenDelete, holdsTabOnly, onKept, onRefusal, refusedAtOpen, tabChange, tabOnly } from "./db.ts";
import { memoryDb } from "./memoryDb.ts";

const db = memoryDb(); // before the first read or write: db.ts opens the store once
// The database that db.ts opens, whose puts a test can make throw
let database!: { transaction(names: string[], mode?: IDBTransactionMode): IDBTransaction };
const factory = globalThis.indexedDB as unknown as { open(): { result: typeof database } }, openDb = factory.open;
factory.open = () => { const request = openDb(); database = request.result; return request; };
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
  assert.deepEqual(heard, ["full"]); // each reason once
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

type Row = { a?: number; b?: number };
const rowsOf = () => db.rows(STORES.games);
const turn = () => new Promise(step => setTimeout(step));
test("a change reads and writes in one transaction: changes at one moment all stay, and one that changes nothing "
     + "writes nothing", async () => {
  await Promise.all([dbUpdate<Row>(STORES.games, "u", r => ({ ...r, a: 1 })), dbUpdate<Row>(STORES.games, "u", r => ({ ...r, b: 2 }))]);
  assert.deepEqual(rowsOf().get("u"), { a: 1, b: 2 });
  const writes = db.puts(STORES.games).length;
  assert.equal(await dbUpdate<Row>(STORES.games, "u", () => undefined), null);
  assert.equal(await dbUpdate<Row>(STORES.games, "none", r => r && { ...r, a: 1 }), null);
  assert.equal(db.puts(STORES.games).length, writes);
  await assert.rejects(dbUpdate<Row>(STORES.games, "u", () => { throw new Error("the caller's own"); }), /the caller's own/);
});

test("refused changes wait in the memory, and go onto the record as the store has it then", async () => {
  db.full();
  assert.equal(await dbUpdate<Row>(STORES.games, "u", r => ({ ...r, a: 5 })), "full");
  assert.equal(await dbUpdate<Row>(STORES.games, "u", r => ({ ...r, a: r!.a! + 1 })), "full");
  db.full(false);
  assert.deepEqual([tabOnly(STORES.games, "u"), tabChange(STORES.games, "u")], [null, { why: "full", fault: false }]);
  rowsOf().set("u", { a: 1, b: 9 }); // another tab's change
  assert.deepEqual(await dbGet(STORES.games, "u"), { a: 6, b: 9 });
  assert.equal(await dbUpdate<Row>(STORES.games, "u", () => undefined), null); // the store has room
  assert.deepEqual([rowsOf().get("u"), tabChange(STORES.games, "u")], [{ a: 6, b: 9 }, null]);
});

test("two changes at one moment that a full store refuses: the memory holds both", async () => {
  rowsOf().set("both", {});
  db.full();
  const set = (change: Row) => dbUpdate<Row>(STORES.games, "both", r => ({ ...r, ...change }));
  assert.deepEqual(await Promise.all([set({ a: 1 }), set({ b: 2 })]), ["full", "full"]);
  db.full(false);
  assert.deepEqual([rowsOf().get("both"), await dbGet(STORES.games, "both")], [{}, { a: 1, b: 2 }]);
  await dbDelete(STORES.games, "both");
});

test("a whole value that fails while the tab keeps a newer one: the newer one stands", async () => {
  await dbKeep(STORES.branches, "k", "first");
  db.fail(1, "readwrite", STORES.branches);
  const answers = await Promise.all([dbKeep(STORES.branches, "k", "older"), dbKeep(STORES.branches, "k", "newer")]);
  assert.deepEqual([answers, db.rows(STORES.branches).get("k"), await dbGet(STORES.branches, "k"), tabChange(STORES.branches, "k")],
                   [["blocked", null], "newer", "newer", null]);
  // Both refused: the memory holds the newer one
  db.full();
  await Promise.all([dbKeep(STORES.branches, "k", "older"), dbKeep(STORES.branches, "k", "newest")]);
  db.full(false);
  assert.deepEqual([db.rows(STORES.branches).get("k"), await dbGet(STORES.branches, "k")], ["newer", "newest"]);
  await dbDelete(STORES.branches, "k");
});

test("the stand-in refuses a request on a transaction that ended, as a browser does", async () => {
  const store = database.transaction([STORES.games], "readwrite").objectStore(STORES.games);
  await turn(); // nothing was asked in a turn of the event loop
  await turn();
  assert.throws(() => store.put({}, "late"), { name: "TransactionInactiveError" });
});

test("a whole value that was refused gives way to a newer one of another tab", async () => {
  db.full();
  await dbKeep(STORES.games, "u", { a: 7 });
  db.full(false);
  assert.deepEqual(await dbGet(STORES.games, "u"), { a: 7 });
  rowsOf().set("u", { a: 8 });
  assert.equal(await dbUpdate<Row>(STORES.games, "u", r => ({ ...r, b: 1 })), null);
  assert.deepEqual(rowsOf().get("u"), { a: 8, b: 1 });
});

test("a record deleted meanwhile stays deleted, for each read and for the next change", async () => {
  db.full();
  await dbUpdate<Row>(STORES.games, "u", () => ({ a: 1 }));
  db.full(false);
  rowsOf().delete("u");
  assert.equal(await dbGet(STORES.games, "u"), undefined);
  assert.deepEqual(await dbGetMany(STORES.games, ["u"]), [undefined]);
  assert.equal((await dbKeys(STORES.games)).includes("u"), false);
  assert.equal((await dbEntries(STORES.games)).some(([k]) => k === "u"), false);
  assert.equal(await dbUpdate<Row>(STORES.games, "u", r => r && { ...r, b: 1 }), null);
  assert.equal(rowsOf().has("u"), false);
});

test("a record that this tab alone held, which another tab then kept and deleted, stays deleted", async () => {
  db.full();
  await dbUpdate<Row>(STORES.games, "n", () => ({ a: 1 }));
  db.full(false);
  assert.deepEqual([tabOnly(STORES.games, "n"), tabChange(STORES.games, "n")], [{ why: "full", fault: false }, null]);
  rowsOf().set("n", { b: 1 });
  assert.deepEqual(await dbGet(STORES.games, "n"), { a: 1 }); // the change, made to the other tab's record
  assert.deepEqual([tabOnly(STORES.games, "n"), tabChange(STORES.games, "n")], [null, { why: "full", fault: false }]);
  rowsOf().delete("n");
  assert.equal(await dbGet(STORES.games, "n"), undefined);
  assert.equal(await dbUpdate<Row>(STORES.games, "n", r => r && { ...r, b: 2 }), null);
  assert.equal(rowsOf().has("n"), false);
});

test("a read that fails is told from a record that is not there", async () => {
  rowsOf().set("r", { a: 1 });
  db.fail(1, "readonly", STORES.games);
  assert.deepEqual(await dbRead(STORES.games, "r"), { value: undefined, unread: true });
  assert.deepEqual(await dbRead(STORES.games, "r"), { value: { a: 1 }, unread: false });
  assert.deepEqual(await dbRead(STORES.games, "none"), { value: undefined, unread: false });
  // Also where the memory holds a value: another tab can have written a newer one, which this tab has not seen
  db.full();
  await dbUpdate<Row>(STORES.games, "r", r => ({ ...r, b: 1 }));
  db.full(false);
  rowsOf().set("r", { a: 5 });
  db.fail(1, "readonly", STORES.games);
  assert.deepEqual(await dbRead(STORES.games, "r"), { value: { a: 1, b: 1 }, unread: true });
  assert.deepEqual(await dbRead(STORES.games, "r"), { value: { a: 5, b: 1 }, unread: false });
  await dbDelete(STORES.games, "r");
});

test("a change made while the browser reads and writes nothing goes onto the record once it reads", async () => {
  rowsOf().set("r", { a: 1 });
  db.hold();
  const change = dbUpdate<Row>(STORES.games, "r", r => ({ ...r, b: 2 }));
  while (!db.puts(STORES.games).length) await turn();
  await turn();
  db.fail(1, "readonly", STORES.games);
  db.release(false);
  assert.equal(await change, "blocked");
  assert.deepEqual(await dbGet(STORES.games, "r"), { a: 1, b: 2 });
  assert.equal(await dbUpdate<Row>(STORES.games, "r", () => undefined), null);
  assert.deepEqual(rowsOf().get("r"), { a: 1, b: 2 });
});

test("a put that throws in the transaction is a fault that the memory holds, and a value with no copy keeps nothing", async () => {
  const { transaction } = database;
  const throwing = (name: string) => ((names, mode) => {
    const tx = transaction(names, mode), objectStore = tx.objectStore.bind(tx);
    tx.objectStore = (n: string) => ({ ...objectStore(n), put: () => { throw new DOMException("no", name); } }) as unknown as IDBObjectStore;
    return tx;
  }) as typeof transaction;
  const shown = console.error;
  console.error = () => {};
  try {
    assert.equal(await dbUpdate<Row>(STORES.games, "t", () => ({ a: () => 1 }) as never), "blocked"); // no browser copies it
    assert.equal(tabOnly(STORES.games, "t"), null);
    database.transaction = throwing("DataCloneError");
    assert.equal(await dbUpdate<Row>(STORES.games, "t", () => ({ a: 1 })), "blocked");
    assert.equal(tabOnly(STORES.games, "t"), null);
    database.transaction = throwing("UnknownError");
    assert.equal(await dbUpdate<Row>(STORES.games, "t", () => ({ a: 1 })), "blocked");
    assert.deepEqual(tabOnly(STORES.games, "t"), { why: "blocked", fault: true });
  } finally { database.transaction = transaction; console.error = shown; }
});

test("a record that belongs to another store's: written while that one is there, in the store or in the memory", async () => {
  const add = (n: number) => dbUpdate<number[]>(STORES.branches, "o", v => [...(v ?? []), n], STORES.games);
  const kept = () => db.rows(STORES.branches).get("o");
  assert.equal(await add(1), null);
  assert.equal(kept(), undefined); // no game
  rowsOf().set("o", { a: 1 });
  await add(2);
  assert.deepEqual(kept(), [2]);
  db.full();
  assert.equal(await add(3), "full");
  assert.deepEqual(await dbGet(STORES.branches, "o"), [2, 3]);
  db.full(false);
  rowsOf().delete("o"); // another tab deletes the game alone: the change that waited goes too
  assert.equal(await add(4), null);
  assert.deepEqual([kept(), tabOnly(STORES.branches, "o"), tabChange(STORES.branches, "o")], [[2], null, null]);
  db.full();
  await dbKeep(STORES.games, "o", { a: 1 }); // the memory alone has the game
  db.full(false);
  await add(5);
  assert.deepEqual(kept(), [2, 5]);
  for (const store of [STORES.games, STORES.branches]) await dbDelete(store, "o");
});

test("a refused whole value gives way to another tab's newer one, also when this tab reads nothing between the two", async () => {
  rowsOf().set("v", { a: 1 });
  db.full();
  await dbKeep(STORES.games, "v", { a: 2 });
  db.full(false);
  rowsOf().set("v", { a: 3 }); // another tab's write. The older value's key alone would not tell it from { a: 1 }
  assert.deepEqual(await dbGet(STORES.games, "v"), { a: 3 });
  await dbUpdate<Row>(STORES.games, "v", r => ({ ...r, b: 4 }));
  assert.deepEqual(rowsOf().get("v"), { a: 3, b: 4 });
  await dbDelete(STORES.games, "v");
});

// A change that can stay beside its owner (dbUpdate, `beside`), as an import's variations do beside a game. The write
// that follows the owner's has no end that a caller hears: a read of the store comes after it (dbGet)
const addBeside = (key: string, n: number) =>
  dbUpdate<number[]>(STORES.branches, key, v => [...(v ?? []), n], STORES.games, true);
const branchesOf = (key: string) => db.rows(STORES.branches).get(key);
const drop = async (key: string) => { for (const store of [STORES.games, STORES.branches]) await dbDelete(store, key); };
const failOwner = (why: "full" | "fault") => { if (why === "full") db.full(); else db.fail(1, "readwrite", STORES.games); };
const refuse = async (key: string, why: "full" | "fault") => {
  failOwner(why);
  await dbKeep(STORES.games, key, { a: 1 });
  db.full(false);
};
for (const why of ["full", "fault"] as const) {
  const held = why === "full" ? { why: "full", fault: false } : { why: "blocked", fault: true };
  test(`a change beside an owner that the memory alone holds (${why}): it waits there, and goes to the store with the owner`, async () => {
    const key = `i-${why}`;
    // By each write of the owner that the store keeps
    const writes = { dbKeep: () => dbKeep(STORES.games, key, { a: 2 }),
                     dbUpdate: () => dbUpdate<Row>(STORES.games, key, r => ({ ...r, b: 2 })) };
    for (const [name, write] of Object.entries(writes)) {
      await refuse(key, why);
      assert.equal(await addBeside(key, 1), held.why, name);
      assert.equal(await addBeside(key, 2), held.why, name);
      assert.deepEqual([branchesOf(key), tabOnly(STORES.branches, key)], [undefined, held], name);
      assert.deepEqual(await dbGet(STORES.branches, key), [1, 2], name);
      assert.equal(await write(), null, name);
      await dbGet(STORES.branches, key);
      assert.deepEqual([rowsOf().has(key), branchesOf(key), tabOnly(STORES.branches, key)], [true, [1, 2], null], name);
      await drop(key);
    }
  });

  test(`a player's own change after one that waits beside its owner (${why}): refused too, both go with the owner`, async () => {
    const key = `m-${why}`;
    await refuse(key, why);
    await addBeside(key, 1);
    db.full();
    await dbUpdate<number[]>(STORES.branches, key, v => [...(v ?? []), 2], STORES.games);
    db.full(false);
    assert.deepEqual([branchesOf(key), await dbGet(STORES.branches, key)], [undefined, [1, 2]]);
    assert.equal(await dbKeep(STORES.games, key, { a: 2 }), null);
    await dbGet(STORES.branches, key);
    assert.deepEqual([branchesOf(key), tabOnly(STORES.branches, key)], [[1, 2], null]);
    await drop(key);
  });

  test(`a change beside an owner that the store never takes (${why}): the store gets neither, and the memory gives both`, async () => {
    const key = `j-${why}`;
    await refuse(key, why);
    await addBeside(key, 1);
    db.full();
    assert.equal(await dbUpdate<Row>(STORES.games, key, r => ({ ...r, b: 2 })), "full");
    await addBeside(key, 2);
    db.full(false);
    assert.deepEqual([rowsOf().has(key), branchesOf(key)], [false, undefined]);
    assert.deepEqual([await dbGet(STORES.games, key), await dbGet(STORES.branches, key)], [{ a: 1, b: 2 }, [1, 2]]);
    // The game's delete lets both go (games.ts, deleteGame)
    await dbDelete(STORES.games, key);
    await dbDelete(STORES.branches, key, "drop");
    assert.deepEqual([await dbGet(STORES.games, key), await dbGet(STORES.branches, key)], [undefined, undefined]);
  });
}

test("a change beside an owner that the store keeps while the change is on its way: both are in the store", async () => {
  await refuse("k", "full");
  // The change's transaction finds no owner in the store, and the owner's write ends before the memory has the change
  await Promise.all([addBeside("k", 1), dbKeep(STORES.games, "k", { a: 2 })]);
  assert.deepEqual([rowsOf().get("k"), branchesOf("k"), tabOnly(STORES.branches, "k")], [{ a: 2 }, [1], null]);
  await drop("k");
});

test("a change beside an owner whose write is kept, while the store fails the change: it waits for the owner's next write", async () => {
  await refuse("l", "full");
  await addBeside("l", 1);
  db.fail(1, "readwrite", STORES.branches);
  assert.equal(await dbKeep(STORES.games, "l", { a: 2 }), null); // the owner is kept all the same
  assert.deepEqual(await dbGet(STORES.branches, "l"), [1]);
  assert.deepEqual([rowsOf().get("l"), branchesOf("l")], [{ a: 2 }, undefined]);
  assert.equal(await dbKeep(STORES.games, "l", { a: 3 }), null);
  await dbGet(STORES.branches, "l");
  assert.deepEqual([branchesOf("l"), tabOnly(STORES.branches, "l")], [[1], null]);
  await drop("l");
});

for (const first of ["kept", "full", "fault"] as const) {
  test(`a change beside an owner that another tab kept and deleted does not come back with a new one (first write: ${first})`, async () => {
    await refuse("p", "full");
    await addBeside("p", 1);
    rowsOf().set("p", { a: 5 }); // another tab keeps the owner, this tab reads it, and the other tab deletes it
    await dbGet(STORES.games, "p");
    rowsOf().delete("p");
    const owner = () => dbUpdate<Row>(STORES.games, "p", r => r ?? { a: 9 });
    if (first !== "kept") { failOwner(first); assert.notEqual(await owner(), null); db.full(false); }
    assert.equal(await owner(), null);
    assert.equal(await dbGet(STORES.branches, "p"), undefined);
    assert.deepEqual([rowsOf().get("p"), branchesOf("p")], [{ a: 9 }, undefined]);
    await dbDelete(STORES.games, "p");
  });
}

test("the owner's answer does not wait for the write of what waits beside it", async () => {
  for (const write of [() => dbKeep(STORES.games, "q", { a: 2 }), () => dbUpdate<Row>(STORES.games, "q", r => ({ ...r, a: 2 }))]) {
    await refuse("q", "full");
    await addBeside("q", 1);
    const before = db.puts(STORES.games).length;
    db.hold();
    const answer = write();
    while (db.puts(STORES.games).length === before) await turn();
    await turn();
    db.release();
    db.hold(); // the store hangs from here on: the second write gets no end
    const late = new Promise(step => setTimeout(() => step("late"), 200));
    try { assert.equal(await Promise.race([answer, late]), null); } finally { db.release(); }
    assert.deepEqual([await dbGet(STORES.branches, "q"), tabOnly(STORES.branches, "q")], [[1], null]);
    await drop("q");
  }
});

// A record of the store with a change that a full store refused, which the memory holds
async function waiting(key: string) {
  rowsOf().set(key, { a: 1 });
  db.full();
  await dbUpdate<Row>(STORES.games, key, r => ({ ...r, b: 2 }));
  db.full(false);
}
const FULL = { why: "full", fault: false };
test("a delete that the browser fails is no delete while the store holds an older value: the change stays too", async () => {
  await waiting("d");
  db.fail(1, "readwrite", STORES.games);
  // A read that comes during the delete gives the record whole
  assert.deepEqual(await Promise.all([dbDelete(STORES.games, "d"), dbGet(STORES.games, "d")]), [false, { a: 1, b: 2 }]);
  assert.deepEqual([rowsOf().get("d"), tabChange(STORES.games, "d")], [{ a: 1 }, FULL]);
  // The next delete, which the browser takes, removes both. A read that came before it gives the record whole
  assert.deepEqual(await Promise.all([dbGet(STORES.games, "d"), dbDelete(STORES.games, "d")]), [{ a: 1, b: 2 }, true]);
  assert.deepEqual([rowsOf().has("d"), await dbGet(STORES.games, "d"), tabChange(STORES.games, "d")], [false, undefined, null]);
});

test("a delete that the browser fails, of a value that the memory alone holds, removes it", async () => {
  db.full();
  await dbKeep(STORES.games, "e", { a: 1 });
  assert.equal(await dbDelete(STORES.games, "e"), true); // the store refuses the delete too
  db.full(false);
  assert.deepEqual([await dbGet(STORES.games, "e"), tabOnly(STORES.games, "e")], [undefined, null]);
  // A change that comes during such a delete finds no record, and does not bring it back
  db.full();
  await dbKeep(STORES.games, "e", { a: 1 });
  db.full(false);
  await Promise.all([dbDelete(STORES.games, "e"), dbUpdate<Row>(STORES.games, "e", r => r && { ...r, b: 2 })]);
  assert.deepEqual([rowsOf().has("e"), await dbGet(STORES.games, "e"), tabOnly(STORES.games, "e")], [false, undefined, null]);
});

test("a write that comes during a delete stands, whether the browser takes the delete or fails it", async () => {
  /** Deletes a record whose change waits in the memory, with `write` during the delete: the browser takes the delete or
   *  not (`taken`), then the write or not (`room`). Answers the delete's answer and the record then. */
  const during = async (taken: boolean, room: boolean, write: () => Promise<unknown>) => {
    await waiting("m");
    db.hold();
    const deleted = dbDelete(STORES.games, "m");
    await turn();
    const written = write();
    await turn();
    db.full(!room);
    db.release(taken);
    const answer = await deleted;
    await written;
    db.full(false);
    const now = [answer, await dbGet(STORES.games, "m"), tabChange(STORES.games, "m") ?? tabOnly(STORES.games, "m")];
    await dbDelete(STORES.games, "m");
    return now;
  };
  const change = () => dbUpdate<Row>(STORES.games, "m", r => r && { ...r, a: 3 });
  const keep = () => dbKeep(STORES.games, "m", { a: 9 });
  assert.deepEqual(await during(false, true, change), [false, { a: 3, b: 2 }, null]);
  assert.deepEqual(await during(false, false, change), [false, { a: 3, b: 2 }, FULL]);
  assert.deepEqual(await during(false, true, keep), [false, { a: 9 }, null]);
  assert.deepEqual(await during(false, false, keep), [false, { a: 9 }, FULL]);
  assert.deepEqual(await during(true, true, change), [true, undefined, null]);
  assert.deepEqual(await during(true, false, change), [true, undefined, null]);
  assert.deepEqual(await during(true, true, keep), [true, { a: 9 }, null]);
  assert.deepEqual(await during(true, false, keep), [true, { a: 9 }, FULL]);
});

test("a change that the browser refuses just before a delete goes with the record, and leaves no row in the memory", async () => {
  rowsOf().set("p", { a: 1 });
  const { transaction } = database;
  let deleted: Promise<boolean> | undefined;
  // The delete comes while the refused change reads what the store holds
  database.transaction = ((names, mode) => {
    if (mode === "readonly") { db.full(false); deleted ??= dbDelete(STORES.games, "p"); }
    return transaction(names, mode);
  }) as typeof transaction;
  db.full();
  try {
    assert.equal(await dbUpdate<Row>(STORES.games, "p", r => r && { ...r, b: 2 }), "full");
  } finally { database.transaction = transaction; db.full(false); }
  assert.deepEqual([await deleted, rowsOf().has("p")], [true, false]);
  assert.deepEqual([tabChange(STORES.games, "p"), tabOnly(STORES.games, "p")], [null, null]);
});

/** Calls `write`, then a delete of the record "q", at one moment: the browser refuses the write for space, and takes the
 *  delete. Answers what the write answered, the delete's answer, and the record then, in the store and in the memory. */
async function refusedBeforeDelete(write: () => Promise<unknown>, later: () => Promise<unknown> = async () => null) {
  db.full();
  const written = write(), deleted = dbDelete(STORES.games, "q"), after = later();
  await turn(); // the write's transaction has begun, and the delete's waits for its end
  db.full(false);
  const answers = [await written, await deleted];
  await after;
  return [...answers, rowsOf().get("q"), await dbGet(STORES.games, "q"), tabOnly(STORES.games, "q") ?? tabChange(STORES.games, "q")];
}
const make = () => dbUpdate<Row>(STORES.games, "q", r => ({ ...r, a: 1 })); // as saveGame's change, which makes a missing record
for (const [name, write, answer] of [
  ["dbUpdate", make, "full"],
  ["dbKeep", () => dbKeep(STORES.games, "q", { a: 1 }), "full"],
  ["dbPutMany", () => dbPutMany(STORES.games, [["q", { a: 1 }]]), 1],
] as const) test(`a write of ${name} that the browser refuses goes with a delete called after it`, async () => {
  assert.deepEqual(await refusedBeforeDelete(write), [answer, true, undefined, undefined, null], "no record before");
  rowsOf().set("q", { a: 0 });
  assert.deepEqual(await refusedBeforeDelete(write), [answer, true, undefined, undefined, null], "a record of the store");
});

test("a delete takes no refused write of another record, none that is called after it, and none when the browser fails "
     + "the delete", async () => {
  const other = () => dbUpdate<Row>(STORES.games, "q2", () => ({ a: 1 }));
  assert.deepEqual(await refusedBeforeDelete(other), ["full", true, undefined, undefined, null]);
  assert.deepEqual([await dbGet(STORES.games, "q2"), tabOnly(STORES.games, "q2")], [{ a: 1 }, FULL]);
  await dbDelete(STORES.games, "q2");
  // A whole value kept during the delete stands, and so does a refused change that comes once the delete has ended
  assert.deepEqual(await refusedBeforeDelete(make, () => dbKeep(STORES.games, "q", { a: 9 })), ["full", true, { a: 9 }, { a: 9 }, null]);
  await dbDelete(STORES.games, "q");
  db.full();
  assert.equal(await make(), "full");
  db.full(false);
  assert.deepEqual([await dbGet(STORES.games, "q"), tabOnly(STORES.games, "q")], [{ a: 1 }, FULL]);
  await dbDelete(STORES.games, "q");
  // The store refuses the write and the delete: the game that the write made stays
  db.full();
  assert.deepEqual(await Promise.all([make(), dbDelete(STORES.games, "q")]), ["full", false]);
  db.full(false);
  assert.deepEqual([await dbGet(STORES.games, "q"), tabOnly(STORES.games, "q")], [{ a: 1 }, FULL]);
  await dbDelete(STORES.games, "q");
});

test("a delete that the browser fails is no delete once the store holds the record that the memory alone held", async () => {
  const lone = async () => { db.full(); await dbKeep(STORES.games, "l", { a: 1 }); db.full(false); };
  const failing = () => { db.fail(1, "readwrite", STORES.games); return dbDelete(STORES.games, "l"); };
  // The browser takes a change of it, and the delete comes in the middle of that
  await lone();
  let deleted: Promise<boolean> | undefined;
  assert.equal(await dbUpdate<Row>(STORES.games, "l", r => { deleted ??= failing(); return { ...r, b: 2 }; }), null);
  assert.deepEqual([await deleted, await dbGet(STORES.games, "l")], [false, { a: 1, b: 2 }]);
  assert.equal(await dbDelete(STORES.games, "l"), true);
  // Another tab keeps it
  await lone();
  rowsOf().set("l", { a: 7 });
  assert.deepEqual([await failing(), await dbGet(STORES.games, "l")], [false, { a: 7 }]);
  assert.equal(await dbDelete(STORES.games, "l"), true);
});

test("a removal of several keys that the browser fails leaves the store's values and the memory's", async () => {
  await waiting("w");
  db.fail(1, "readwrite", STORES.games);
  assert.equal(await dbDeleteWhere(STORES.games, k => k === "w"), false);
  assert.deepEqual([rowsOf().get("w"), await dbGet(STORES.games, "w"), tabChange(STORES.games, "w")], [{ a: 1 }, { a: 1, b: 2 }, FULL]);
  assert.equal(await dbDeleteWhere(STORES.games, k => k === "w"), true);
  assert.deepEqual([rowsOf().has("w"), tabChange(STORES.games, "w")], [false, null]);
});

/** A player's own change, which does not wait beside its owner. */
const add = (n: number) => dbUpdate<number[]>(STORES.branches, "k", v => [...(v ?? []), n], STORES.games);
/** What a page hears of the records that the store has kept (onKept) while `job` runs, and after it up to the end of
 *  two reads that are asked for then: a write that fails reads the store once more before it ends. */
async function heardIn(job: () => Promise<unknown>) {
  const heard: string[] = [], stop = onKept((store, key, lost) => heard.push(`${store} ${key}${lost ? " lost" : ""}`));
  try { await job(); for (let k = 0; k < 2; k++) await dbGet(STORES.branches, "k"); } finally { stop(); }
  return heard;
}

test("a page hears what the store keeps of the memory: first what waits beside a game, then the game", async () => {
  const save = () => dbUpdate<Row>(STORES.games, "k", r => ({ ...r, b: 2 }));
  await refuse("k", "full");
  db.full();
  assert.deepEqual(await heardIn(async () => { await addBeside("k", 1); await add(2); }), []); // both refused
  db.full(false);
  assert.deepEqual(await heardIn(save), ["branches k", "games k"]);
  assert.deepEqual(branchesOf("k"), [1, 2]);
  assert.deepEqual(await heardIn(async () => { await save(); await add(3); }), []);
  // The game goes to the store, and a full store refuses what waits beside it: that is not kept
  await drop("k");
  await refuse("k", "full");
  await addBeside("k", 1);
  db.fail(1, "readwrite", STORES.branches);
  assert.deepEqual(await heardIn(() => dbKeep(STORES.games, "k", { a: 2 })), ["games k"]);
  assert.ok(tabOnly(STORES.branches, "k"));
  // A put of several values brings it too
  assert.deepEqual(await heardIn(() => dbPutMany(STORES.games, [["k", { a: 3 }]])), ["branches k"]);
  assert.deepEqual([branchesOf("k"), tabOnly(STORES.branches, "k")], [[1], null]);
  await drop("k");
});

test("a page hears that a deleted record is lost, but no failed delete and no write of another tab", async () => {
  const refused = async (n: number) => { db.full(); await add(n); db.full(false); };
  rowsOf().set("k", { a: 1 });
  await refused(1);
  const otherTab = async () => { rowsOf().set("k", { a: 2 }); db.rows(STORES.branches).set("k", [9]); };
  assert.deepEqual(await heardIn(otherTab), []);
  db.fail(1, "readwrite", STORES.branches);
  assert.deepEqual(await heardIn(() => dbDelete(STORES.branches, "k")), []); // the change stays in the memory
  assert.deepEqual(await heardIn(() => dbDelete(STORES.branches, "k")), ["branches k lost"]);
  assert.deepEqual(await heardIn(() => dbDelete(STORES.branches, "k")), []); // nothing is left to lose
  rowsOf().set("k", { a: 1 });
  db.rows(STORES.branches).set("k", [1]);
  await refused(2);
  db.rows(STORES.branches).delete("k"); // in another tab, which then brings the game again
  assert.deepEqual(await heardIn(() => add(3)), ["branches k lost"]);
  assert.deepEqual(branchesOf("k"), [3]);
  await refused(4);
  let heard = 0;
  onKept(() => heard++)();
  await add(5);
  assert.deepEqual([heard, branchesOf("k")], [0, [3, 4, 5]]);
  await refused(6);
  rowsOf().delete("k"); // another tab deletes the game, and the next change finds that out
  assert.deepEqual(await heardIn(() => add(7)), ["branches k lost"]);
  await drop("k");
});

for (const why of ["full", "fault"] as const) {
  test(`a player's own refused change (${why}) goes with a game that another tab deletes`, async () => {
    rowsOf().set("k", { a: 1 });
    if (why === "full") db.full(); else db.fail(1, "readwrite", STORES.branches);
    await add(1);
    db.full(false);
    await dbUpdate<Row>(STORES.games, "k", r => ({ ...r, b: 1 })); // the game's write leaves it in the memory
    assert.deepEqual([await dbGet(STORES.branches, "k"), branchesOf("k")], [[1], undefined]);
    rowsOf().delete("k");
    const again = () => dbUpdate<Row>(STORES.games, "k", r => r ?? { a: 1 }); // brought again
    assert.deepEqual(await heardIn(again), ["branches k lost"]);
    assert.deepEqual([await dbGet(STORES.branches, "k"), tabOnly(STORES.branches, "k")], [undefined, null]);
    await add(2);
    assert.deepEqual(branchesOf("k"), [2]);
    await drop("k");
  });
}
