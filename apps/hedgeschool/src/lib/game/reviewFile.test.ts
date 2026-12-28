// The review file (reviewFile.ts): which results belong to a game, the file read back, variations merged, the mark
// that a load keeps (a mark of the site's engine over an earlier engine's, in either order), and a file's game kept
// as a pasted record is (import.ts): checked, given its cut marks, and refused with the paste's message. A load gives
// the check of its game the manifest that it has. The engine's check is the test's own. Run: npm test.
import { mock, test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { SHAPE, keyMoves, lineKeyMoves, mapKey, readAnalysisKey } from "@abstractclass/analysis/cache.ts";
import { buildReviewFile, gameAnalyses, hedgeSchoolFiles, mergeBranches, positionKeys, readReviewFile, reviewFileName, type ReviewFile } from "./reviewFile.ts";
import { gameStart, loadGame, saveGame, reviewCovers, reviewMark, type KeptBranches, type ReviewMark } from "./store.ts";
import type { Checked } from "./check.ts";
import type { MoveCheck } from "./import.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import { parseRecord } from "./record.ts";
import { STORES, dbDelete, dbPutMany } from "@abstractclass/storage/db.ts";
import { gameTabOnly, heldGame } from "@abstractclass/analysis/games.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

const store = memoryDb(); // the import's store

/** A check of the engine's rules that answers `checked` for every record. */
const answers = (checked: Checked): MoveCheck => async () => checked;
/** A check that accepts every record: no move cuts. */
const accepts = answers({ problem: null, cuts: null });
const { importReview } = hedgeSchoolFiles(accepts);
/** The import of `file`, whose game the engine's rules check with `check`. */
const importWith = (check: MoveCheck, file: ReviewFile) => hedgeSchoolFiles(check).importReview(file, null, []);

const RECORD = '[Blue "Ann"]\n[Red "Ben O\'Hara"]\n\n1. D10-G10 2. N11-Q10 L10-N11 *';
const MOVES = ["D10-G10", "N11-Q10", "L10-N11"];
const BRANCHES: KeptBranches = { version: 2, nodes: [["D10-G10 N11-Q11", 0], ["D10-G10 N11-Q11 L10-N11", 1, 1]] };
const key = (moves: string, shape = SHAPE, model = "ab12") => `${shape}|85c2adb|${model}|512|${moves}`;
/** The review file of `record`, as a load reads it. */
const fileOf = (record: string, branches: KeptBranches | null = null, entries: [string, unknown][] = []) =>
  readReviewFile(JSON.stringify(buildReviewFile(record, branches, entries, "abc1234")));
/** The review file of `record` with a variation and a result (at its start), for a load that must keep neither. */
function withBoth(record: string) {
  const start = keyMoves(gameStart(parseRecord(record)) ?? null, []).join(" ");
  const file = fileOf(record, { version: 2, nodes: [["D10-G10 N11-Q11", 0]] }, [[key(start), { blueWin: 0.5 }]]);
  assert.ok(file.branches && file.analyses.length);
  return file;
}
/** The rows of each store: a refused file leaves them as they were. */
const sizes = () => Object.values(STORES).map(name => store.rows(name).size);

test("a game at a komi: its results, and none at komi 0 (its positions: @abstractclass/analysis/kept.test.ts)", () => {
  // Design 24: its results' keys name the komi before the moves
  const k = positionKeys(MOVES, BRANCHES, -300);
  assert.deepEqual(gameAnalyses([[key(""), { a: 1 }], [key("komi=-300 D10-G10"), { a: 2 }], [key("komi=-300 D10-G10 O11-R10"), { a: 3 }]], k)
    .map(e => e[1]), [{ a: 2 }, { a: 3 }]);
});

test("a game's results: its positions' and the ones a move from them (the Greats' confirmations), in the shapes read", () => {
  const entries: [string, unknown][] = [
    [key(""), { a: 1 }], [key("D10-G10 N11-Q10"), { a: 2 }], [key("D10-G10 N11-Q11"), { a: 3 }],
    [key("D10-G10 O11-R10"), { a: 7 }], // a move from the game: a Great's confirmation
    [key("A10-D10 N11-Q10"), { a: 4 }], // two moves from it: another game
    [key("D10-G10", SHAPE - 1), { a: 5 }], // a shape that no reader reads
    [key("D10-G10 N11-Q10 L10-N11", 6), { a: 8 }], // the area map's first builds' shape 6, which the readers read
  ];
  assert.deepEqual(gameAnalyses(entries, positionKeys(MOVES, BRANCHES)).map(e => e[1]), [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 7 }, { a: 8 }]);
  // Only the networks the site ships, when they are named
  const other: [string, unknown] = [key("D10-G10", SHAPE, "cd34"), { a: 6 }];
  assert.deepEqual(gameAnalyses([...entries, other], positionKeys(MOVES, BRANCHES), new Set(["cd34"])).map(e => e[1]), [{ a: 6 }]);
  // The maps added to the positions (design 30): the position's own, and a candidate's, one move from it
  const maps: [string, unknown][] = [[mapKey("85c2adb", "ab12", ["D10-G10"]), { m: 1 }], [mapKey("85c2adb", "ab12", ["D10-G10", "O11-R10"]), { m: 2 }]];
  assert.deepEqual(gameAnalyses(maps, positionKeys(MOVES, BRANCHES)).map(e => e[1]), [{ m: 1 }, { m: 2 }]);
});

test("a review file reads back, and a wrong file says why", () => {
  const done: ReviewMark = { module: "m1", model: "ab12", network: "b10c128-s66625408-d13350730", visits: 512, at: "2026-10-12T00:00:00Z" };
  const file = buildReviewFile(RECORD, BRANCHES, [[key("D10-G10"), { blueWin: 0.5 }]], "abc1234", null, done, new Date("2026-10-12T00:00:00Z"));
  const back = readReviewFile(JSON.stringify(file));
  assert.equal(back.record, RECORD);
  // The review it holds, with the network's name from engine.lock.json
  assert.deepEqual(back.review, { ...done, networkName: "HedgeFund 0.1 Lite" });
  assert.equal(readReviewFile(JSON.stringify({ ...file, review: { visits: "x" } })).review, null);
  assert.deepEqual(back.branches, BRANCHES);
  assert.deepEqual(back.analyses, [[key("D10-G10"), { blueWin: 0.5 }]]);
  // An added map reads back with the results (design 30)
  const map: [string, unknown] = [mapKey("85c2adb", "ab12", ["D10-G10"]), { ownership: [1], visits: 32, source: "short search" }];
  assert.deepEqual(readReviewFile(JSON.stringify({ ...file, analyses: [...file.analyses, map] })).analyses.at(-1), map);
  assert.throws(() => readReviewFile("not json"), /not JSON/);
  assert.throws(() => readReviewFile('{"format":"other"}'), /not a Hedge School review file/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, version: 99 })), /version 99: a newer Hedge School/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, version: 0 })), /no longer reads/);
  // A field this site does not know is ignored: a new field keeps the version.
  assert.equal(readReviewFile(JSON.stringify({ ...file, later: { x: 1 } })).record, RECORD);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, record: "1. Z99-Z98" })));
  // Entries that are not results are dropped, not fatal.
  assert.equal(readReviewFile(JSON.stringify({ ...file, analyses: [["junk", {}], 5] })).analyses.length, 0);
  // A file of an earlier site keeps the results of the shapes that the readers read: the others no reader reads (design
  // 13). A file of the area map's first builds keeps its results of shape 6 (design 30).
  const older = { ...file, analyses: [[key("D10-G10", SHAPE - 1), { blueWin: 0.4 }], [key(""), { blueWin: 0.5 }]] };
  assert.deepEqual(readReviewFile(JSON.stringify(older)).analyses, [[key(""), { blueWin: 0.5 }]]);
  const early = { ...file, analyses: [[key("D10-G10", 6), { blueWin: 0.4 }]] };
  assert.deepEqual(readReviewFile(JSON.stringify(early)).analyses, [[key("D10-G10", 6), { blueWin: 0.4 }]]);
});

test("a review file of a game at a komi keeps its komi and its results at it, and opens as that game (design 24)", async () => {
  const atKomi = `[Komi "-300"]\n${RECORD}`;
  const entries: [string, unknown][] = [[key(""), { a: 0 }], [key("D10-G10"), { a: 1 }], [key("komi=-300"), { a: 2 }],
                                        [key("komi=-300 D10-G10"), { a: 3 }], [key("komi=-300 D10-G10 O11-R10"), { a: 4 }]];
  const file = buildReviewFile(atKomi, null, entries, "abc1234");
  assert.deepEqual(file.analyses.map(e => e[1]), [{ a: 2 }, { a: 3 }, { a: 4 }]);
  // The same moves at komi 0 take their own results, and not the komi's start, which is no move from theirs.
  assert.deepEqual(buildReviewFile(RECORD, null, entries, "abc1234").analyses.map(e => e[1]), [{ a: 0 }, { a: 1 }]);
  const { id } = await importReview(readReviewFile(JSON.stringify(file)), null, []);
  const { id: evenId } = await importReview(fileOf(RECORD), null, []);
  assert.notEqual(id, evenId);
  assert.equal((await loadGame(id))?.record.komi, -300);
});

/** Whether the site before the area map (origin/main) takes a file's entry as a result: its readSchoolFile keeps an
 *  entry whose key has a result's form (its cache.ts, isAnalysisKey) and its shape, 5, and whose value is an object,
 *  and its gameAnalyses (belongs) takes a result of shape 5. */
const readBefore = ([key, value]: [string, unknown]) =>
  /^\d+\|[^|]*\|[0-9a-f]+\|\d+\|/.test(key) && Number(key.split("|")[0]) === 5 && !!value && typeof value === "object";

test("a review file of this site opens completely on the site before the area map, which leaves out the maps", () => {
  const map: [string, unknown] = [mapKey("85c2adb", "ab12", ["D10-G10"]), { ownership: [1], visits: 32, source: "short search" }];
  const entries: [string, unknown][] = [
    [key(""), { blueWin: 0.5 }], [key("", 6), { blueWin: 0.5, ownership: [9] }], // as deep: the one with the ownership
    [key("D10-G10"), { blueWin: 0.4, ownership: [2] }], [key("D10-G10 N11-Q10", 6), { blueWin: 0.3, ownership: [3] }], map,
  ];
  const file = buildReviewFile(RECORD, null, entries, "abc1234", null, null, new Date("2026-10-21T00:00:00Z"));
  const results = file.analyses.filter(([k]) => !readAnalysisKey(k).map);
  assert.deepEqual(results, [[key(""), { blueWin: 0.5, ownership: [9] }], [key("D10-G10"), { blueWin: 0.4, ownership: [2] }],
                             [key("D10-G10 N11-Q10"), { blueWin: 0.3, ownership: [3] }]]);
  assert.ok(results.every(readBefore)); // every position's result
  assert.deepEqual(file.analyses.filter(e => !readBefore(e)), [map]); // the map alone is left out
  // This site reads the file back whole
  assert.deepEqual(readReviewFile(JSON.stringify(file)).analyses, file.analyses);
});

test("variations merge: the kept ones keep their order, the file's new ones follow", () => {
  const kept: KeptBranches = { version: 2, nodes: [["D10-G10 N11-Q11", 3]] };
  const added: KeptBranches = { version: 2, nodes: [["D10-G10 N11-Q11", 0], ["D10-G10 N11-Q12", 1], ["D10-G10 N11-Q13", 0, 1]] };
  assert.deepEqual(mergeBranches(kept, added), { version: 2, nodes: [["D10-G10 N11-Q11", 3], ["D10-G10 N11-Q13", 4, 1], ["D10-G10 N11-Q12", 5]] });
  assert.deepEqual(mergeBranches(null, null), null);
  assert.deepEqual(mergeBranches(null, { version: 1, lines: [["D10-G10", "N11-Q11"]] }), { version: 2, nodes: [["D10-G10 N11-Q11", 0]] });
});

test("the file's name: the players, made safe, and the game's id", () => {
  assert.equal(reviewFileName(RECORD, "6657b93234c7"), "hedge-school-Ann-vs-Ben-O-Hara-6657b93234c7.json");
});

test("a finished review covers the same search and network at its depth or less", () => {
  const manifest = { artifacts: [
    { id: "engine-1", kind: "module" as const, interface: null, url: "", sha256: "m1", bytes: 0, download: 0, released: true,
      search: "s1", sameSearchAs: ["m0"] },
    { id: "net-a", kind: "model" as const, interface: null, url: "", sha256: "ab12", bytes: 0, download: 0, released: true },
  ] };
  const want = reviewMark(manifest, "net-a", 512);
  // The mark names the module's search, whose keys a review snapshot reads (design 20).
  assert.deepEqual(want, { module: "m1", model: "ab12", network: "net-a", visits: 512, search: "s1", modules: ["m1", "m0"] });
  assert.equal(reviewMark(manifest, "net-b", 512), null);
  const mark: ReviewMark = { ...want!, visits: 1024, at: "" };
  assert.equal(reviewCovers(mark, want), true); // deeper covers shallower
  assert.equal(reviewCovers({ ...mark, visits: 256 }, want), false);
  assert.equal(reviewCovers({ ...mark, module: "m0" }, want), true); // an earlier module of the same search
  assert.equal(reviewCovers({ ...mark, module: "m2" }, want), false); // another search
  assert.equal(reviewCovers({ ...mark, model: "cd34" }, want), false); // another network
  assert.equal(reviewCovers(undefined, want), false);
});

test("a review file's mark names its search, and the load keeps it: a file written before names none", async () => {
  const done: ReviewMark = { module: "m0", model: "ab12", network: "lite", visits: 512, at: "2026-10-12T00:00:00Z" };
  const load = async (record: string, review: ReviewMark) => {
    const text = JSON.stringify(buildReviewFile(record, null, [], "abc1234", null, review));
    return (await loadGame((await importReview(readReviewFile(text), null, ["m1"])).id))?.game.reviewed;
  };
  assert.equal((await load(RECORD, { ...done, search: "s0" }))?.search, "s0"); // an earlier engine's: a review snapshot
  const before = await load("1. D10-G10 2. N11-Q10 *", done);
  assert.equal(before?.model, "ab12");
  assert.equal(before?.search, undefined);
  const wrong = await load("1. D10-G10 2. N11-Q11 *", { ...done, search: 5 } as unknown as ReviewMark);
  assert.equal(wrong?.model, "ab12");
  assert.equal(wrong?.search, undefined); // not a search's name
});

test("a mark of the site's engine stays over an earlier engine's, whichever file of the game loads first", async () => {
  // Designs 13 and 20, item 6: the game then opens with the site's review, not a review snapshot
  const done: ReviewMark = { module: "m1", model: "ab12", network: "lite", visits: 512, search: "s1", at: "2026-11-08T00:00:00Z" };
  const earlier: ReviewMark = { ...done, module: "m0", search: "s0" };
  const load = async (review: ReviewMark) => {
    const text = JSON.stringify(buildReviewFile(RECORD, null, [], "abc1234", null, review));
    return (await loadGame((await importReview(readReviewFile(text), null, ["m1"])).id))?.game.reviewed;
  };
  store.rows(STORES.games).clear();
  await load(done);
  const kept = await load(earlier);
  assert.equal(kept?.module, "m1");
  assert.equal(kept?.search, "s1");
  store.rows(STORES.games).clear();
  assert.equal((await load(earlier))?.module, "m0");
  assert.equal((await load(done))?.module, "m1"); // the site's review replaces the earlier one
});

test("a file's game is checked by the engine's rules, as a pasted record is: a refused game keeps nothing", async () => {
  // The check's own words, as the paste shows them (check.ts)
  const problem = "Edge 2 (N11-Q12), in turn 2, is not legal in its position. Check the record from there.";
  const before = sizes();
  await assert.rejects(importWith(answers({ problem, cuts: null }), withBoth("1. D10-G10 2. N11-Q12 *")), { message: problem });
  assert.deepEqual(sizes(), before); // no game, no variations, no results
});

test("a file's game is kept with a cut mark on every move that cuts: a move marked already stays as it is", async () => {
  const record = '[Blue "Cut"]\n\n1. D10-G10 2. N11-Q11x L10-N11 *';
  const { id } = await importWith(answers({ problem: null, cuts: [false, true, true] }), fileOf(record));
  assert.equal((await loadGame(id))?.game.record, '[Blue "Cut"]\n\n1. D10-G10 2. N11-Q11x L10-N11x *');
});

test("a review file's load gives its manifest to the check of its game, which then does not fetch it again", async () => {
  const manifest = { artifacts: [] } as unknown as Manifest;
  const given: (Manifest | undefined)[] = [];
  const check: MoveCheck = async (_, m) => { given.push(m); return { problem: null, cuts: null }; };
  const text = JSON.stringify(buildReviewFile(RECORD, null, [], "abc1234"));
  await hedgeSchoolFiles(check).load(text, manifest);
  await hedgeSchoolFiles(check).load(text, null); // no manifest: the check fetches it itself
  assert.equal(given.length, 2);
  assert.equal(given[0], manifest);
  assert.equal(given[1], undefined);
});

test("a file's game of other rules or from a set-up start is refused in the review's words, before the engine's check", async () => {
  let checked = false;
  const check: MoveCheck = async () => { checked = true; return { problem: null, cuts: null }; };
  const before = sizes();
  await assert.rejects(importWith(check, withBoth(`[Rules "Classic"]\n${RECORD}`)),
                       { message: "This game uses other rules (Classic). Hedge School reviews games of the online rules only." });
  await assert.rejects(importWith(check, withBoth('[Position "A10-D10 Q10-T10 b2 0/0 3"]\n\n3. D10-G10 G10-K9 4. N9-Q10 *')),
                       { message: "This game starts from another position. Hedge School reviews only games from the standard "
                                  + "start. Open this game on the Analysis board." });
  assert.equal(checked, false);
  assert.deepEqual(sizes(), before); // no game, no variations, no results
});

test("a fault of the store says so, in the paste's words, and the tab holds the file's game with its review", async () => {
  const file = withBoth('[Blue "Blocked"]\n\n1. D10-G10 *'), before = sizes();
  const keys = Object.values(STORES).map(name => new Set(store.rows(name).keys()));
  store.hold();
  const load = importWith(accepts, file);
  const puts = store.puts(STORES.games).length;
  while (store.puts(STORES.games).length === puts) await new Promise(resolve => setTimeout(resolve));
  store.release(false); // the game's write fails: a fault, not a refusal
  const e = await load.then(() => assert.fail("kept"), (x: unknown) => x);
  assert.equal((e as Error).message, "This browser does not let the site keep games (a private window, or blocked site data).");
  const id = heldGame(e)!;
  assert.deepEqual(gameTabOnly(id), { why: "blocked", fault: true });
  assert.equal(store.rows(STORES.games).size, before[Object.values(STORES).indexOf(STORES.games)]); // the store has no game
  assert.deepEqual((await loadGame(id))!.record.moves, ["D10-G10"]); // the tab's memory has it, for its review
  // The next tests' store: without this game's rows
  for (const [i, name] of Object.values(STORES).entries())
    for (const key of [...store.rows(name).keys()]) if (!keys[i].has(key)) await dbDelete(name, String(key));
  await dbDelete(STORES.games, id);
  assert.equal(gameTabOnly(id), null);
  assert.deepEqual(sizes(), before);
});

test("a game from a set-up start exports its results, keyed by its start, and its file reads back with them", async () => {
  // The review refuses a set-up start (design 21), but the store keeps such a game: its file must hold its results
  const text = '[Position "A10-D10 Q10-T10 b2 0/0 3"]\n\n3. D10-G10 G10-K9 4. N9-Q10 *';
  const { id } = await saveGame(text, parseRecord(text));
  const start = (await loadGame(id))!.start;
  assert.equal(start, "A10-D10 Q10-T10 b2 0/0 3");
  const moves = parseRecord(text).moves;
  const ours = lineKeyMoves(moves, 0, start).map(m => key(m.join(" "), SHAPE, "5e7")); // the start and after each move
  const standard = key(moves[0], SHAPE, "5e7"); // the same move from the standard start: another game's
  await dbPutMany(STORES.analysis, [...ours, standard].map(k => [k, { blueWin: 0.5 }]));
  const file = await hedgeSchoolFiles(accepts).exportReview(id, "abc1234", null);
  assert.deepEqual(file.analyses.map(([k]) => k).sort(), [...ours].sort());
  assert.deepEqual(readReviewFile(JSON.stringify(file)).analyses, file.analyses);
  assert.deepEqual(buildReviewFile(text, null, [...file.analyses, [standard, {}]], "abc1234").analyses, file.analyses);
  for (const k of [...ours, standard]) await dbDelete(STORES.analysis, k); // the next tests' games are not this one's
});

test("a review file exported before loads and exports the same, byte for byte but its time and the site's version", async () => {
  // The test game's file (tests/fixtures/hedgefund-review.json), loaded and exported at a fixed time. The hash is that
  // of the same export by the code that read the start from the parsed record: the file's format stays as it was
  const fixture = readFileSync(new URL("../../../tests/fixtures/hedgefund-review.json", import.meta.url), "utf8");
  const before = readReviewFile(fixture);
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-09T00:00:00.000Z") });
  try {
    const files = hedgeSchoolFiles(accepts);
    const { id } = await files.importReview(before, null, [before.review!.module]);
    const after = await files.exportReview(id, "test-fixture", null);
    assert.equal(after.record, before.record);
    assert.deepEqual(after.branches, before.branches);
    assert.deepEqual(new Map(after.analyses), new Map(before.analyses));
    const { at, ...review } = before.review!;
    assert.deepEqual({ ...after.review, at: undefined, modules: undefined }, { ...review, at: undefined, modules: undefined });
    assert.equal(createHash("sha256").update(JSON.stringify(after)).digest("hex"), "706bb46a40d0ad11beeccb37aa19ae438dc75c87688bdb1c1502020aa2916ac9");
  } finally { mock.timers.reset(); }
});
