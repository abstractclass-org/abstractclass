// Checks the annotated record of a stored game (exportText.ts, annotatedFromStore) from a set-up start: it holds the
// results of its own start, and not those of the same moves from the standard start. The engine's rules are a stand-in
// (@abstractclass/analysis/testing/rulesWorker.ts). The writer's own cases are in annotate.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts";
import { manifestOf, standInRules } from "@abstractclass/analysis/testing/rulesWorker.ts";
import { analysisKey, lineKeyMoves } from "@abstractclass/analysis/cache.ts";
import { STORES, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import type { GamePosition } from "#lib/engine/position.ts";
import { defaultEngine } from "#lib/analysis/engineSettings.ts";
import { parseRecord } from "#lib/game/record.ts";
import { loadGame, saveGame } from "#lib/game/store.ts";

memoryDb(); // the browser's store
const { annotatedFromStore } = await import("./exportText.ts");

const SEARCH = "the-search", MODEL = "a1".repeat(32);
standInRules(SEARCH, (count): GamePosition => ({
  position: "", edges: { b: [], r: [] }, protected: [], placed: [], regions: { b: [], r: [] }, areas: [0, 0], scores: [0, 0],
  mover: "b", movesLeft: 2, moveCount: count, outcome: null, cuts: null,
}));

test("a stored game from a set-up start: its annotated record holds the results of its own start", async () => {
  const text = '[Position "A10-D10 Q10-T10 b2 0/0 3"]\n\n3. D10-G10 G10-K9 4. N9-Q10 *', record = parseRecord(text);
  const { id } = await saveGame(text, record);
  const { network, visits } = defaultEngine();
  for (const [start, blueWin] of [[(await loadGame(id))!.start!, 0.75], [null, 0.25]] as const)
    for (const moves of lineKeyMoves(record.moves, 0, start))
      await dbPut(STORES.analysis, analysisKey(SEARCH, MODEL, moves, visits), { blueWin, visits, lead: 0, spread: 1, candidates: [] });
  const evals = (await annotatedFromStore(id, manifestOf(network, MODEL))).match(/%eval \S+/g);
  assert.deepEqual(evals, Array(3).fill("%eval 0.750"));
});
