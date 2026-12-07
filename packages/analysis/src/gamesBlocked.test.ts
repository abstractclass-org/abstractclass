// Checks the import's keep (games.ts, keepGame) in a browser that opens no store for the site (blocked site data): it
// throws why, in the words that each site's import page shows. Its own file, because the store opens once in a run
// (@abstractclass/storage/db.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gameStore, keepFailure } from "./games.ts";

globalThis.indexedDB = { open: () => { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;

test("blocked storage: keepGame throws that the browser does not let the site keep games", async () => {
  const store = gameStore<{ moves: string[] }>({ parse: text => ({ moves: text.split(" ") }),
                                                 id: r => r.moves.join(""), start: () => null, lastReviewKey: "words" });
  const failed = await store.keepGame("a b", { moves: ["a", "b"] }).catch((e: unknown) => e);
  assert.equal(keepFailure(failed), "blocked");
  assert.equal((failed as Error).message,
               "This browser does not let the site keep games (a private window, or blocked site data).");
});
