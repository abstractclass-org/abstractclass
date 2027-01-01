// Checks what an open review says once the store has kept what this tab alone held (@abstractclass/storage/db.ts,
// onKept): the note of the changes that the browser did not keep goes with the last of them (analysis.svelte.ts,
// whyNotKept), and so does the line of the game (games.ts, heldOfGame). And a variation that a full store refused goes
// with its game when another tab deletes it: the note then says so, and a later review of the game does not have it. Hedge
// School's tests/kept-later.spec.ts checks the first two in the browser.
// Run: npm test.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { STORES, dbDelete, dbGet, dbPut, dbUpdate, tabOnly } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { addBranches, branchNodes, type KeptBranches } from "./kept.ts";
import type { StoredGame } from "./games.ts";
import { words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

const db = memoryDb();
const { GameAnalysis } = await import("./analysis.svelte.ts");
const { heldOfGame, markReviewed } = await import("./games.ts"); // it listens by Svelte's own module too
const { shown } = await import("./testing/shown.svelte.ts");

const GAME = { version: 1, id: "g", record: "a b c", added: "2027-01-01T00:00:00.000Z" } satisfies StoredGame;
const keysOf = (kept: KeptBranches | undefined) => branchNodes(kept ?? null).map(n => n[0]).sort();
const inStore = () => keysOf(db.rows(STORES.branches).get("g") as KeptBranches | undefined);
/** The end of a write that no caller waits for, such as the variations' after their game's: a read that is asked for
 *  after it ends after it. */
const written = () => dbGet(STORES.branches, "g");
/** The end of a review: its mark is a write of the game. */
async function reviewEnds() {
  await markReviewed("g", { module: "m", model: "n", network: "lite", visits: 128, modules: ["m"] });
  await written();
}
/** Runs `job` while the store is full. */
async function whileFull(job: () => Promise<unknown>) {
  db.full();
  try { await job(); } finally { db.full(false); }
}
/** Another tab deletes the game "g", which has no stored variations. */
const deleteElsewhere = () => db.rows(STORES.games).delete("g");
/** The game "g" is brought again in this tab, as gameStore's save does it. */
const bringAgain = () => dbUpdate<StoredGame>(STORES.games, "g", game => game ?? GAME);
/** The review of the game "g", open on a page. */
async function openReview() {
  const game = new GameAnalysis(words, rulesPool(), ["a", "b", "c"], "g");
  await game.start();
  return game;
}

beforeEach(async () => {
  for (const store of [STORES.games, STORES.branches]) await dbDelete(store, "g", "drop");
});

test("a refused move that the review's mark takes to the store with an import's: its note goes", async () => {
  await dbPut(STORES.games, "g", GAME);
  const game = await openReview(), note = shown(() => game.whyNotKept);
  await whileFull(async () => {
    await addBranches("g", { version: 2, nodes: [["a m", 0]] });
    await game.addLine(["a", "n"]);
  });
  assert.deepEqual([note.now(), inStore()], ["full", []]);
  await reviewEnds();
  assert.deepEqual([note.now(), game.whyNotKept, inStore()], [null, null, ["a m", "a n"]]);
  // The next refusal has its note again
  await whileFull(() => game.addLine(["a", "o"]));
  assert.equal(note.now(), "full");
  note.leave();
});

test("a refused move that waits alone: the review's mark does not take it along, and its note stays", async () => {
  await dbPut(STORES.games, "g", GAME);
  const game = await openReview(), note = shown(() => game.whyNotKept);
  await whileFull(() => game.addLine(["a", "n"]));
  await reviewEnds();
  assert.deepEqual([note.now(), inStore()], ["full", []]);
  note.leave();
});

test("a refused move, and the store keeps another game's changes: its note stays", async () => {
  await dbPut(STORES.games, "g", GAME);
  await dbPut(STORES.games, "h", { ...GAME, id: "h" });
  const game = await openReview(), note = shown(() => game.whyNotKept);
  await whileFull(async () => {
    await game.addLine(["a", "n"]);
    await addBranches("h", { version: 2, nodes: [["a m", 0]] });
  });
  await addBranches("h", { version: 2, nodes: [["a n", 1]] });
  await written();
  assert.deepEqual([note.now(), tabOnly(STORES.branches, "h")], ["full", null]);
  note.leave();
});

for (const [name, before, held] of [
  ["a game that this tab alone holds", null, { why: "full", fault: false }],
  ["a refused result of a game that the browser keeps", GAME, { why: "full", fault: false, change: true }],
] as const) {
  test(`${name}: its line goes once the review's mark saves it`, async () => {
    if (before) await dbPut(STORES.games, "g", before);
    const result = (game?: StoredGame) => ({ ...(game ?? GAME), record: "a b c R-0" });
    await whileFull(() => dbUpdate<StoredGame>(STORES.games, "g", result));
    const line = shown(() => heldOfGame("g"));
    assert.deepEqual(line.now(), held);
    await reviewEnds();
    assert.equal((db.rows(STORES.games).get("g") as StoredGame).record, "a b c R-0");
    assert.equal(line.now(), null);
    line.leave();
  });
}

test("a game in this tab alone, with a refused move: no note between its line and the end", async () => {
  await whileFull(async () => {
    await dbPut(STORES.games, "g", GAME);
    await addBranches("g", { version: 2, nodes: [["a m", 0]] });
  });
  const game = await openReview();
  await whileFull(() => game.addLine(["a", "n"]));
  // What the page shows (LinesOver.svelte): the line, or else the note
  const seen: unknown[] = [], page = shown(() => {
    const now = heldOfGame("g") ? "line" : game.whyNotKept;
    seen.push(now);
    return now;
  });
  assert.equal(page.now(), "line");
  await reviewEnds();
  assert.deepEqual([page.now(), inStore()], [null, ["a m", "a n"]]);
  assert.ok(!seen.includes("full"), `the page showed ${JSON.stringify(seen)}`);
  page.leave();
});

test("a refused first variation does not come back with a game that another tab deleted", async () => {
  await dbPut(STORES.games, "g", GAME);
  await whileFull(async () => { await (await openReview()).addLine(["a", "n"]); });
  assert.deepEqual(keysOf(await dbGet(STORES.branches, "g")), ["a n"]);
  deleteElsewhere();
  await bringAgain();
  const again = await openReview();
  assert.deepEqual([again.branches, again.whyNotKept, tabOnly(STORES.branches, "g")], [{}, null, null]);
});

test("a refused move of a game that another tab deleted: the review's mark finds that out, and the note says so", async () => {
  await dbPut(STORES.games, "g", GAME);
  const game = await openReview(), note = shown(() => game.whyNotKept);
  await whileFull(() => game.addLine(["a", "n"]));
  assert.equal(note.now(), "full"); // it asks for one more move, which would take this one along
  deleteElsewhere();
  await reviewEnds();
  assert.equal(note.now(), "deleted");
  note.leave();
});

for (const [name, move] of [
  ["a full store refused before", (game: { addLine(line: string[]): Promise<unknown> }) => whileFull(() => game.addLine(["a", "n"]))],
  ["the player added after", async (game: { addLine(line: string[]): Promise<unknown> }) => { deleteElsewhere(); await game.addLine(["a", "n"]); }],
] as const) {
  test(`a move that ${name} another tab deleted the game: the game's next review has no note of it`, async () => {
    await dbPut(STORES.games, "g", GAME);
    await move(await openReview());
    deleteElsewhere();
    await bringAgain();
    await whileFull(() => addBranches("g", { version: 2, nodes: [["a m", 0]] }));
    const again = await openReview();
    assert.deepEqual([Object.keys(again.branches), again.whyNotKept], [["a m"], null]);
  });
}
