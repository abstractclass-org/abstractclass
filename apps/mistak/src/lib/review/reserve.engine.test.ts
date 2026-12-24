import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TRAINED_SIZES } from "../game/komi.ts";
import { startOf, takeRecord } from "../game/record.ts";
import { emptyBoard } from "../game/tps.ts";
import { engineTest, nodeRules } from "./nodeRules.ts";
import { reserveText, skeletonReserves, START_RESERVE } from "./reserve.ts";

// The skeleton's count of the reserves (reserve.ts) against the engine's rules: its CPU module in Node.

engineTest("the reserves at the start are the rules', at each size that the engine learned", async () => {
  assert.deepEqual(Object.keys(START_RESERVE).map(Number), TRAINED_SIZES);
  const rules = await nodeRules();
  for (const size of TRAINED_SIZES) {
    const [{ reserves }] = await rules.describeGame({ position: emptyBoard(size), moves: [] });
    assert.deepEqual([reserves.white, reserves.black], [START_RESERVE[size], START_RESERVE[size]], `${size}x${size}`);
  }
});

engineTest("the reserves after each move of the test game are the rules'", async () => {
  const { tags, moves } = takeRecord(readFileSync(join(import.meta.dirname, "fixtures", "test-game.ptn"), "utf8"));
  const start = startOf(tags);
  const positions = await (await nodeRules()).describeGame({ position: start, moves });
  assert.equal(positions.length, moves.length + 1);
  positions.forEach(({ reserves }, n) =>
    assert.deepEqual(skeletonReserves(start, moves.slice(0, n)), [reserveText(reserves.white), reserveText(reserves.black)],
                     `after ${n} moves`));
});
