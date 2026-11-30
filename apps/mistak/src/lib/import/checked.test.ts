import { test } from "node:test";
import assert from "node:assert/strict";
import { takeRecord } from "../game/record.ts";
import type { Checked } from "../review/recordCheck.ts";
import { checkBrought } from "./checked.ts";

// The import's check by the rules (checked.ts), with a check of the test's own: the engine's own checks are in
// recordCheck.engine.test.ts.
const text = '[Size "5"]\n\n1. e5 a1 2. b1 c1 3. b1<*';
const brought = { text, game: takeRecord(text) };

test("a game that the rules refuse is refused with their reason", async () => {
  const refused = async (): Promise<Checked> =>
    ({ problem: "move 3. b1<* has the mark *, but the move flattens no wall", flattens: [], outcome: null });
  await assert.rejects(checkBrought(brought, refused),
    { message: "Mistak cannot review this game: move 3. b1<* has the mark *, but the move flattens no wall." });
});

test("a game that the rules take keeps the end of the game by the rules", async () => {
  const outcome = { winner: "white", kind: "road win", result: "R-0" } as const;
  const taken = async (): Promise<Checked> => ({ problem: null, flattens: [false], outcome });
  assert.deepEqual(await checkBrought(brought, taken), { ...brought, outcome });
  const goesOn = async (): Promise<Checked> => ({ problem: null, flattens: [false], outcome: null });
  assert.deepEqual(await checkBrought(brought, goesOn), { ...brought, outcome: null });
});
