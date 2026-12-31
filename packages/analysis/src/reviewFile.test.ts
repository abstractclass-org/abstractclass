// Checks the import of a review file (reviewFile.ts, importReview) on a site of words: which review the game keeps, and
// which network and depth it takes (Hedge School's design 13, item 5). The store in memory stands in for IndexedDB, and
// local storage is the test's own, as the browser's. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { STORES, dbDelete, dbGet, dbPutMany, tabOnly } from "@abstractclass/storage/db.ts";
import { analysisKey, cacheGetAtLeast, lineKeyMoves } from "./cache.ts";
import { NotKept, gameStore, loadFailure, refusedGame, setGameSettings, unreadLink, type StoredGame } from "./games.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { REVIEW_FILE_VERSION, reviewFiles, type FileReview, type ReviewFile } from "./reviewFile.ts";

const db = memoryDb(); // before the first read or write: db.ts opens the store once
const local = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v),
  removeItem: (k: string) => void local.delete(k) } });
Object.defineProperty(globalThis.navigator, "storage", { configurable: true, value: {
  persisted: async () => true, persist: async () => true } });

// A record of words: its moves, after its set-up start when it opens with `@start`. The record keeps the start in its
// own field (a tag), as each site's record does: only the site's `start` reads it.
type Words = { moves: string[]; komi: number; setUp: string | null };
const parse = (text: string): Words => {
  const words = text.split(" "), setUp = words[0].startsWith("@") ? words.shift()!.slice(1) : null;
  return { moves: words, komi: 0, setUp };
};
const start = (record: Words) => record.setUp;
const store = gameStore<Words>({ parse, id: record => `w-${record.setUp ?? ""}-${record.moves.join("")}`, start,
                                 result: () => null, lastReviewKey: "words:last-review:1" });
const files = reviewFiles<Words>({
  name: "Words", format: "words-review", prefix: "words", parse, start, players: () => ({ blue: "Ann", red: "Bo" }),
  networkName: id => id, loadGame: store.loadGame,
  keep: async (text, record) => (await store.saveGame(text, record)).id,
});

// Two networks that the site ships, and the CPU module of its search. EARLIER is a module that it no longer ships.
const LITE = { network: "lite-net", model: "a1".repeat(32) }, OTHER = { network: "other-net", model: "b2".repeat(32) };
const MODELS = new Set([LITE.model, OTHER.model]);
const OURS = "c3".repeat(32), EARLIER = "d4".repeat(32);
const RECORD = "a b c";

/** A review file of the game `record`, its review by `module` with `net` at `visits`, and its result of the start. */
function file(module: string, net: typeof LITE, visits: number, search: string, record = RECORD): ReviewFile {
  const review: FileReview = { module, ...net, visits, search, at: "2026-12-01T00:00:00.000Z", networkName: net.network };
  return { format: "words-review", version: REVIEW_FILE_VERSION, exported: review.at, site: "test", review,
           record, branches: null, analyses: [[analysisKey(search, net.model, [], visits, 1), { visits }]] };
}
const game = async (id: string) => (await dbGet<StoredGame>(STORES.games, id))!;

test("a review file of an earlier engine, with other settings, leaves the kept review and the game's settings", async () => {
  // The site's review of the game, from its file: the game takes the file's review and its network and depth
  const { id } = await files.importReview(file(OURS, LITE, 512, "ours"), MODELS, [OURS]);
  const kept = await game(id);
  assert.equal(kept.reviewed?.module, OURS);
  assert.deepEqual(kept.settings, { network: LITE.network, visits: 512 });

  // An earlier engine's review of the same game, with another network and a greater depth: its review is not taken,
  // and the game keeps its settings, so that the kept review opens at once
  const again = await files.importReview(file(EARLIER, OTHER, 1024, "earlier"), MODELS, [OURS]);
  assert.equal(again.id, id);
  assert.equal(again.kept, 1); // its results are kept all the same
  const after = await game(id);
  assert.deepEqual(after.reviewed, kept.reviewed);
  assert.deepEqual(after.settings, { network: LITE.network, visits: 512 });

  // A depth that the player chose for the game stays too
  await setGameSettings(id, { network: LITE.network, visits: 2048 });
  await files.importReview(file(EARLIER, OTHER, 1024, "earlier"), MODELS, [OURS]);
  assert.deepEqual((await game(id)).settings, { network: LITE.network, visits: 2048 });
  assert.deepEqual((await game(id)).reviewed, kept.reviewed);

  // A review of the site's engine with other settings is taken: the game takes its network and depth
  await files.importReview(file(OURS, OTHER, 1024, "ours"), MODELS, [OURS]);
  const taken = await game(id);
  assert.deepEqual(taken.settings, { network: OTHER.network, visits: 1024 });
  assert.equal(taken.reviewed?.network, OTHER.network);
  assert.equal(taken.reviewed?.visits, 1024);
});

test("a review file of an earlier engine, on a game with no review by the site's engine, gives the game its settings", async () => {
  // A game that the browser does not keep yet: the file's review is taken as a review snapshot, with its settings
  const { id } = await files.importReview(file(EARLIER, OTHER, 1024, "earlier", "d e f"), MODELS, [OURS]);
  const taken = await game(id);
  assert.equal(taken.reviewed?.module, EARLIER);
  assert.deepEqual(taken.settings, { network: OTHER.network, visits: 1024 });
});

test("a game from a set-up start exports its results, keyed by its start, and its file loads back with them", async () => {
  // The start comes from the site (its `start`), not from the parsed record, which has no `start` field
  const text = "@mid a b", { id } = await store.saveGame(text, parse(text));
  assert.equal((await store.loadGame(id))?.start, "mid");
  const ours = lineKeyMoves(["a", "b"], 0, "mid").map(m => analysisKey("ours", LITE.model, m, 512));
  const standard = analysisKey("ours", LITE.model, ["a"], 512); // the same move from the standard start: another game's
  await dbPutMany(STORES.analysis, [...ours, standard].map(k => [k, { visits: 512 }]));
  const exported = await files.exportReview(id, "test", MODELS);
  assert.deepEqual(exported.analyses.map(([k]) => k).sort(), [...ours].sort());
  assert.deepEqual(files.build(text, null, [...exported.analyses, [standard, {}]], "test").analyses, exported.analyses);

  // Another browser: no game, no results. The file's load keeps the game and every result of it
  await dbDelete(STORES.games, id);
  for (const k of [...ours, standard]) await dbDelete(STORES.analysis, k);
  const loaded = await files.load(JSON.stringify(exported), null);
  assert.equal(loaded.id, id);
  for (const k of ours) assert.deepEqual(await dbGet(STORES.analysis, k), { visits: 512 });
  assert.deepEqual((await files.exportReview(id, "test", MODELS)).analyses, exported.analyses);
});

test("a load's failure: `file` for an unread file, `rejected` for a refused game, `engine` for a failed engine", async () => {
  // A site whose rules refuse a game with the move "x", whose engine fails on "e", and whose storage fails on "s"
  const refusing = reviewFiles<Words>({
    name: "Words", format: "words-review", prefix: "words", parse, start, players: () => ({ blue: "Ann", red: "Bo" }),
    networkName: id => id, loadGame: store.loadGame,
    keep: async (text, record) => {
      if (record.moves.includes("x")) throw new Error("The rules refuse move 2.");
      if (record.moves.includes("e")) throw new EngineFailed("error", new Error("the engine's worker failed"));
      if (record.moves.includes("s")) throw new NotKept("full");
      return (await store.saveGame(text, record)).id;
    },
  });
  const failure = (text: string) => refusing.load(text, null).then(() => "loaded", loadFailure);
  const review = (record: string) => JSON.stringify(file(OURS, LITE, 64, "ours", record));
  assert.equal(await failure(review("a b")), "loaded");
  // Not JSON, not a review file of the site, a version that it does not read, no record: the site cannot read them
  assert.equal(await failure("{"), "file");
  assert.equal(await failure(JSON.stringify({ format: "other-review", version: REVIEW_FILE_VERSION })), "file");
  assert.equal(await failure(JSON.stringify({ format: "words-review", version: REVIEW_FILE_VERSION + 1 })), "file");
  assert.equal(await failure(JSON.stringify({ format: "words-review", version: REVIEW_FILE_VERSION })), "file");
  // The rules refuse the game, or the storage does not keep it
  assert.equal(await failure(review("a x")), "rejected");
  assert.equal(await failure(review("a s")), "rejected");
  // An engine that failed in the game's check refused nothing
  assert.equal(await failure(review("a e")), "engine");
  // An error that no load marked, and a value that is no object
  assert.equal(loadFailure(new Error("another step")), "file");
  assert.equal(loadFailure("a string"), "file");
});

test("a load's failure by its error, whatever the step's own value is", () => {
  const engine = () => new EngineFailed("unstarted", new Error("no worker"));
  for (const other of ["file", "link", "rejected"] as const) {
    assert.equal(loadFailure(engine(), other), "engine");
    assert.equal(loadFailure(refusedGame(engine()), other), "engine"); // a mark does not make it a refusal
    assert.equal(loadFailure(new NotKept("full"), other), "rejected");
    assert.equal(loadFailure(refusedGame(new Error("the rules refuse it")), other), "rejected");
    assert.equal(loadFailure(unreadLink(new Error("the sender did not answer")), other), "link");
    assert.equal(loadFailure(new Error("another step"), other), other);
    assert.equal(loadFailure("a string", other), other);
  }
});

test("the tab finds a loaded review file's results at a position that it noted as not stored", async () => {
  assert.equal(await cacheGetAtLeast("looked", LITE.model, [], 512), undefined);
  await files.importReview({ ...file(OURS, LITE, 512, "looked"),
                             analyses: [[analysisKey("looked", LITE.model, [], 512), { visits: 512 }]] }, MODELS, [OURS]);
  assert.deepEqual(await cacheGetAtLeast("looked", LITE.model, [], 512), { visits: 512 });
});

test("a file's variations stay with a game that the browser did not keep, and go to the store with it", async () => {
  const branches: ReviewFile["branches"] = { version: 2, nodes: [["a x", 0]] };
  const inStore = (id: string) => [STORES.games, STORES.branches].map(store => db.rows(store).has(id));
  const load = async (record: string, models: Set<string>) => {
    db.fail(1, "readwrite", STORES.games); // the game's own write: the later ones work
    return (await files.importReview({ ...file(OURS, LITE, 512, "ours", record), branches }, models, [OURS])).id;
  };
  // A review that is not taken writes no mark, so the store never gets the game: no variations are there without it
  const id = await load("k l m", new Set());
  assert.deepEqual(inStore(id), [false, false]);
  assert.deepEqual([(await game(id)).record, await dbGet(STORES.branches, id)], ["k l m", branches]);
  assert.deepEqual(tabOnly(STORES.branches, id), { why: "blocked", fault: true });
  // The game comes again, by its record alone, and the store takes it: its variations go after it
  assert.equal((await store.saveGame("k l m", parse("k l m"))).kept, true);
  assert.deepEqual(await dbGet(STORES.branches, id), branches);
  assert.deepEqual([inStore(id), tabOnly(STORES.branches, id)], [[true, true], null]);

  // The mark of a review that is taken brings the game to the store at once, with the variations
  const marked = await load("n o p", MODELS);
  await dbGet(STORES.branches, marked);
  assert.deepEqual([inStore(marked), tabOnly(STORES.branches, marked)], [[true, true], null]);
});
