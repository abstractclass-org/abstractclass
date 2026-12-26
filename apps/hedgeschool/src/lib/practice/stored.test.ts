// Checks the stored practice game (stored.ts) and the Function that keeps it (functions/api/practice-games.ts), by the
// practice package's cases, on the schema of migrations/. The fields that every game has are checked in the package's
// stored.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BLUE_RED } from "@abstractclass/practice/stored.ts";
import { storedFunctionTests } from "@abstractclass/practice/testing/storedFunction.ts";
import { onRequestDelete, onRequestPost } from "../../../functions/api/practice-games.ts";
import { recordEdges, storedProblem, type StoredPractice } from "./stored.ts";

const game = (over: Partial<StoredPractice> = {}): StoredPractice => ({
  version: 1, id: "0b6a2c1e-5f3d-4a8b-9c7d-1e2f3a4b5c6d", browser: null, ended: "2026-10-15", site: "01b29d8",
  bot: { network: "b10c128-s66625408-d13350730", visits: 64, variety: "low", form: "gpu", builds: ["85f1792"] },
  side: "blue", outcome: "won", result: "b+12.5",
  record: '[Event "Hedge School practice"]\n[Blue "You"]\n\n1. D10-G10 2. N9-Q10 O9-Q10x 3. G10-K9 pass b+12.5\n',
  brought: 0, takebacks: [{ at: 3, undone: ["N9-Q10"] }], ms: [3000, 800, 790, 2500, null], ...over,
});

test("a game is valid as the browser sends it, with Enclosure's edges and whole points of komi", () => {
  assert.equal(storedProblem(game()), null);
  assert.equal(storedProblem(game({ takebacks: [{ at: 3, undone: ["X1-Y2; DROP TABLE"] }] })), "takebacks");
  assert.equal(storedProblem(game({ komi: -300 })), null); // a game with a komi (design 24)
  assert.equal(storedProblem(game({ komi: 0.5 })), "komi");
});

test("a record's edges are its main line's, passes included, and no variation's", () => {
  assert.equal(recordEdges(game().record), 5);
  assert.equal(recordEdges('[Position "A10-D10 Q10-T10 b2 0/0 3"]\n\n3. D10-G10 G10-K9 (3. D10-F13 F13-G10) {a note: N9-Q10} 4. N9-Q10 *'), 3);
});

storedFunctionTests({
  migrations: new URL("../../../migrations/", import.meta.url), handlers: { onRequestPost, onRequestDelete }, game,
  sides: BLUE_RED, column: "edges", moves: 5,
});
