// Checks the choice of a review snapshot's engine search (searchHolding, design 20): the search whose stored results hold the
// game's line at the review's depth. And the review snapshot's read of the store (snapshotSearch): the keys of the mark's
// search, or every key for a mark that names no search. And the shapes that the readers read: a result of an older
// shape that they read is found, and the removal of older shapes takes the others, once. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAP_VISITS, SHAPE, analysisKey, cacheGetAtLeast, cachePut, cachePutFile, isAnalysisKey, isOlderShape, keyMoves, lineKeyMoves, mapGet, mapKey,
         mapPut, parentKeyMoves, removalDue, searchHolding, snapshotPositions, snapshotSearch, warmCache } from "./cache.ts";
import type { BoardSize } from "./game.ts";
import { positionKeys } from "./kept.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { inTab } from "./testing/tabs.ts";

const line = [["a1"], ["a1", "b2"], ["a1", "b2", "c3"]];
const keys = (search: string, model: string, visits: number, positions = line) => positions.map(m => analysisKey(search, model, m, visits));

const db = memoryDb();
const store = (stored: string[]) => stored.forEach(k => db.rows(STORES.analysis).set(k, { visits: 1 }));

test("a mark that names its search finds its results by their keys, and reads no other key", async () => {
  store([...keys("s1", "n1", 1024), ...keys("s0", "n1", 512)]);
  const before = db.scans();
  assert.equal(await snapshotSearch("s1", "n1", line, 512), "s1"); // a deeper result answers a shallower depth
  assert.equal(await snapshotSearch("s0", "n1", line, 512, Promise.resolve("s2")), "s0");
  assert.equal(db.scans(), before);
});

test("an older mark, which names no search, reads every key, and takes the search that holds the line", async () => {
  store([...keys("s1", "n2", 512), ...keys("s0", "n2", 512, line.slice(1))]);
  const before = db.scans();
  assert.equal(await snapshotSearch(undefined, "n2", line, 512), "s1");
  assert.equal(db.scans(), before + 1);
});

test("no review snapshot when a result of the mark's search is missing, too shallow, or of another network", async () => {
  store([...keys("s1", "n3", 512, line.slice(0, 2)), ...keys("s2", "n3", 256), ...keys("s3", "n4", 512)]);
  assert.equal(await snapshotSearch("s1", "n3", line, 512), undefined); // deleted, or removed (design 20, item 8)
  assert.equal(await snapshotSearch("s2", "n3", line, 512), undefined);
  assert.equal(await snapshotSearch("s3", "n3", line, 512), undefined);
  assert.equal(await snapshotSearch("s1", "n3", [], 512), undefined); // no line to hold
});

test("a review that took the book's values: the positions that the book holds are left out, and the others must be held", async () => {
  // The first position is the book's: the review did not search it
  store(keys("s6", "n6", 512, line.slice(1)));
  const outside = Promise.resolve(line.slice(1));
  assert.equal(await snapshotSearch("s6", "n6", line, 512), undefined); // every position, as without the book
  assert.equal(await snapshotSearch("s6", "n6", line, 512, undefined, outside), "s6");
  assert.equal(await snapshotSearch(undefined, "n6", line, 512, undefined, outside), "s6");
  assert.equal(await snapshotSearch("s6", "n6", line, 512, undefined, Promise.resolve(line)), undefined);
  assert.equal(await snapshotSearch("s6", "n6", line, 512, undefined, Promise.resolve([])), undefined); // all the book's
});

test("an earlier engine's mark that names the site's search opens no review snapshot: the site's engine reads those results", async () => {
  store(keys("s2", "n5", 512));
  assert.equal(await snapshotSearch("s2", "n5", line, 512, Promise.resolve("s2")), undefined);
  assert.equal(await snapshotSearch(undefined, "n5", line, 512, Promise.resolve("s2")), undefined);
});

test("the search that holds every position of the line at the depth", () => {
  const stored = [...keys("old", "n1", 512), ...keys("new", "n1", 32)];
  assert.equal(searchHolding(stored, "n1", line, 512), "old");
  assert.equal(searchHolding(stored, "n1", line, 256), "old"); // a deeper result answers a shallower depth
});

test("no search when a position, the depth or the network is missing", () => {
  assert.equal(searchHolding(keys("old", "n1", 512, line.slice(0, 2)), "n1", line, 512), undefined);
  assert.equal(searchHolding(keys("old", "n1", 256), "n1", line, 512), undefined);
  assert.equal(searchHolding(keys("old", "n1", 512), "n2", line, 512), undefined);
  assert.equal(searchHolding(keys("old", "n1", 512), "n1", [], 512), undefined); // no line to hold
});

test("a search that holds at least `holds` positions of the line", () => {
  const two = keys("old", "n1", 512, line.slice(1));
  assert.equal(searchHolding(two, "n1", line, 512, undefined, "old", 1), "old");
  assert.equal(searchHolding(two, "n1", line, 512, undefined, "old", 2), "old");
  assert.equal(searchHolding(two, "n1", line, 512, undefined, "old", 3), undefined);
  assert.equal(searchHolding(keys("old", "n1", 256), "n1", line, 512, undefined, "old", 1), undefined); // too shallow
  assert.equal(searchHolding(two, "n1", [], 512, undefined, "old", 0), undefined); // no line to hold
});

test("the site's own search is left out when the review snapshot is of an earlier engine", () => {
  const stored = [...keys("new", "n1", 512), ...keys("old", "n1", 512)];
  assert.equal(searchHolding(stored, "n1", line, 512, "new"), "old");
  assert.equal(searchHolding(keys("new", "n1", 512), "n1", line, 512, "new"), undefined);
});

test("results of an older shape are not read, and those that the area map's first builds stored as shape 6 are", () => {
  const stored = (shape: number) => keys("old", "n1", 512).map(k => k.replace(/^\d+\|/, `${shape}|`));
  assert.equal(searchHolding(stored(SHAPE - 1), "n1", line, 512), undefined);
  assert.equal(searchHolding(stored(6), "n1", line, 512), "old");
});

test("a result that the area map's first builds stored as shape 6 is read as one of shape 5, the deepest first", async () => {
  const sixth = (moves: string[], visits: number) => analysisKey("s5", "n1", moves, visits, 6);
  db.rows(STORES.analysis).set(sixth(["d4"], 512), { visits: 512, shape: 6 });
  assert.deepEqual(await cacheGetAtLeast("s5", "n1", ["d4"], 256), { visits: 512, shape: 6 });
  db.rows(STORES.analysis).set(sixth(["e5"], 16384), { visits: 16384, shape: 6 });
  db.rows(STORES.analysis).set(analysisKey("s5", "n1", ["e5"], 1024), { visits: 1024, shape: SHAPE });
  assert.deepEqual(await cacheGetAtLeast("s5", "n1", ["e5"], 512), { visits: 16384, shape: 6 }); // the deepest
  db.rows(STORES.analysis).set(analysisKey("s5", "n1", ["h8"], 512), { visits: 512, shape: SHAPE });
  db.rows(STORES.analysis).set(sixth(["h8"], 512), { visits: 512, shape: 6 });
  assert.deepEqual(await cacheGetAtLeast("s5", "n1", ["h8"], 512), { visits: 512, shape: 6 }); // as deep: the one of 6
  db.rows(STORES.analysis).set(analysisKey("s5", "n1", ["f6"], 512, SHAPE - 1), { visits: 512 });
  assert.equal(await cacheGetAtLeast("s5", "n1", ["f6"], 512), undefined);
  db.rows(STORES.analysis).set(analysisKey("s5", "n1", ["g7"], 512, 7), { visits: 512 });
  assert.equal(await cacheGetAtLeast("s5", "n1", ["g7"], 512), undefined); // a later shape's: another meaning
});

test("the removal takes the results of the shapes that no reader reads, and keeps every engine's and network's of the others", () => {
  // Real keys' parts: the search's name, and a network's SHA-256 (shortened here: any hex).
  assert.equal(isOlderShape(`${SHAPE}|fdfe5ad|800f0bbf|512|D10-G10 N11-Q10`), false);
  assert.equal(isOlderShape(`${SHAPE}|85c2adb|6e25445b|32|`), false); // an earlier engine's, which a review snapshot reads (design 20)
  assert.equal(isOlderShape(`${SHAPE}|fdfe5ad|800f0bbf|512|@A1_B2 D10-G10`), false); // from a set-up start
  assert.equal(isOlderShape(`7|fdfe5ad|800f0bbf|512|D10-G10`), false); // a tab of a later release wrote it
  assert.equal(isOlderShape(`6|fdfe5ad|800f0bbf|512|D10-G10`), false); // the area map's first builds: read as 5
  assert.equal(isOlderShape(`${SHAPE - 1}|fdfe5ad|800f0bbf|512|D10-G10`), true);
  assert.equal(isOlderShape("2|85c2adb|800f0bbf|32|"), true);
  // Before shape 2, a key had no shape: the build, the network, the visits and the moves.
  assert.equal(isOlderShape("85c2adb|800f0bbf|512|D10-G10"), true);
  assert.equal(isOlderShape("1234567|800f0bbf|512|"), true); // a build of digits alone
});

test("the removal runs once after a change of the shape: when the browser's mark is older or absent", () => {
  assert.equal(removalDue(null), true); // a first visit, or a browser from before the removal
  assert.equal(removalDue(String(SHAPE - 1)), true);
  assert.equal(removalDue("x"), true);
  assert.equal(removalDue(String(SHAPE)), false); // done for this shape: the start reads the mark alone
  assert.equal(removalDue(String(SHAPE + 1)), false); // done by a tab of a later release: this older tab removes nothing
});

test("a map added to a stored review is kept beside the results, under its own mark, and read back", async () => {
  const map = { ownership: [12, -40], visits: MAP_VISITS, source: "short search" as const };
  await mapPut("s7", "ab12", ["a1", "b2"], map);
  const key = mapKey("s7", "ab12", ["a1", "b2"]);
  assert.ok(isAnalysisKey(key) && !isOlderShape(key)); // a review file takes it, and the removal of older shapes leaves it
  // The site before the maps (shape 5, without them) never takes it as a result: its isAnalysisKey refuses the key, in
  // its review file's filter and in its removal of earlier results
  assert.equal(/^\d+\|[^|]*\|[0-9a-f]+\|\d+\|/.test(key), false);
  assert.deepEqual(db.rows(STORES.analysis).get(key), map);
  assert.deepEqual(await mapGet("s7", "ab12", ["a1", "b2"]), map);
  assert.equal(await mapGet("s7", "ab12", ["a1"]), undefined);
  assert.equal(await cacheGetAtLeast("s7", "ab12", ["a1", "b2"], 1), undefined); // never read as the position's result
});

test("a result that a read did not find is not read again in the visit, until the visit puts it", async () => {
  const moves = ["a1", "b2", "c3", "d4"], key = analysisKey("s9", "n1", moves, 512);
  assert.equal(await cacheGetAtLeast("s9", "n1", moves, 512), undefined);
  db.rows(STORES.analysis).set(key, { visits: 512 }); // another tab stores it: this visit does not read it again
  assert.equal(await cacheGetAtLeast("s9", "n1", moves, 512), undefined);
  assert.equal(await cacheGetAtLeast("s9", "n1", moves.slice(0, 3), 256), undefined);
  db.rows(STORES.analysis).set(analysisKey("s9", "n1", moves.slice(0, 3), 1024), { visits: 1024 });
  await cachePut(key, { visits: 512, put: true });
  assert.deepEqual(await cacheGetAtLeast("s9", "n1", moves, 512), { visits: 512, put: true });
  assert.equal(await cacheGetAtLeast("s9", "n1", moves.slice(0, 3), 256), undefined); // a put of one key reads no other
  // A position's keys at another network, another search or another start are other keys
  db.rows(STORES.analysis).set(analysisKey("s9", "n2", moves, 512), { visits: 512, network: 2 });
  assert.deepEqual(await cacheGetAtLeast("s9", "n2", moves, 512), { visits: 512, network: 2 });
});

test("a long game's keys are read in parts, and the parts find what one read finds", async () => {
  const long = Array.from({ length: 40 }, (_, i) => Array.from({ length: i + 1 }, (_, j) => `m${j}`));
  for (const search of ["w1", "w2"]) {
    store([...keys(search, "n1", 512, long.filter((_, i) => i % 3 === 0)), ...keys(search, "n1", 2048, long.slice(30))]);
    store([...keys(search, "n1", 256, long.slice(5, 9))]); // shallower than the review's depth: not read
  }
  const strip = (found: string[]) => found.map(k => k.replace(/\|w\d\|/, "|")).sort();
  const whole = await warmCache("w1", "n1", long, 512), parts = await warmCache("w2", "n1", long, 512, 1);
  assert.equal(whole.length, 14 + 10);
  assert.deepEqual(strip(parts), strip(whole));
  assert.deepEqual(await cacheGetAtLeast("w2", "n1", long[39], 512), { visits: 1 });
});

test("two lines with a common start: each position of both finds its own result", async () => {
  const one = ["a1", "b2", "c3", "d4"], two = ["a1", "b2", "e5", "d4"];
  store([one, two].map(m => analysisKey("t1", "n1", m, 512)));
  db.rows(STORES.analysis).set(analysisKey("t1", "n1", one.slice(0, 2), 512), { visits: 512, common: true });
  await warmCache("t1", "n1", [...lineKeyMoves(one), ...lineKeyMoves(two)], 512);
  assert.deepEqual(await cacheGetAtLeast("t1", "n1", ["a1", "b2"], 512), { visits: 512, common: true });
  assert.deepEqual(await cacheGetAtLeast("t1", "n1", one, 512), { visits: 1 });
  assert.deepEqual(await cacheGetAtLeast("t1", "n1", two, 512), { visits: 1 });
  assert.equal(await cacheGetAtLeast("t1", "n1", one.slice(0, 3), 512), undefined);
  assert.equal(await cacheGetAtLeast("t1", "n1", two.slice(0, 3), 512), undefined);
});

test("a line read from its middle, then from its start, finds what the store has", async () => {
  const moves = Array.from({ length: 9 }, (_, i) => `p${i}`), positions = lineKeyMoves(moves);
  store([2, 5, 9].map(i => analysisKey("t2", "n1", positions[i], 512)));
  assert.deepEqual(await cacheGetAtLeast("t2", "n1", positions[5], 512), { visits: 1 });
  assert.equal(await cacheGetAtLeast("t2", "n1", positions[6], 512), undefined);
  const found = [];
  for (const p of positions) found.push(!!(await cacheGetAtLeast("t2", "n1", p, 512)));
  assert.deepEqual(found, positions.map((_, i) => [2, 5, 9].includes(i)));
});

test("a position reached by two orders of moves keeps a result for each order, as the stored keys do", async () => {
  const one = ["a1", "b2", "c3"], other = ["c3", "b2", "a1"];
  await cachePut(analysisKey("t3", "n1", one, 512), { visits: 512, order: 1 });
  assert.equal(await cacheGetAtLeast("t3", "n1", other, 512), undefined);
  await cachePut(analysisKey("t3", "n1", other, 512), { visits: 512, order: 2 });
  assert.deepEqual(await cacheGetAtLeast("t3", "n1", one, 512), { visits: 512, order: 1 });
  assert.deepEqual(await cacheGetAtLeast("t3", "n1", other, 512), { visits: 512, order: 2 });
});

test("the same key asked twice, at once and later, gives the same result", async () => {
  const moves = ["a1", "b2"];
  store([analysisKey("t4", "n1", moves, 1024)]);
  const [a, b] = await Promise.all([1, 2].map(() => cacheGetAtLeast("t4", "n1", moves, 512)));
  assert.deepEqual([a, b, await cacheGetAtLeast("t4", "n1", [...moves], 512)], [{ visits: 1 }, { visits: 1 }, { visits: 1 }]);
  const [c, d] = await Promise.all([1, 2].map(() => cacheGetAtLeast("t4", "n1", ["b2"], 512)));
  assert.deepEqual([c, d, await cacheGetAtLeast("t4", "n1", ["b2"], 512)], [undefined, undefined, undefined]);
});

test("a result put after a read did not find it is found at each depth that it answers, and is stored under its key", async () => {
  const moves = ["a1", "b2", "c3"], key = analysisKey("t5", "n1", moves, 1024);
  await warmCache("t5", "n1", lineKeyMoves(moves), 32);
  await cachePut(key, { visits: 1024 });
  for (const least of [32, 512, 1024]) assert.deepEqual(await cacheGetAtLeast("t5", "n1", moves, least), { visits: 1024 });
  assert.equal(await cacheGetAtLeast("t5", "n1", moves, 2048), undefined);
  assert.deepEqual(db.rows(STORES.analysis).get(key), { visits: 1024 });
  assert.equal(key, `${SHAPE}|t5|n1|1024|a1 b2 c3`); // the stored form, which a player's results of today have
  assert.deepEqual(await warmCache("t5", "n1", lineKeyMoves(moves), 32), [key]); // the keys found, as they are stored
});

// A long line's cost is its keys' texts: each holds its position's moves, so the texts of a line grow with the square of
// its length, and a review reads all its positions at the same time. The test counts the texts made from the moves.
test("reading a line makes each position's text once, and reading it again makes none", async () => {
  let texts = 0;
  const positions = lineKeyMoves(Array.from({ length: 200 }, (_, i) => `m${i}`));
  for (const p of positions) p.join = by => (texts++, Array.prototype.join.call(p, by));
  const made = async (work: () => Promise<unknown>) => { texts = 0; await work(); return texts; };
  store(positions.slice(0, 50).map(p => analysisKey("t6", "n1", [...p], 512)));
  assert.equal(await made(() => warmCache("t6", "n1", positions, 32)), positions.length);
  assert.equal(await made(() => Promise.all(positions.map(p => cacheGetAtLeast("t6", "n1", p, 32)))), 0);
  assert.equal(await made(() => warmCache("t6", "n1", positions.slice(50), 32)), 0);
});

test("a read that the store answers after a put gives the put's result", async () => {
  const moves = ["a1", "b2"], key = analysisKey("t7", "n1", moves, 512);
  const waiting = cacheGetAtLeast("t7", "n1", moves, 512);
  const written = cachePut(key, { put: 1 });
  assert.deepEqual(await waiting, { put: 1 });
  await written;
});

test("a result put while the store is read stays, though the store answers with an older one", async () => {
  const moves = ["a1", "b2"], key = analysisKey("t8", "n1", moves, 512);
  db.rows(STORES.analysis).set(key, { put: 0 });
  const waiting = cacheGetAtLeast("t8", "n1", moves, 512); // the store's answer to it is the older result
  const written = cachePut(key, { put: 1 });
  assert.deepEqual(await waiting, { put: 1 });
  await written;
  assert.deepEqual(await cacheGetAtLeast("t8", "n1", moves, 512), { put: 1 });
});

test("a line that is read while a file loads hides none of the file's results", async () => {
  const positions = lineKeyMoves(["a1", "b2", "c3", "d4"]), at = (i: number) => analysisKey("t9", "n1", positions[i], 1024);
  store([analysisKey("t9", "n1", positions[1], 512)]);
  const reading = warmCache("t9", "n1", positions, 512, 1); // a read of the store for each position
  await cacheGetAtLeast("t9", "n1", positions[0], 512); // the first positions are read, and the rest is not
  await cachePutFile([[at(1), { visits: 1024 }], [at(4), { visits: 1024 }]]);
  await reading;
  assert.deepEqual(await cacheGetAtLeast("t9", "n1", positions[1], 512), { visits: 1024 }); // over the shallow one
  assert.deepEqual(await cacheGetAtLeast("t9", "n1", positions[4], 512), { visits: 1024 });
});

test("a full store loses no result of the tab at a file's load, nor one whose search ends during it", async () => {
  const at = (move: string) => analysisKey("t10", "n1", [move], 512), read = (move: string) => cacheGetAtLeast("t10", "n1", [move], 512);
  await cachePut(at("a1"), { order: 1 }); // which the store keeps
  db.full();
  try {
    await cachePut(at("b2"), { order: 2 }); // which the tab's memory alone holds (db.ts)
    const loading = cachePutFile([[at("c3"), { file: true }], [at("d4"), { file: true }]]);
    await Promise.resolve();
    const written = cachePut(at("e5"), { order: 3 });
    assert.equal(await loading, 2); // all in the tab's memory: the file's write keeps all or none
    await read("e5"); // before the tab's memory holds it
    await written;
    assert.deepEqual(await Promise.all(["a1", "b2", "c3", "d4", "e5"].map(read)),
      [{ order: 1 }, { order: 2 }, { file: true }, { file: true }, { order: 3 }]);
  } finally { db.full(false); }
});

test("a browser that keeps nothing loses no result of the tab at a file's load", async () => {
  const cache = await inTab("blocked", () => import("./cache.ts")); // its own copy of the store's code (db.ts), not open yet
  const at = (move: string) => analysisKey("t11", "n1", [move], 512);
  const { indexedDB } = globalThis;
  globalThis.indexedDB = { open() { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;
  try {
    await cache.cachePut(at("a1"), { order: 1 }); // opens the store: the browser refuses
  } finally { globalThis.indexedDB = indexedDB; }
  assert.equal(await cache.cacheGetAtLeast("t11", "n1", ["b2"], 512), undefined);
  assert.equal(await cache.cachePutFile([[at("b2"), { file: true }]]), 1);
  assert.deepEqual(await cache.cacheGetAtLeast("t11", "n1", ["a1"], 512), { order: 1 });
  assert.deepEqual(await cache.cacheGetAtLeast("t11", "n1", ["b2"], 512), { file: true });
  assert.equal(db.rows(STORES.analysis).has(at("b2")), false); // the tab's memory alone held it
});

test("a review snapshot never takes the added maps as a search", () => {
  const maps = line.map(m => mapKey("s1", "n1", m)).map(k => k.replace(`|${MAP_VISITS}|`, "|512|"));
  assert.equal(searchHolding(maps, "n1", line, 512), undefined);
});

// A game of several board sizes (Mistak's design 34, "What the sites share", item 1): Tak's empty boards, in TPS, as
// the game gives them (game.ts, BoardSize). A game from the empty board keeps it as its start.
const sizes: BoardSize[] = [{ name: "5x5", start: "x5/x5/x5/x5/x5 1 1" }, { name: "6x6", start: "x6/x6/x6/x6/x6/x6 1 1" }];
const [five, six] = sizes.map(s => s.start);

test("a game of several board sizes: a1 on 5x5 and a1 on 6x6 key apart, each by its size's empty board", () => {
  assert.equal(analysisKey("s1", "n1", keyMoves(five, ["a1"]), 512), "5|s1|n1|512|@x5/x5/x5/x5/x5_1_1 a1");
  assert.equal(analysisKey("s1", "n1", keyMoves(six, ["a1"]), 512), "5|s1|n1|512|@x6/x6/x6/x6/x6/x6_1_1 a1");
  // A1's parent is the size's empty board, which no move leads to.
  assert.equal(parentKeyMoves("@x6/x6/x6/x6/x6/x6_1_1 a1"), "@x6/x6/x6/x6/x6/x6_1_1");
  assert.equal(parentKeyMoves("@x6/x6/x6/x6/x6/x6_1_1"), null);
});

test("a reviewed game of a size: its line's keys, its snapshot's and its variations' name the size", () => {
  assert.deepEqual(lineKeyMoves(["a1", "f6"], 0, five),
    [["@x5/x5/x5/x5/x5_1_1"], ["@x5/x5/x5/x5/x5_1_1", "a1"], ["@x5/x5/x5/x5/x5_1_1", "a1", "f6"]]);
  assert.deepEqual(snapshotPositions(["a1", "f6", "e5"], 2, six),
    [["@x6/x6/x6/x6/x6/x6_1_1", "komi=2", "a1"], ["@x6/x6/x6/x6/x6/x6_1_1", "komi=2", "a1", "f6"]]);
  assert.deepEqual(positionKeys(["a1"], { version: 2, nodes: [["b2", 0]] }, 0, five),
    new Set(["@x5/x5/x5/x5/x5_1_1", "@x5/x5/x5/x5/x5_1_1 a1", "@x5/x5/x5/x5/x5_1_1 b2"]));
  // A game of one board keeps its keys from the standard start, as before.
  assert.deepEqual(lineKeyMoves(["a1"]), [[], ["a1"]]);
  assert.deepEqual(snapshotPositions(["a1", "b2", "c3"], 2), [["komi=2", "a1"], ["komi=2", "a1", "b2"]]);
});
