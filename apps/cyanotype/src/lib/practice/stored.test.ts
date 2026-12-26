// Checks the stored practice game against StampDuty (stored.ts) and the Function that keeps it
// (functions/api/practice-games.ts), by the practice package's cases, on the schema of migrations/. The fields that
// every game has are checked in the package's stored.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLUE_RED } from "@abstractclass/practice/stored.ts";
import { storedFunctionTests } from "@abstractclass/practice/testing/storedFunction.ts";
import { onRequestDelete, onRequestPost } from "../../../functions/api/practice-games.ts";
import { parseRecord } from "../game/record.ts";
import { recordBlueprintsMoves, storedProblem, type StoredPractice } from "./stored.ts";

const RECORD = '[Event "Cyanotype practice"]\n[Blue "You"]\n\n1. 2@-6,-2 2. 1:0,0>3:1,-1 2@5,-2x+24 3. 1@1,2 pass b+12\n';

const game = (over: Partial<StoredPractice> = {}): StoredPractice => ({
  version: 1, id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", browser: null, ended: "2026-11-13", site: "5183d8a",
  bot: { network: "b6c96-s22323968-d845223", visits: 64, variety: "low", form: "cpu", builds: ["887be290"] },
  side: "blue", outcome: "won", result: "b+12", record: RECORD,
  brought: 0, takebacks: [{ at: 3, undone: ["2@5,-2", "1:0,0>3:1,-1"] }], ms: [3000, 800, 790, 2500, null], ...over,
});

test("a game is valid as the browser sends it, with Blueprints' moves and whole points of komi", () => {
  assert.equal(storedProblem(game()), null);
  assert.equal(storedProblem(game({ takebacks: [{ at: 1, undone: ["pass"] }] })), null);
  // A takeback holds moves' names: Blueprints' placements and edits, with no mark, and nothing else
  for (const undone of [["D10-G10"], ["2@5,-2x+24"], ["4@0,0"], ["1:0,0>3:1,-1; DROP TABLE"]])
    assert.equal(storedProblem(game({ takebacks: [{ at: 3, undone }] })), "takebacks", undone[0]);
  assert.equal(storedProblem(game({ komi: -300 })), null); // a game with a komi (Hedge School's design 24)
  assert.equal(storedProblem(game({ komi: 0.5 })), "komi");
});

test("a record's moves are its main line's, passes and capture marks included, and no variation's", () => {
  assert.equal(recordBlueprintsMoves(RECORD), 5);
  assert.equal(recordBlueprintsMoves(RECORD), parseRecord(RECORD).moves.length, "the record's reader counts the same");
  const setUp = '[Position "x"]\n\n51... 1@3,-2 (51... 2@1,1 {a note: 3@0,0}) 52. 1:0,0>2:1,0 3@-11,10x *';
  assert.equal(recordBlueprintsMoves(setUp), 3);
});

storedFunctionTests({
  migrations: new URL("../../../migrations/", import.meta.url), handlers: { onRequestPost, onRequestDelete }, game,
  sides: BLUE_RED, column: "moves", moves: 5,
});
