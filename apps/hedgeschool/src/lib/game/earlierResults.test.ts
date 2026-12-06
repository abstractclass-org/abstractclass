// Checks which stored results the removal of earlier results takes (earlierResults.ts, design 20): an earlier engine's
// and an earlier network file's, unless a stored game's review snapshot reads them. The last test runs the removal on
// the browser's store, with the store in memory in place of IndexedDB. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { READ_SHAPES, SHAPE, analysisKey, lineKeyMoves, mapKey, searchHolding, snapshotPositions }
  from "@abstractclass/analysis/cache.ts";
import { moduleOf, sameSearch, type Manifest } from "@abstractclass/engine/client.ts";
import { STORES } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import lock from "../../../engine.lock.json" with { type: "json" };
import { removeEarlierResults, unneededResults } from "./earlierResults.ts";
import { boardOfRecord } from "./board.ts";
import { parseRecord } from "./record.ts";
import { shippedModels, shippedModules } from "./reviewFile.ts";
import { gameId, reviewAgainWhy, reviewCovers, reviewMark, type KeptBranches, type ReviewMark } from "./store.ts";

const db = memoryDb(); // the browser's store, before the first read or write: db.ts opens the store once

// The site's engine: its CPU module "m2" searches as "s2" (as the earlier build "m1" did), and it ships the network
// "lite" as the file "b2".
const artifact = { interface: null, url: "", bytes: 0, download: 0, released: true };
const ENGINE = { artifacts: [
  { ...artifact, id: "engine-2", kind: "module" as const, sha256: "m2", search: "s2", sameSearchAs: ["m1"] },
  { ...artifact, id: "lite", kind: "model" as const, sha256: "b2" },
] };
const MOVES = ["D10-G10", "N11-Q10", "L10-N11"];
const line = (moves: string[]) => Array.from({ length: moves.length + 1 }, (_, i) => moves.slice(0, i));
const results = (search: string, model: string, visits: number, positions: string[][]) =>
  positions.map(m => analysisKey(search, model, m, visits));

const mark = (module: string, model = "b2", network = "lite", visits = 512): ReviewMark =>
  ({ module, model, network, visits, at: "2026-10-12T00:00:00Z" });
const BRANCHES: KeptBranches = { version: 2, nodes: [["D10-G10 N11-Q11", 0]] };

test("the site's own results stay, and another engine's go when no game reads them", () => {
  const own = results("s2", "b2", 512, line(MOVES)), earlier = results("s1", "b2", 512, line(MOVES));
  assert.deepEqual(unneededResults([...own, ...earlier], [], ENGINE), earlier);
  // The maps added to the site's own results stay with them, and an earlier engine's go with its results (design 30)
  const maps = line(MOVES).map(m => mapKey("s2", "b2", m)), earlierMaps = line(MOVES).map(m => mapKey("s1", "b2", m));
  assert.deepEqual(unneededResults([...own, ...maps, ...earlierMaps], [], ENGINE), earlierMaps);
});

test("a game reviewed by an earlier engine keeps what its review snapshot reads: its positions, and those one move from them", () => {
  const read = [...results("s1", "b2", 512, line(MOVES)),
                ...results("s1", "b2", 512, [["D10-G10", "N11-Q11"]]), // a variation
                ...results("s1", "b2", 32, [["D10-G10", "O11-R10"]])]; // a move from the line: a Great's confirmation
  // The sweep's, under a deeper result: the review snapshot shows each position at its deepest. And two moves from the game:
  // another game's.
  const other = [...results("s1", "b2", 32, line(MOVES)),
                 ...results("s1", "b2", 512, [["A10-D10", "N11-Q10"], ["D10-G10", "N11-Q10", "L10-N11", "Q10-T10", "N11-Q11"]])];
  const game = { moves: MOVES, branches: BRANCHES, mark: mark("m0") };
  assert.deepEqual(unneededResults([...read, ...other], [game], ENGINE), other);
});

test("a review snapshot keeps the maps added to the positions that it reads, beside deeper results", () => {
  const read = results("s1", "b2", 512, line(MOVES)), maps = line(MOVES).map(m => mapKey("s1", "b2", m));
  // A candidate's map, one move from the line, stays. A map two moves from the line goes, as a result there does: the
  // removal keeps the positions that a review file holds (design 20, item 8).
  const candidate = mapKey("s1", "b2", ["D10-G10", "O11-R10"]), far = mapKey("s1", "b2", ["A10-D10", "N11-Q10"]);
  const game = { moves: MOVES, branches: null, mark: mark("m0") };
  assert.deepEqual(unneededResults([...read, ...maps, candidate, far], [game], ENGINE), [far]);
});

test("a review snapshot's threat keeps the result of the position before the pass at its visits, beside a deeper one", () => {
  // Reviewed at Lite's 512 visits, with a deeper result after the first edge (a Depth of 1,024), and the threat there
  // at 512: the review snapshot reads the threat, and the position's result at 512 for the threat's size (design 31)
  const at = ["D10-G10"], review = results("s1", "b2", 512, line(MOVES)), deeper = results("s1", "b2", 1024, [at]);
  const threat = results("s1", "b2", 512, [[...at, "pass"]]);
  const game = { moves: MOVES, branches: null, mark: mark("m0") };
  assert.deepEqual(unneededResults([...review, ...deeper, ...threat], [game], ENGINE), []);
  // Without the threat, the position's result at 512 goes under the deeper one
  assert.deepEqual(unneededResults([...review, ...deeper], [game], ENGINE), review.slice(1, 2));
});

test("after Review again, a game's earlier results go, but for the positions another game's review snapshot reads", () => {
  const again = [...MOVES, "Q10-T10", "N11-Q11"], still = ["D10-G10", "N11-Q10", "Q10-T10"];
  const earlier = [...new Set([...results("s1", "b2", 512, line(again)), ...results("s1", "b2", 512, line(still))])];
  const stored = [...earlier, ...results("s2", "b2", 512, line(again))];
  const games = [{ moves: again, branches: null, mark: mark("m2") }, { moves: still, branches: null, mark: mark("m0") }];
  // The two games share the start and two positions. The third of `again` is one move from a position of `still`.
  assert.deepEqual(unneededResults(stored, games, ENGINE), results("s1", "b2", 512, line(again).slice(4)));
  // Without the other game, all of the earlier engine's go.
  assert.deepEqual(unneededResults(stored, games.slice(0, 1), ENGINE), earlier);
});

test("after the removal, each review snapshot still opens, on the same search and the same deepest results", () => {
  const s1 = [...results("s1", "b2", 512, line(MOVES)), ...results("s1", "b2", 1024, line(MOVES)), ...results("s1", "b2", 32, line(MOVES))];
  const games = [{ moves: MOVES, branches: null, mark: mark("m0") }, { moves: MOVES, branches: null, mark: mark("m0", "b2", "lite", 1024) }];
  const left = (stored: string[]) => {
    const gone = new Set(unneededResults(stored, games, ENGINE)), kept = stored.filter(k => !gone.has(k));
    for (const { mark: m } of games) {
      const choice = (keys: string[]) => searchHolding(keys, m.model, snapshotPositions(MOVES), m.visits, "s2");
      assert.equal(choice(kept), choice(stored));
    }
    return kept;
  };
  // Both review snapshots read s1 at 1024 visits.
  assert.deepEqual(left(s1), results("s1", "b2", 1024, line(MOVES)));
  // s0 comes first in the store's order, so both review snapshots read it, and s1's results go.
  assert.deepEqual(left([...results("s0", "b2", 1024, line(MOVES)), ...s1]), results("s0", "b2", 1024, line(MOVES)));
});

test("a mark that names its search keeps that search's results, which its review snapshot reads, before another's", () => {
  const s0 = results("s0", "b2", 512, line(MOVES)), s1 = results("s1", "b2", 512, line(MOVES));
  const game = { moves: MOVES, branches: null, mark: { ...mark("m0"), search: "s1" } };
  assert.deepEqual(unneededResults([...s0, ...s1], [game], ENGINE), s0);
  // Without its results, the review snapshot opens none, and they all go.
  assert.deepEqual(unneededResults(s0, [game], ENGINE), s0);
  // An earlier engine's mark that names the site's search reads none of the site's results.
  assert.deepEqual(unneededResults(s0, [{ ...game, mark: { ...game.mark, search: "s2" } }], ENGINE), s0);
});

test("a review that took the book's values: the mark's search keeps its results without the book's positions", () => {
  // The review did not search the position after D10-G10, which the book holds (design 32, "A book position's values")
  const searched = results("s1", "b2", 512, line(MOVES).filter(m => m.join(" ") !== "D10-G10"));
  const game = { moves: MOVES, branches: null, mark: { ...mark("m0"), search: "s1" } };
  assert.deepEqual(unneededResults(searched, [game], ENGINE), []);
  // The review snapshot's own test is the book's: the removal reads no book, so a position of the line is enough. With
  // none, the review snapshot opens none.
  const one = results("s1", "b2", 512, [["D10-G10", "N11-Q10"]]);
  assert.deepEqual(unneededResults(one, [game], ENGINE), []);
  assert.deepEqual(unneededResults(searched.slice(-1), [game], ENGINE), searched.slice(-1), "the game's end is not in the line");
  // A mark that names no search is older than the book: its review snapshot needs every position
  assert.deepEqual(unneededResults(searched, [{ ...game, mark: mark("m0") }], ENGINE), searched);
});

test("a custom depth's results stay under a deeper result at a depth that the review snapshot does not read", () => {
  // Reviewed at 3,000 visits, an older review's deeper search at 6,000 and the player's Depth at 5,000: the review snapshot
  // reads 3,000 and each budget deeper (4,096), not 5,000 or 6,000. Another game's review snapshot, at Lite's 512 visits,
  // reads 4,096.
  const at = (visits: number, i: number) => results("s1", "b2", visits, [line(MOVES)[i]]);
  const review = results("s1", "b2", 3000, line(MOVES)), unread = [...at(6000, 1), ...at(5000, 2)];
  const game = { moves: MOVES, branches: null, mark: { ...mark("m0", "b2", "lite", 3000), search: "s1" } };
  assert.deepEqual(unneededResults([...review, ...unread], [game], ENGINE), unread);
  const deeper = at(4096, 2), lite = { ...game, mark: { ...game.mark, visits: 512 } };
  assert.deepEqual(unneededResults([...review, ...unread, ...deeper], [game, lite], ENGINE),
                   [...review.slice(2, 3), ...unread]);
});

test("an earlier network file's results stay while a game's review snapshot reads them", () => {
  const file1 = results("s2", "b1", 512, line(MOVES)); // the site's search, with an earlier file of "lite"
  const game = { moves: MOVES, branches: null, mark: mark("m1", "b1") }; // an earlier build of the site's search
  assert.deepEqual(unneededResults(file1, [game], ENGINE), []);
  assert.deepEqual(unneededResults(file1, [], ENGINE), file1);
});

test("an earlier engine's review snapshot reads no result of the site's search, so those of an earlier file go", () => {
  const site = results("s2", "b1", 512, line(MOVES)), earlier = results("s1", "b1", 512, line(MOVES));
  const game = { moves: MOVES, branches: null, mark: mark("m0", "b1") };
  assert.deepEqual(unneededResults([...site, ...earlier], [game], ENGINE), site);
});

test("a game whose review opens no review snapshot needs none: no mark, a network the site no longer ships, results missing", () => {
  const earlier = results("s1", "b2", 512, line(MOVES));
  const games = [
    { moves: MOVES, branches: null }, // never reviewed to its end
    { moves: MOVES, branches: null, mark: mark("m0", "b2", "retired") }, // the site ships no network "retired"
    { moves: MOVES, branches: null, mark: mark("m0", "b2", "lite", 1024) }, // its depth is not stored: reviewed again
  ];
  assert.deepEqual(unneededResults(earlier, games, ENGINE), earlier);
  // The review snapshot holds every position but the start: every game shares it.
  assert.deepEqual(unneededResults(earlier.slice(1), [{ moves: MOVES, branches: null, mark: mark("m0") }], ENGINE), []);
  assert.deepEqual(unneededResults(earlier.slice(0, -2), [{ moves: MOVES, branches: null, mark: mark("m0") }], ENGINE),
                   earlier.slice(0, -2));
});

test("without the site's CPU module, the removal takes nothing: it cannot tell the site's own results", () => {
  const stored = [...results("s2", "b2", 512, line(MOVES)), ...results("s1", "b2", 512, line(MOVES))];
  const networks = { artifacts: ENGINE.artifacts.filter(a => a.kind !== "module") };
  assert.deepEqual(unneededResults(stored, [], networks), []);
  assert.deepEqual(unneededResults(stored, [{ moves: MOVES, branches: null, mark: mark("m0") }], networks), []);
});

test("the results of a shape that no reader reads are not this removal's", () => {
  const older = results("s1", "b2", 512, line(MOVES)).map(k => k.replace(/^\d+\|/, `${SHAPE - 1}|`));
  const newer = older.map(k => k.replace(/^\d+\|/, `${Math.max(...READ_SHAPES) + 1}|`));
  assert.deepEqual(unneededResults([...older, ...newer, "85c2adb|b2|512|D10-G10"], [], ENGINE), []);
});

test("after the site's lock left engine-d6786eba, a visitor's reviews and analyses of it stay the site's engine's", () => {
  // engine-d6786eba's CPU module and HedgeFund 0.2 Lite's file (b10c128-s89066368-d17827487): its results are keyed by
  // the search fdfe5ad, which the later release keeps (request 30), and its marks name its module.
  const d6786eba = "29c7c0afb3984d88bb5f1bb21b0a056fb0fd5a5e1fc454c5c8e5232d9cd0b766";
  const lite = "000126bf7f28eeb05280e16aafa7055c6b9e9f4dc38739b67406ce0da3d2e950", search = "fdfe5ad";
  const site = lock as unknown as Manifest, module = moduleOf(site)!;
  assert.notEqual(module.sha256, d6786eba, "the lock has moved to a later release");
  assert.equal(module.search, search);
  assert.equal(shippedModels(site)!.has(lite), true);
  // A review and its variations, the maps added to them, and an Analysis board's deeper results
  const stored = [...results(search, lite, 512, line(MOVES)), ...results(search, lite, 512, [["D10-G10", "N11-Q11"]]),
                  ...line(MOVES).map(m => mapKey(search, lite, m)), ...results(search, lite, 4096, [["D10-G10"]])];
  // They stay with no game to read them, and the results of another search, an earlier engine's, still go
  const earlier = results("s1", lite, 512, line(MOVES));
  assert.deepEqual(unneededResults([...stored, ...earlier], [], site), earlier);
  const reviewed = mark(d6786eba, lite, "b10c128-s89066368-d17827487");
  // The game's review counts as done: it opens with its results, with no review snapshot and no review again
  const want = reviewMark(site, reviewed.network, 512);
  assert.equal(reviewCovers(reviewed, want), true);
  assert.equal(reviewAgainWhy(reviewed, want), null);
  // A review file of it and a share link of it, which name its module (a link by its first 8 hex digits, share.ts)
  assert.equal(shippedModules(site)!.includes(d6786eba), true);
  assert.equal(sameSearch(site, d6786eba.slice(0, 8)), true);
});

test("the results of an older shape that the readers read are kept or removed as this shape's", () => {
  const toShape = (keys: string[], shape: number) => keys.map(k => k.replace(/^\d+\|/, `${shape}|`));
  // Shape 6, which the area map's first builds wrote for results of 5 with the ownership, is read as 5 (design 30)
  const own = toShape(results("s2", "b2", 512, line(MOVES)), 6);
  const earlier = toShape(results("s1", "b2", 512, line(MOVES)), 6);
  assert.deepEqual(unneededResults([...own, ...earlier], [], ENGINE), earlier);
  // The maps added to the site's own results stay with them, and an earlier engine's go with its results (design 30)
  const maps = line(MOVES).map(m => mapKey("s2", "b2", m)), earlierMaps = line(MOVES).map(m => mapKey("s1", "b2", m));
  assert.deepEqual(unneededResults([...own, ...maps, ...earlierMaps], [], ENGINE), earlierMaps);
});

test("the removal in the browser's store keeps what each game's review snapshot reads, from the standard start and a set-up start", async () => {
  // Two games, each reviewed by an earlier engine whose search was "e1", with the lock's network. Their results' keys
  // name the board's start (board.ts, boardOfRecord): none from the standard start, the Position tag's from a set-up
  // start (design 21). The store's reader gives the removal the same start (store.ts), so both games keep theirs.
  const site = lock as unknown as Manifest, network = site.artifacts.find(a => a.kind === "model")!;
  const texts = ["1. D10-G10 2. N11-Q10 L10-N11 *", '[Position "A10-D10 Q10-T10 b2 0/0 3"]\n\n3. D10-G10 G10-K9 4. N9-Q10 *'];
  const reviewed: ReviewMark = { module: "an earlier build", model: network.sha256, network: network.id, visits: 512,
                                 at: "2026-11-01T00:00:00Z", search: "e1" };
  const keys = (search: string) => texts.flatMap(text => {
    const record = parseRecord(text), start = boardOfRecord(record).start ?? null;
    return lineKeyMoves(record.moves, record.komi, start).map(m => analysisKey(search, network.sha256, m, 512));
  });
  for (const text of texts) {
    const record = parseRecord(text), id = await gameId(record.moves, boardOfRecord(record).start, record.komi);
    db.rows(STORES.games).set(id, { version: 1, id, record: text, added: "2026-11-01T00:00:00Z", reviewed });
  }
  const read = keys("e1"), unread = keys("e0");
  assert.equal(read.filter(k => k.includes("|@A10-D10_Q10-T10_b2_0/0_3")).length, 4, "the set-up start's keys name it");
  for (const key of [...read, ...unread]) db.rows(STORES.analysis).set(key, {});
  await removeEarlierResults("the site's engine files");
  assert.deepEqual([...db.rows(STORES.analysis).keys()].sort(), [...read].sort());
});
