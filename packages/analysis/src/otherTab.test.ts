// Checks the words of a page whose store another tab blocks (@abstractclass/storage/db.ts, "otherTab"): in each place
// that says why the browser did not keep something, they tell the player to close the site's other tabs, and not to
// leave a private window. Its own file, because the store opens once in a run. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./testing/svelteModules.ts";
import { refusedAtOpen } from "@abstractclass/storage/db.ts";
import { NotKept, gameStore, gameTabOnly, keepHelp, listLine, missingGame, notKeptText, tabOnlyLines } from "./games.ts";
import { BOARD_ID } from "./kept.ts";
import { words } from "./testing/game.ts";
import { rulesPool } from "./testing/pool.ts";

globalThis.indexedDB = {
  open: () => {
    const request = {} as IDBOpenDBRequest;
    queueMicrotask(() => request.onblocked!({} as IDBVersionChangeEvent));
    return request;
  },
} as unknown as IDBFactory;
const { GameAnalysis } = await import("./analysis.svelte.ts");

const WHY = "Another tab of this site blocks this browser's storage for the site.";

test("another tab blocks the store: the tab holds the game, and its lines say to close the other tabs", async () => {
  const store = gameStore<{ moves: string[] }>({ parse: text => ({ moves: text.split(" ") }),
                                                 id: r => r.moves.join(""), start: () => null, result: () => null,
                                                 lastReviewKey: "words" });
  assert.equal(await store.keepGame("a b", { moves: ["a", "b"] }), "ab");
  assert.deepEqual(gameTabOnly("ab"), { why: "otherTab", fault: false });
  const { line, help } = tabOnlyLines("otherTab");
  assert.deepEqual({ line, help }, {
    line: `${WHY} You can review this game until you close this tab or load the page again.`,
    help: "To keep your next games, close the other tabs of this site. Then load the page again. That load removes the "
      + "games that are in this tab only.",
  });
  // The browser can have the game: this page cannot read the store
  assert.equal(missingGame("xy", await refusedAtOpen()), `This page cannot look for game xy. ${WHY} To look for the game, `
    + "close the other tabs of this site. Then load the page again.");
  // "Your games" says why it is not there, and what the load removes where this tab holds games
  const list = `${WHY} To see your games, close the other tabs of this site. Then load the page again.`;
  assert.equal(listLine("otherTab", false), list);
  assert.equal(listLine("otherTab", true), `${list} That load removes the games that are in this tab only.`);
  assert.deepEqual([listLine(null, false), listLine("blocked", false), listLine("full", true)], [null, null, null]);
});

test("another tab blocks the store: the error of a game that is not kept, and its help", () => {
  const error = new NotKept("otherTab");
  assert.equal(error.message, WHY);
  assert.equal(keepHelp(error), "Close the other tabs of this site. Load the page again. Then try again.");
});

test("another tab blocks the store: a change of a board gives that reason, in its own words", async () => {
  const game = new GameAnalysis(words, rulesPool(), [], BOARD_ID);
  await game.start();
  assert.equal(game.whyNotKept, null); // nothing is lost yet
  await game.playLine(["e"]);
  assert.equal(game.whyNotKept, "otherTab");
  assert.equal(notKeptText("otherTab", "analysis"), "The browser did not keep your latest changes to this analysis, because "
    + "another tab of this site blocks the storage. To keep your next changes, close the other tabs of this site. Then load "
    + "the page again. That load removes your latest changes.");
});
