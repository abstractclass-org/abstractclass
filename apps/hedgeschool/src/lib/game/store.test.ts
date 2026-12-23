// Checks why a stored review runs again (reviewAgainWhy): only for the site's own change of engine or network file. And
// when a new mark frees the results of an earlier one (replacesAnother), and what a game's mark keeps (markReviewed).
// And the result of a kept game whose record gives it in its `Result` tag alone.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gameId, keepGame, listGames, markReviewed, replacesAnother, reviewAgainWhy, type ReviewMark, type StoredGame }
  from "./store.ts";
import { parseRecord } from "./record.ts";
import { STORES, dbGet } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";

const db = memoryDb();

const mark: ReviewMark = { module: "m1", model: "n1", network: "lite", visits: 512, at: "2026-10-12" };
const want = (change: Partial<ReviewMark>) => {
  const w = { module: "m1", model: "n1", network: "lite", visits: 512, ...change };
  return { ...w, modules: w.module === "m1" ? ["m1", "m0"] : [w.module] }; // m0: an earlier module of m1's search
};

test("a review runs again for a new engine or a new network file, and says so", () => {
  assert.equal(reviewAgainWhy(mark, want({ module: "m2" })), "engine");
  assert.equal(reviewAgainWhy({ ...mark, module: "m0" }, want({})), null); // an earlier module of the same search
  assert.equal(reviewAgainWhy(mark, want({ model: "n2" })), "network");
  assert.equal(reviewAgainWhy(mark, want({ module: "m2", model: "n2" })), "engine");
});

test("the player's own changes, and a game never reviewed, give no reason to tell", () => {
  assert.equal(reviewAgainWhy(mark, want({ network: "standard", model: "n9" })), null); // another network chosen
  assert.equal(reviewAgainWhy(mark, want({ visits: 1024 })), null); // a deeper review chosen
  assert.equal(reviewAgainWhy(undefined, want({})), null);
  assert.equal(reviewAgainWhy(mark, null), null);
});

test("a game's id: its moves alone from the standard start, as before, and its set-up start with them", async () => {
  const moves = ["D10-G10", "N9-Q10"];
  assert.equal(await gameId(moves), await gameId(moves, undefined));
  assert.notEqual(await gameId(moves, "A10-D10 Q10-T10 b2 0/0 3"), await gameId(moves));
  assert.match(await gameId(moves), /^[0-9a-f]{12}$/);
  // A komi (design 24): the same moves at another komi are another game; at 0, the id as before
  assert.notEqual(await gameId(moves, undefined, 300), await gameId(moves));
  assert.notEqual(await gameId(moves, undefined, 300), await gameId(moves, undefined, -300));
  assert.equal(await gameId(moves, undefined, 0), await gameId(moves));
});

test("a new mark frees an earlier review's results when it replaces a mark of another module or network file", () => {
  assert.equal(replacesAnother(undefined, mark), false); // a first review frees nothing
  assert.equal(replacesAnother(mark, { ...mark, visits: 1024 }), false); // deeper, with the same files
  assert.equal(replacesAnother(mark, { ...mark, module: "m2" }), true);
  assert.equal(replacesAnother(mark, { ...mark, model: "n2" }), true);
});

test("a finished review's mark names its search, and so does an older mark that covers the review", async () => {
  const game = (id: string, reviewed?: ReviewMark): StoredGame => ({ version: 1, id, record: "", added: "", reviewed });
  const markOf = async (id: string) => (await dbGet<StoredGame>(STORES.games, id))?.reviewed;
  const done = { module: "m1", model: "n1", network: "lite", visits: 512, search: "s1", modules: ["m1", "m0"] };
  db.rows(STORES.games).set("new", game("new"));
  await markReviewed("new", done);
  assert.equal((await markOf("new"))?.search, "s1");
  // A deeper mark of an earlier module of the same search stays, with the search it lacked.
  db.rows(STORES.games).set("kept", game("kept", { ...mark, module: "m0", visits: 1024 }));
  await markReviewed("kept", done);
  assert.deepEqual(await markOf("kept"), { ...mark, module: "m0", visits: 1024, search: "s1" });
});

test("the list gives the result of a record that has it in its Result tag alone, and the game keeps its id", async () => {
  const text = (tag: string, end = "") => `[Blue "Ann"]\n[Result "${tag}"]\n\n1. D10-G12 2. N9-Q10 O9-Q10${end}\n`;
  const keep = (record: string) => keepGame(record, parseRecord(record));
  const listed = async () => (await listGames()).map(({ game, record }) => [game.id, game.record, record.result]);
  const id = await gameId(["D10-G12", "N9-Q10", "O9-Q10"]);
  for (const tag of ["b+12", "r+R", "b+F", "0", " b+12 "]) {
    db.rows(STORES.games).clear();
    assert.equal(await keep(text(tag)), id);
    assert.deepEqual(await listed(), [[id, text(tag), tag.trim()]]);
    await keep(text("r+1", " r+1")); // a kept game with a result never changes
    assert.deepEqual(await listed(), [[id, text(tag), tag.trim()]]);
  }
  for (const tag of ["?", "-", "", "unknown"]) {
    db.rows(STORES.games).clear();
    await keep(text(tag));
    assert.deepEqual(await listed(), [[id, text(tag), null]]);
    await keep(text("b+R")); // one with no result takes the same game's record with one
    assert.deepEqual(await listed(), [[id, text("b+R"), "b+R"]]);
  }
});
