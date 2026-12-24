// Checks why the browser keeps no change (analysis.svelte.ts, whyNotKept) where its storage was so full that it opened no
// store for the site. That store stays closed until the page loads again, also once there is space, so the reason is not
// the one of an open store that refuses a write (keptLoad.test.ts). Its own file, because the store opens once in a run
// (@abstractclass/storage/db.ts). Hedge School's tests/not-kept-note.spec.ts checks it in the browser, with blocked site
// data too.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { STORES, dbPut } from "@abstractclass/storage/db.ts";
import { heldOfGame } from "./games.ts";
import { BOARD_ID } from "./kept.ts";
import { words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

let opens = 0;
globalThis.indexedDB = { open: () => { opens++; throw new DOMException("full", "QuotaExceededError"); } } as unknown as IDBFactory;
const { GameAnalysis } = await import("./analysis.svelte.ts");

test("a full store that did not open: each change of a board gives that reason, also when the board opens again", async () => {
  const open = async () => {
    const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
    await game.start();
    return game;
  };
  const game = await open();
  assert.equal(game.whyNotKept, null); // nothing is lost yet
  await game.playLine(["e"]);
  assert.equal(game.whyNotKept, "fullAtOpen");
  await game.playLine(["f"]);
  assert.deepEqual([game.whyNotKept, opens], ["fullAtOpen", 1]); // no change opens the store again
  assert.equal((await open()).whyNotKept, "fullAtOpen");
});

test("a review there: this tab alone holds the game, whose own line says so (LinesOver.svelte shows no note)", async () => {
  await dbPut(STORES.games, "g", {});
  const game = new GameAnalysis(words, rulesPool(), ["a", "b", "c"], "g");
  await game.start();
  await game.addLine(["a", "n"]);
  assert.deepEqual([game.whyNotKept, heldOfGame("g")], ["fullAtOpen", { why: "full", fault: false }]);
});
