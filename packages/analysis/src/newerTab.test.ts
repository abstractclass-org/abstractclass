// Checks what the player's games do in a tab whose store a newer version of the site took (@abstractclass/storage/db.ts,
// "newerTab"): the games that the browser keeps stay readable and are not called this tab's alone, a change stays in the
// tab, and the words leave the reason to the site's frame. Its own file, because the store opens once in a run. Run: npm
// test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { refusedAtOpen } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { cannotLook, gameNotFound, gameStore, gameTabOnly, heldOfGame, listLine, tabOnlyLines } from "./games.ts";
import { words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

const db = memoryDb();
const { GameAnalysis } = await import("./analysis.svelte.ts");
const store = gameStore<{ moves: string[] }>({ parse: text => ({ moves: text.split(" ") }), id: r => r.moves.join(""),
                                               start: () => null, result: () => null, lastReviewKey: "words" });

test("a newer version takes the store: the kept games stay in the list, and a new one is in this tab alone", async () => {
  assert.equal(await store.keepGame("a b", { moves: ["a", "b"] }), "ab");
  assert.equal(await db.askVersion(4), "done");
  assert.equal(await store.keepGame("c d", { moves: ["c", "d"] }), "cd");
  assert.deepEqual((await store.listGames()).map(g => g.game.id).sort(), ["ab", "cd"]);
  assert.equal(gameTabOnly("ab"), null);
  assert.deepEqual(gameTabOnly("cd"), { why: "newerTab", fault: false });
});

test("a newer version has the store: a change of a kept game's variations is in the tab, for that reason", async () => {
  const game = new GameAnalysis(words, rulesPool(), ["a", "b"], "ab");
  await game.start();
  assert.equal(game.whyNotKept, null);
  await game.playLine(["e"]);
  assert.equal(game.whyNotKept, "newerTab"); // and not "deleted": the store still has the game
  assert.equal(heldOfGame("ab"), null);
});

test("a newer version has the store: a delete of a kept game fails, and the game stays", async () => {
  await assert.rejects(store.deleteGame("ab"));
  assert.ok(await store.loadGame("ab"));
});

test("a newer version has the store: the words, which leave the reason to the site's frame", async () => {
  const refused = await refusedAtOpen();
  assert.deepEqual(await gameNotFound("xy"), { missing: false, why: "This page cannot look for game xy. To look for the "
    + "game, load this page again." });
  assert.equal(tabOnlyLines("newerTab").until, "You can review this game until you close this tab or load the page again.");
  assert.deepEqual([listLine(refused, false), listLine(refused, true)], ["To see your games, load this page again.", ""]);
  assert.deepEqual([null, "full", "blocked", "otherTab", "newerTab"].map(why => cannotLook(why as never)),
                   [false, false, false, true, true]);
});
