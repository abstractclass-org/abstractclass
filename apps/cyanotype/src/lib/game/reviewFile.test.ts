// Checks Cyanotype's review file (reviewFile.ts, on the shared @abstractclass/analysis/reviewFile.ts): it reads back,
// a wrong file says why, a load keeps no game that the review refuses, and keeps the others with their capture marks,
// their variations, their review's mark and settings, and their results, and a game's export from the store holds its
// own results. A load gives the check of its game the manifest that it has. The engine's check is the test's own, as
// in import.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES, dbGet, dbPut, dbPutMany } from "@abstractclass/storage/db.ts";
import { analysisKey, lineKeyMoves } from "@abstractclass/analysis/cache.ts";
import type { KeptBranches } from "@abstractclass/analysis/kept.ts";
import type { Manifest } from "@abstractclass/engine/client.ts";
import type { Checked } from "./check.ts";
import type { RecordCheck } from "./import.ts";
import { REVIEW_FORMAT, buildReviewFile, cyanotypeFiles, exportReview, readReviewFile, reviewFileName } from "./reviewFile.ts";
import { gameId, loadGame, listGames, saveGame, type ReviewMark } from "./store.ts";
import { parseRecord } from "./record.ts";

const db = memoryDb(); // the browser's store

/** A check that accepts every record: the second move captures and scores 12, the others capture nothing. */
const accepts = async (r: { moves: string[] }): Promise<Checked> =>
  ({ problem: null, captures: r.moves.map((_, i) => (i === 1 ? { points: 12 } : null)) });
const files = cyanotypeFiles(accepts);

const MOVES = ["2@-6,-2", "1@0,0", "pass"];
const RECORD = '[Blue "Ann"]\n[Red "Ben O\'Hara"]\n\n1. 2@-6,-2 2. 1@0,0 pass *\n';
const BRANCHES: KeptBranches = { version: 2, nodes: [["2@-6,-2 1@1,1", 0]] };
const MODEL = "64c94b22", NETWORK = "b6c96-s47076224-d3087660";
const key = (moves: string[], model = MODEL) => analysisKey("91ab0b7d", model, moves, 512);
const DONE: ReviewMark = { module: "m1", model: MODEL, network: NETWORK, visits: 512, search: "91ab0b7d", at: "2026-11-08T00:00:00.000Z" };
const ENTRIES: [string, unknown][] = [
  [key([]), { blueWin: 0.5 }], [key(["2@-6,-2"]), { blueWin: 0.4 }], [key(["2@-6,-2", "1@1,1"]), { blueWin: 0.3 }],
  [key(["1@5,5", "1@6,6"]), { blueWin: 0.9 }], // two moves from the game: another game's
];

test("a review file reads back in Cyanotype's format, and a wrong file says why", () => {
  const file = buildReviewFile(RECORD, BRANCHES, ENTRIES, "abc1234", null, DONE, new Date("2026-11-08T00:00:00Z"));
  assert.equal(file.format, REVIEW_FORMAT);
  assert.deepEqual(file.review, { ...DONE, networkName: "StampDuty 0.2" }); // the name from engine.lock.json
  assert.deepEqual(file.analyses.map(e => e[1]), [{ blueWin: 0.5 }, { blueWin: 0.4 }, { blueWin: 0.3 }]);
  const back = readReviewFile(JSON.stringify(file));
  assert.equal(back.record, RECORD);
  assert.deepEqual(back.branches, BRANCHES);
  assert.deepEqual(back.analyses, file.analyses);
  assert.throws(() => readReviewFile("not json"), /not a Cyanotype review file: it is not JSON/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, format: "hedge-school-review" })), /^Error: This is not a Cyanotype review file\.$/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, version: 9 })), /a newer Cyanotype wrote it/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, branches: { version: 2, nodes: [[1]] } })),
                /Cyanotype cannot read the review file's variations/);
  assert.throws(() => readReviewFile(JSON.stringify({ ...file, record: "1. zz" }))); // the record's own problem
});

test("a loaded review file keeps its game with its capture marks, variations, mark, settings and results", async () => {
  db.rows(STORES.games).clear();
  const file = buildReviewFile(RECORD, BRANCHES, ENTRIES, "abc1234", null, DONE);
  const { id, kept, other } = await files.importReview(readReviewFile(JSON.stringify(file)), new Set([MODEL]), ["m1"]);
  assert.equal(id, gameId(MOVES));
  assert.deepEqual([kept, other], [3, 0]);
  const stored = await loadGame(id);
  assert.match(stored!.game.record, /2\. 1@0,0x\+12 pass/); // the marks that the engine's rules give
  assert.equal(stored!.game.reviewed?.module, "m1"); // done with this site's engine
  assert.equal(stored!.game.reviewed?.search, "91ab0b7d");
  assert.deepEqual(stored!.game.settings, { network: NETWORK, visits: 512 });
  assert.deepEqual(await dbGet(STORES.branches, id), BRANCHES);
  assert.deepEqual(await dbGet(STORES.analysis, key(["2@-6,-2"])), { blueWin: 0.4 });
  // The game's export from the store: its own results, and the mark, as the file had them
  await dbPut(STORES.analysis, key(["1@5,5", "1@6,6"]), { blueWin: 0.9 });
  const out = await exportReview(id, "def5678", new Set([MODEL]));
  assert.equal(out.site, "def5678");
  assert.equal(out.record, stored!.game.record);
  assert.deepEqual(out.analyses.map(e => e[1]), [{ blueWin: 0.5 }, { blueWin: 0.4 }, { blueWin: 0.3 }]);
  assert.deepEqual({ ...out.review }, { ...stored!.game.reviewed, networkName: "StampDuty 0.2" });
});

test("a review file whose game the review refuses keeps nothing, and says why", async () => {
  db.rows(STORES.games).clear();
  db.rows(STORES.analysis).clear();
  const refuses = async (): Promise<Checked> => ({ problem: "illegal move 1@0,0", captures: [] });
  const file = readReviewFile(JSON.stringify(buildReviewFile(RECORD, BRANCHES, ENTRIES, "abc1234", null, DONE)));
  await assert.rejects(cyanotypeFiles(refuses).importReview(file, null, ["m1"]),
                       { message: "Cyanotype cannot review this game: illegal move 1@0,0." });
  assert.equal((await listGames()).length, 0);
  assert.equal(await dbGet(STORES.analysis, key([])), undefined);
});

test("a review file's load gives its manifest to the check of its game, which then does not fetch it again", async () => {
  db.rows(STORES.games).clear();
  const manifest = { artifacts: [{ kind: "module", sha256: "m1" }, { kind: "model", sha256: MODEL }] } as unknown as Manifest;
  const given: (Manifest | undefined)[] = [];
  const check: RecordCheck = async (record, m) => { given.push(m); return accepts(record); };
  const text = JSON.stringify(buildReviewFile(RECORD, null, [], "abc1234", null, DONE));
  const { id } = await cyanotypeFiles(check).load(text, manifest);
  assert.equal(given.length, 1);
  assert.equal(given[0], manifest);
  assert.equal((await loadGame(id))?.game.reviewed?.module, "m1"); // the manifest's module: done with this site's engine
  // A load with no manifest: the check fetches it itself
  await cyanotypeFiles(check).load(text, null);
  assert.deepEqual(given.slice(1), [undefined]);
});

test("a review file of an earlier engine keeps its mark as that engine's: its review opens as a review snapshot", async () => {
  db.rows(STORES.games).clear();
  const file = readReviewFile(JSON.stringify(buildReviewFile(RECORD, null, [], "abc1234", null, { ...DONE, module: "m0", search: "earlier" })));
  const { id } = await files.importReview(file, new Set([MODEL]), ["m1"]);
  const mark = (await loadGame(id))?.game.reviewed;
  assert.equal(mark?.module, "m0");
  assert.equal(mark?.search, "earlier");
  // A network that the site does not ship: no mark, and no settings of its own
  db.rows(STORES.games).clear();
  const { id: other } = await files.importReview(file, new Set(["cd34"]), ["m1"]);
  assert.equal((await loadGame(other))?.game.reviewed, undefined);
  assert.equal((await loadGame(other))?.game.settings, undefined);
});

test("a mark of the site's engine stays over an earlier engine's, whichever file of the game loads first", async () => {
  // As on Hedge School (its designs 13 and 20, item 6): the game then opens with the site's review, not a review snapshot
  const load = async (review: ReviewMark) => {
    const file = readReviewFile(JSON.stringify(buildReviewFile(RECORD, null, [], "abc1234", null, review)));
    return (await loadGame((await files.importReview(file, new Set([MODEL]), ["m1"])).id))?.game.reviewed;
  };
  const earlier = { ...DONE, module: "m0", search: "earlier" };
  db.rows(STORES.games).clear();
  await load(DONE);
  const kept = await load(earlier);
  assert.equal(kept?.module, "m1");
  assert.equal(kept?.search, "91ab0b7d");
  db.rows(STORES.games).clear();
  assert.equal((await load(earlier))?.module, "m0");
  assert.equal((await load(DONE))?.module, "m1"); // the site's review replaces the earlier one
});

test("the file's name: the site, the players, made safe, and the game's id", () => {
  assert.equal(reviewFileName(RECORD, "review-3-0a1b2c3d"), "cyanotype-Ann-vs-Ben-O-Hara-review-3-0a1b2c3d.json");
});

test("a game from a set-up start exports its results, keyed by its start, and its file reads back with them", async () => {
  // The review refuses a set-up start, but the store keeps such a game (a practice game): its file must hold its results
  const text = '[Position "1,0;0,0s;-1,1w - 1,0;0,0|-|0,1;0,0 -|-|- b1 0/0 0"]\n\n1. 2@-6,-2 2@5,-2 *\n';
  const { id } = await saveGame(text, parseRecord(text));
  const start = (await loadGame(id))!.start!; // the Position tag in its one spelling (store.ts)
  assert.match(start, /^0,0s;1,0;-1,1w /);
  const moves = parseRecord(text).moves;
  const ours = lineKeyMoves(moves, 0, start).map(m => key(m)); // the start and after each move
  const standard = key(moves.slice(0, 1)); // the same move from the standard start: another game's
  await dbPutMany(STORES.analysis, [...ours, standard].map(k => [k, { blueWin: 0.5 }]));
  const file = await exportReview(id, "abc1234", null);
  assert.deepEqual(file.analyses.map(([k]) => k).sort(), [...ours].sort());
  assert.deepEqual(readReviewFile(JSON.stringify(file)).analyses, file.analyses);
  assert.deepEqual(buildReviewFile(text, null, [...file.analyses, [standard, {}]], "abc1234").analyses, file.analyses);
});
