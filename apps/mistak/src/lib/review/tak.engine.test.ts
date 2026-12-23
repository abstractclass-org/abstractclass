import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "@abstractclass/analysis/testing/svelteModules.ts";
import * as engine from "@abstractclass/engine/nodeRules.ts";
import type { EnginePool } from "@abstractclass/engine/pool.ts";
import type { PositionQuery } from "@abstractclass/engine/protocol.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { takeRecord } from "../game/record.ts";
import { APP, NEEDS_ENGINE } from "./nodeRules.ts";
import { tak } from "./tak.ts";

// Tak's game (tak.ts) in the shared analysis, on the review's test game (fixtures/test-game.ptn) with the engine's
// rules: its CPU module in Node from the site's static/engine. Without its files, this is skipped.
memoryDb(queueMicrotask);
const { GameAnalysis } = await import("@abstractclass/analysis/analysis.svelte.ts");

test("a game's load asks the rules once: a turn of one move has no other order", { skip: NEEDS_ENGINE }, async () => {
  const rules = await engine.nodeRules(APP), asked: number[] = [];
  const describeGame = (q: PositionQuery, from = 0) => { asked.push(q.moves.length); return rules.describeGame(q, from); };
  const { moves } = takeRecord(readFileSync(join(import.meta.dirname, "fixtures", "test-game.ptn"), "utf8"));
  const g = new GameAnalysis(tak, { rules: { describeGame }, cancel() {} } as unknown as EnginePool, moves, "tak-orders");
  await g.start();
  assert.deepEqual([g.rulesReady, g.error, g.positions.length], [true, "", moves.length + 1]);
  await g.addLine([...moves.slice(0, 3), "e4", "e3"], false);
  assert.deepEqual(asked, [moves.length, 5]);
});
