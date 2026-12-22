// Checks the annotated record of a review (exportText.ts, annotatedText) as a complete text: the record's tags, result
// and clocks, the note with the network's name, its id and the least visits, and the site as the annotator. The writer's
// own cases are in annotate.test.ts. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { review, type Analysis } from "@abstractclass/analysis/model.ts";
import { parseMove, type Move } from "../game/notation.ts";
import { parseRecord } from "../game/record.ts";
import { blueprints, type Played, type Position } from "./blueprints.ts";
import { annotatedText } from "./exportText.ts";

const RECORD = `[Blue "Ann"]
[Red "Ben"]
[Komi "5"]

1. 2@-6,-2 { [%clk 0:10:00] } 2. 2@5,-2 { [%clk 0:09:50] } 1:0,0>3:1,-1 r+3
`;

test("the annotated record holds the record's tags, clocks and result, the network, and the site as the annotator", () => {
  const record = parseRecord(RECORD);
  const at = (blueWin: number, visits: number): Analysis<Move> => ({ blueWin, visits, lead: 0, spread: 100, candidates: [] });
  const R = review(blueprints, {
    players: { blue: "Ann", red: "Ben" }, result: { blue: 0, red: 3 }, positions: Array(4).fill({ over: true } as Position),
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
