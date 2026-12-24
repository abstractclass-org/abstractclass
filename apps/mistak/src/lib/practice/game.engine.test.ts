// Checks a practice game that ends while the rules answer a move, on Tak's rules in Node (the check that the sites
// share: packages/practice/src/testing/endDuringAnswer.ts). Run: npm test.
import "@abstractclass/analysis/testing/svelteModules.ts";
import "@abstractclass/site/testing/buildValues.ts"; // after svelteModules.ts
import { nodeRules } from "@abstractclass/engine/nodeRules.ts";
import { checkEndDuringAnswer } from "@abstractclass/practice/testing/endDuringAnswer.ts";
import { emptyBoard } from "../game/tps.ts";
import { APP, engineTest, manifest } from "../review/nodeRules.ts";
import { recordTakMoves } from "./stored.ts";
import { NETWORKS, type KeptPractice } from "./takumi.ts";

const { PracticeGame } = await import("./game.svelte.ts");
const { loadGame } = await import("../game/store.ts");
const rules = manifest && await nodeRules(APP);

// White's capstone on a1 then flattens Black's wall on a2: the record marks that move.
const kept = (): KeptPractice => ({
  version: 1, bot: { network: NETWORKS[0].id, visits: 1, variety: "low" }, human: 0, name: "", seed: 1,
  start: emptyBoard(5), moves: ["a5", "e5", "Ca1", "Sa2"], builds: [], started: "2026-12-25T12:00:00Z",
});

for (const end of ["resign", "abort"] as const) for (const whose of ["player", "bot"] as const)
  engineTest(`${end} during the rules' answer to a move of the ${whose}: no record has it`, () => checkEndDuringAnswer({
    create: (...parts) => new PracticeGame(...parts), rules: rules!, kept: kept(), next: ["a1+", "b5"],
    saved: async id => (await loadGame(id))?.game.record, recordMoves: recordTakMoves,
  }, end, whose));
