// Checks a practice game that ends while the rules answer a move, on Blueprints' rules in Node (the check that the
// sites share: packages/practice/src/testing/endDuringAnswer.ts). Run: npm test.
import { join } from "node:path";
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts"; // after svelteModules.ts
import { nodeRules } from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { checkEndDuringAnswer } from "@abstractclass/practice/testing/endDuringAnswer.ts";
import { SPREAD } from "./spreadGame.ts";
import { NETWORKS, type KeptPractice } from "./stampduty.ts";
import { recordBlueprintsMoves } from "./stored.ts";

const { PracticeGame } = await import("./game.svelte.ts");
const { loadGame } = await import("../game/store.ts");
const app = join(import.meta.dirname, "..", "..", ".."), { engineTest, manifest } = engineTests(app);
const rules = manifest && await nodeRules(app);

// Red has the second move of its turn, then Blue, the bot, plays.
const kept = (): KeptPractice => ({
  version: 1, bot: { network: NETWORKS[0].id, visits: 1, variety: "low" }, human: 1, name: "", seed: 1,
  moves: SPREAD.slice(0, 2), builds: [], started: "2026-12-25T12:00:00Z",
});

for (const end of ["resign", "abort"] as const) for (const whose of ["player", "bot"] as const)
  engineTest(`${end} during the rules' answer to a move of the ${whose}: no record has it`, () => checkEndDuringAnswer({
    create: (...parts) => new PracticeGame(...parts), rules: rules!, kept: kept(),
    next: [SPREAD[2], SPREAD[3]], saved: async id => (await loadGame(id))?.game.record, recordMoves: recordBlueprintsMoves,
  }, end, whose));
