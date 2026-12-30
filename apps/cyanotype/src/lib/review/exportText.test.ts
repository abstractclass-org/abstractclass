// Checks the annotated record of a review (exportText.ts, annotatedText) as a complete text: the record's tags, result
// and clocks, the note with the network's name, its id and the least visits, and the site as the annotator. And
// the annotated record of a stored game (annotatedFromStore) from a set-up start: it holds the results of its own
// start, and not those of the same moves from the standard start. The engine's rules are a stand-in there
// (@abstractclass/analysis/testing/rulesWorker.ts). The writer's own cases are in annotate.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import "@abstractclass/analysis/testing/svelteModules.ts";
import { manifestOf, standInRules } from "@abstractclass/analysis/testing/rulesWorker.ts";
import { analysisKey, lineKeyMoves } from "@abstractclass/analysis/cache.ts";
import { review, type Analysis } from "@abstractclass/analysis/model.ts";
import { STORES, dbPut } from "@abstractclass/storage/db.ts";
import { memoryDb } from "@abstractclass/storage/memoryDb.ts";
import { defaultEngine } from "../analysis/engineSettings.ts";
import type { GamePosition } from "../board/described.ts";
import { parseMove, type Move } from "../game/notation.ts";
import { parseRecord } from "../game/record.ts";
import { loadGame, saveGame } from "../game/store.ts";
import { blueprints, type Played } from "./blueprints.ts";
import { positionAt } from "./testing/position.ts";

memoryDb(); // the browser's store
const { annotatedFromStore, annotatedText } = await import("./exportText.ts");

const RECORD = `[Blue "Ann"]
[Red "Ben"]
[Komi "5"]

1. 2@-6,-2 { [%clk 0:10:00] } 2. 2@5,-2 { [%clk 0:09:50] } 1:0,0>3:1,-1 r+3
`;

test("the annotated record holds the record's tags, clocks and result, the network, and the site as the annotator", () => {
  const record = parseRecord(RECORD);
  const at = (blueWin: number, visits: number): Analysis<Move> => ({ blueWin, visits, lead: 0, spread: 100, candidates: [] });
  const R = review(blueprints, {
    players: { blue: "Ann", red: "Ben" }, result: { blue: 0, red: 3 },
    positions: Array.from({ length: 4 }, (_, count) => positionAt({ count, over: count === 3 })),
    moves: record.moves.map((name, i) => ({ player: i ? 1 : 0, edge: parseMove(name), did: { captured: {}, points: 0 } }) as unknown as Played),
    analysis: [at(0.5, 512), at(0.5, 256), at(0.5, 512), at(0.5, 32)],
  });
  const branches = { [`${record.moves[0]} 3@4,-1`]: { move: { player: 1, edge: parseMove("3@4,-1"), did: { captured: {}, points: 0 } } as unknown as Played, order: 0 } };
  assert.equal(annotatedText(R, "turn", record, branches, "b6c96-s1-d1"), `[Event "?"]
[Site "?"]
[Date "????.??.??"]
[Round "-"]
[Blue "Ann"]
[Red "Ben"]
[Result "r+3"]
[Komi "5"]
[Annotator "Cyanotype"]

{ Reviewed by Cyanotype with b6c96-s1-d1 (the network b6c96-s1-d1), at least 256
visits a position. } 1. 2@-6,-2 { [%clk 0:10:00] [%eval 0.500 +0.0 100.0] } 2.
2@5,-2 { [%clk 0:09:50] [%eval 0.500 +0.0 100.0] } 1:0,0>3:1,-1 (2. 3@4,-1) r+3
`);
});

const SEARCH = "the-search", MODEL = "a1".repeat(32);
standInRules(SEARCH, (count): GamePosition => ({
  position: "", cells: {}, blueprints: [[{}, {}, {}], [{}, {}, {}]], scores: [0, 0], mover: "b", movesLeft: 2, moveCount: count,
  outcome: null, footprint: null, captured: null, points: null,
}));

test("a stored game from a set-up start: its annotated record holds the results of its own start", async () => {
  const text = '[Position "1,0;0,0s;-1,1w - 1,0;0,0|-|0,1;0,0 -|-|- b1 0/0 0"]\n\n1. 2@-6,-2 2@5,-2 *\n', record = parseRecord(text);
  const { id } = await saveGame(text, record);
  const { network, visits } = defaultEngine();
  for (const [start, blueWin] of [[(await loadGame(id))!.start!, 0.75], [null, 0.25]] as const)
    for (const moves of lineKeyMoves(record.moves, 0, start))
      await dbPut(STORES.analysis, analysisKey(SEARCH, MODEL, moves, visits), { blueWin, visits, lead: 0, spread: 1, candidates: [] });
  const evals = (await annotatedFromStore(id, manifestOf(network, MODEL))).match(/%eval \S+/g);
  assert.deepEqual(evals, Array(2).fill("%eval 0.750"));
});
