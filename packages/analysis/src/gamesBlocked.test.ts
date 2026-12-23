// Checks the import's keep (games.ts, keepGame) in a browser that opens no store for the site (blocked site data): the
// tab's memory holds the game, which then opens and lists as a kept game does, and the pages' words say so. Its own
// file, because the store opens once in a run (@abstractclass/storage/db.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { refusedAtOpen } from "@abstractclass/storage/db.ts";
import { gameStore, gameTabOnly, missingGame, tabOnlyLines } from "./games.ts";

globalThis.indexedDB = { open: () => { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;

test("blocked storage: keepGame gives the game's id, the game opens from the tab, and the words say so", async () => {
  const store = gameStore<{ moves: string[] }>({ parse: text => ({ moves: text.split(" ") }),
                                                 id: r => r.moves.join(""), start: () => null, result: () => null,
                                                 lastReviewKey: "words" });
  assert.equal(await store.keepGame("a b", { moves: ["a", "b"] }), "ab");
  assert.deepEqual(gameTabOnly("ab"), { why: "blocked", fault: false });
  assert.deepEqual((await store.loadGame("ab"))?.record, { moves: ["a", "b"] });
  assert.deepEqual((await store.listGames()).map(g => g.game.id), ["ab"]);
  const { line, help } = tabOnlyLines("blocked");
  assert.deepEqual({ line, help }, {
    line: "This browser does not let the site keep games (a private window, or blocked site data). You can review this "
      + "game until you close this tab or load the page again.",
    help: "To keep your games, open this site in a window that is not private. Make sure that the browser's settings let "
      + "the site keep data.",
  });
  assert.equal(missingGame("xy", await refusedAtOpen()), "This browser has no game xy. This browser does not let the site "
    + "keep games (a private window, or blocked site data). The site keeps a game only until you close its tab or load "
    + "the page again.");
  assert.equal(missingGame("xy", null), "This browser has no game xy.");
});
