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
import { addBranches, branchNodes, type KeptBranches, type KeptNode } from "./kept.ts";
import type { StoredGame } from "./games.ts";
import { words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

const db = memoryDb();
const { GameAnalysis } = await import("./analysis.svelte.ts");
const { gameStore, heldOfGame, markReviewed } = await import("./games.ts"); // it listens by Svelte's own module too
const { shown } = await import("./testing/shown.svelte.ts");
const { deleteGame } = gameStore<{ moves: string[] }>({
  parse: text => ({ moves: text.split(" ") }), id: () => "g", start: () => null, result: () => null,
  lastReviewKey: "last",
});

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
type OpenReview = Awaited<ReturnType<typeof openReview>>;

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

/** The game "g" as the other tab, which deleted it, brings it again. `nodes`: its new variations. */
function bringElsewhere(nodes: KeptNode[] = []) {
  db.rows(STORES.games).set("g", GAME);
  if (nodes.length) db.rows(STORES.branches).set("g", { version: 2, nodes });
}
/** Another tab deletes the game "g" with its stored variations. */
const deleteWhole = () => { deleteElsewhere(); db.rows(STORES.branches).delete("g"); };
/** An open review of the game "g", which the store has with the variation "a m", and its note. */
async function reviewWithVariation() {
  await dbPut(STORES.games, "g", GAME);
  await addBranches("g", { version: 2, nodes: [["a m", 0]] });
  const game = await openReview();
  return { game, note: shown(() => game.whyNotKept) };
}

// A move of a game that another tab deleted is on the screen alone. Once the game is there again, the next move that
// the store keeps takes it along, and only then does the note go
const lost: [string, (game: OpenReview) => Promise<unknown>, string[]][] = [
  ["added after the deletion", async game => { deleteWhole(); await game.addLine(["a", "n"]); }, []],
  ["refused before the deletion, which the review's mark finds", async game => {
    await whileFull(() => game.addLine(["a", "n"]));
    deleteWhole();
    await reviewEnds();
  }, []],
  ["refused before the deletion, which the next move finds", async game => {
    await whileFull(() => game.addLine(["a", "n"]));
    deleteWhole();
    await game.addLine(["a", "p"]);
  }, ["a p"]],
  ["of a deleted game, then one that a full store refuses", async game => {
    deleteWhole();
    await game.addLine(["a", "n"]);
    bringElsewhere();
    await whileFull(() => game.addLine(["a", "p"]));
  }, ["a p"]],
];
for (const [name, lose, others] of lost) {
  for (const theirs of [[], [["a q", 0]]] as KeptNode[][]) {
    const again = theirs.length ? "brought again with a variation" : "brought again";
    test(`a move ${name}, and the game ${again}: the next move takes it along, and the note goes then`, async () => {
      const { game, note } = await reviewWithVariation();
      await lose(game);
      assert.ok(note.now());
      bringElsewhere(theirs);
      await written();
      assert.ok(note.now()); // nothing has taken the move yet
      await game.addLine(["a", "o"]);
      assert.deepEqual([inStore(), note.now()], [["a n", "a o", ...others, ...theirs.map(n => n[0])].sort(), null]);
      note.leave();
    });
  }
}

test("a refused move, and the game deleted and brought again before a write: the next move takes it", async () => {
  const { game, note } = await reviewWithVariation();
  await whileFull(() => game.addLine(["a", "n"]));
  deleteWhole();
  bringElsewhere();
  await game.addLine(["a", "o"]);
  assert.deepEqual([inStore(), note.now()], [["a n", "a o"], null]);
  note.leave();
});

test("a move of a deleted game: its note stays while no store has the move", async () => {
  const { game, note } = await reviewWithVariation();
  deleteWhole();
  await game.addLine(["a", "n"]);
  await game.addLine(["a", "o"]);
  assert.deepEqual([note.now(), inStore()], ["deleted", []]);
  bringElsewhere();
  await reviewEnds(); // a write of the game, which has no move of the page's
  assert.deepEqual([note.now(), inStore()], ["deleted", []]);
  note.leave();
});

// Changes at one moment. Each write reads the game first, so another tab's change can come between two writes
/** Runs the changes `jobs` at once, with `event` of another tab just before the second read of the game "g". */
async function atSecondRead(event: () => void, ...jobs: (() => Promise<unknown>)[]) {
  const games = db.rows(STORES.games), get = games.get.bind(games);
  let reads = 0;
  games.get = key => { if (key === "g" && ++reads === 2) event(); return get(key); };
  try { await Promise.all(jobs.map(job => job())); } finally { games.get = get; }
  assert.ok(reads > 1);
}
/** A review with the lost move "a n", whose game another tab has brought again. */
async function reviewWithLostMove() {
  const review = await reviewWithVariation();
  deleteWhole();
  await review.game.addLine(["a", "n"]);
  bringElsewhere();
  return review;
}

test("two moves at once, and the game is there again for the second alone: it takes the first along", async () => {
  const { game, note } = await reviewWithVariation();
  deleteWhole();
  await atSecondRead(bringElsewhere, () => game.addLine(["a", "n"]), () => game.addLine(["a", "o"]));
  assert.deepEqual([inStore(), note.now()], [["a n", "a o"], null]);
  note.leave();
});

test("a lost move that the player deletes, and another move at once: the lost one does not come to the store", async () => {
  const { game, note } = await reviewWithLostMove();
  await Promise.all([game.deleteFrom(["a", "n"]), reviewEnds(), game.addLine(["a", "o"])]);
  assert.deepEqual([inStore(), note.now()], [["a o"], null]);
  note.leave();
});

test("two moves at once, and another tab deletes between them what the first took to the store: it stays away", async () => {
  const { game, note } = await reviewWithLostMove();
  let first: string[] = [];
  const deleteLines = () => { first = inStore(); db.rows(STORES.branches).set("g", { version: 2, nodes: [] }); };
  await atSecondRead(deleteLines, () => game.addLine(["a", "o"]), () => game.addLine(["a", "p"]));
  assert.deepEqual([first, inStore(), note.now()], [["a n", "a o"], ["a p"], null]);
  note.leave();
});

test("two moves at once, one of a deleted game and one that a full store refuses: the next move takes both", async () => {
  const { game, note } = await reviewWithVariation();
  deleteWhole();
  db.full();
  await atSecondRead(bringElsewhere, () => game.addLine(["a", "n"]), () => game.addLine(["a", "o"]));
  db.full(false);
  assert.deepEqual([inStore(), note.now()], [[], "full"]);
  await game.addLine(["a", "p"]);
  assert.deepEqual([inStore(), note.now()], [["a n", "a o", "a p"], null]);
  note.leave();
});

test("a refused move, and a later one while the browser fails to read the variations: both come after the game's return", async () => {
  await reviewWithVariation().then(({ game, note }) => { note.leave(); return whileFull(() => game.addLine(["a", "n"])); });
  db.fail(2, "readonly", STORES.branches);
  const again = await openReview();
  assert.deepEqual([Object.keys(again.branches), again.whyNotKept], [["a m", "a n"], "full"]);
  db.fail(2, "readonly", STORES.branches);
  await again.addLine(["a", "o"]);
  assert.equal(again.changesUnkept, true);
  deleteWhole();
  bringElsewhere();
  await again.addLine(["a", "p"]);
  assert.deepEqual([inStore(), again.changesUnkept, again.whyNotKept], [["a n", "a o", "a p"], false, null]);
});

test("a move of a deleted game that the player deletes too does not come to the game brought again", async () => {
  const { game, note } = await reviewWithVariation();
  deleteWhole();
  await game.addLine(["a", "n"]);
  await game.deleteFrom(["a", "n"]);
  bringElsewhere();
  await game.addLine(["a", "o"]);
  assert.deepEqual([inStore(), note.now()], [["a o"], null]);
  note.leave();
});

test("moves that the store had before another tab deleted the game do not come back with the next move", async () => {
  const { game, note } = await reviewWithVariation();
  await whileFull(() => game.addLine(["a", "n"]));
  await game.addLine(["a", "p"]); // takes the refused one along
  assert.deepEqual([inStore(), note.now()], [["a m", "a n", "a p"], null]);
  deleteWhole();
  bringElsewhere();
  await game.addLine(["a", "o"]);
  assert.deepEqual([inStore(), note.now()], [["a o"], null]);
  note.leave();
});

/** The review of the game "g" with a move that a full store refused. */
async function refusedMove() {
  await dbPut(STORES.games, "g", GAME);
  const game = await openReview();
  await whileFull(() => game.addLine(["a", "n"]));
  assert.equal(game.whyNotKept, "full");
}

test("a refused move, and the game deleted in this tab and brought again: its next review has no note of it", async () => {
  await refusedMove();
  await deleteGame("g");
  await bringAgain();
  await whileFull(() => addBranches("g", { version: 2, nodes: [["a m", 0]] }));
  const again = await openReview();
  assert.deepEqual([Object.keys(again.branches), again.whyNotKept], [["a m"], null]);
  // A refused move of the new review has its note
  await whileFull(() => again.addLine(["a", "o"]));
  assert.equal(again.whyNotKept, "full");
});

test("a refused move, and a delete in this tab that the browser fails: the game's next review has the note", async () => {
  await refusedMove();
  db.fail(1, "readwrite", STORES.games);
  await assert.rejects(deleteGame("g"));
  const again = await openReview();
  assert.deepEqual([Object.keys(again.branches), again.whyNotKept], [["a n"], "full"]);
});

test("a refused move, and another game deleted in this tab: the next review has the note", async () => {
  await refusedMove();
  await dbPut(STORES.games, "h", { ...GAME, id: "h" });
  await deleteGame("h");
  assert.equal((await openReview()).whyNotKept, "full");
});
