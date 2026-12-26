// Checks the annotated record with Blueprints' moves (annotate.ts): a move played keeps its capture mark, a bad turn
// names the engine's turn by its moves, a variation follows the turn it changes, and the record reads back as the same
// game. The note before the first turn names the site, the network and the least visits of the game's searches.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewNote } from "@abstractclass/analysis/annotate.ts";
import { review, type Analysis, type Candidate } from "@abstractclass/analysis/model.ts";
import { parseMove, type Move } from "../game/notation.ts";
import { parseRecord } from "../game/record.ts";
import { annotatedRecord } from "./annotate.ts";
import { blueprints, endingText, type Played, type Position, type ReviewData, type Step } from "./blueprints.ts";

// Blue's first turn (A), Red's turn of two (B, C), Blue's turn of two (D, F): five moves, six positions. D captures
// and scores 24 points.
const [A, B, C, D, F, X, Y] = ["2@-6,-2", "2@5,-2", "1:0,0>3:1,-1", "2@-3,1", "1@0,2", "3@4,-1", "1@6,-3"];
const did = (captured: number, points: number) =>
  ({ captured: Object.fromEntries(Array.from({ length: captured }, (_, i) => [`${i},0`, [1, "normal"]])), points }) as unknown as Step;
const played = (player: 0 | 1, name: string, step = did(0, 0)): Played => ({ player, edge: parseMove(name) as Move, did: step } as Played);
const at = (blueWin: number, lead: number, candidates: Candidate<Move>[] = []): Analysis<Move> =>
  ({ blueWin, visits: 512, lead, spread: 100, candidates });
// Red's turn loses 0.3 of win chance: a Blunder, where the engine's best turn was X then Y.
const best: Candidate<Move> = { edge: parseMove(X), visits: 300, blueWin: 0.5, line: [parseMove(X), parseMove(Y)] };
// What the review reads of a position: the mover and empty hands
const EMPTY = { player: 0, blueprints: [[{}, {}, {}], [{}, {}, {}]] };
const data: ReviewData = {
  players: { blue: "Ann", red: "Ben" }, result: { blue: 30, red: 0 },
  moves: [played(0, A), played(1, B), played(1, C), played(0, D, did(3, 24)), played(0, F)],
  positions: Array(6).fill(EMPTY as unknown as Position),
  analysis: [at(0.5, 0), at(0.5, 0, [best]), at(0.7, 30), at(0.8, 40), at(0.85, 45)],
};
const R = review(blueprints, data);

test("each move keeps its capture mark, and a bad turn says which turn was best", () => {
  const lines = annotatedRecord({ R, unit: "turn", tags: { Blue: "Ann", Red: "Ben" }, result: "b+30", note: "Cyanotype's Analysis board." });
  assert.ok(lines.split("\n").every(l => l.length <= 80));
  const [head, body] = lines.split("\n\n");
  const text = `${head}\n\n${body.replace(/\n/g, " ")}`;
  assert.match(text, /\[Result "b\+30"\]/);
  assert.ok(text.includes(`{ Cyanotype's Analysis board. } 1. ${A} { [%eval 0.500 +0.0 100.0] } 2. ${B}`), text);
  assert.ok(text.includes(`${C}?? { Blunder. ${X} ${Y} was best. [%eval 0.800 +40.0 100.0] }`), text);
  assert.ok(text.includes(`3. ${D}x+24 {`), text);
  assert.deepEqual(parseRecord(text).moves, [A, B, C, D, F]);
});

test("a result that only the Result tag gives is in the annotated record and in the review's words", () => {
  const given = (tag: string) => {
    const { tags, result } = parseRecord(`[Result "${tag}"]\n\n1. ${A} 2. ${B} ${C} 3. ${D} ${F}`);
    const text = annotatedRecord({ R, unit: "turn", tags, result });
    const played = { ...data, positions: data.positions.map(p => ({ ...p, over: false })), ending: { result } };
    return [/\[Result "(.*)"\]/.exec(text)?.[1], text.trim().split(/\s+/).at(-1), endingText(played, review(blueprints, played).endedByRules)];
  };
  assert.deepEqual(given("b+R"), ["b+R", "b+R", "Blue won: Red resigned after move 5"]);
  assert.deepEqual(given(" r+3 "), ["r+3", "r+3", "Red won by 3"]);
  for (const tag of ["?", "-", ""]) assert.deepEqual(given(tag), ["*", "*", "Unfinished after move 5"]);
});

test("the note names the site, the network and the least visits of the game's searches, which the results give", () => {
  const network = "b6c96-s47076224-d3087660";
  assert.equal(reviewNote(R, "Cyanotype", "StampDuty 0.2", network),
               `Reviewed by Cyanotype with StampDuty 0.2 (the network ${network}), at least 512 visits a position.`);
  // A position of the game at fewer visits. The position after the last move does not count: no move searched from it
  const fewer = { ...data, analysis: [at(0.5, 0), { ...at(0.5, 0), visits: 256 }, at(0.7, 30), at(0.8, 40), at(0.85, 45),
                                      { ...at(0.9, 50), visits: 32 }] };
  assert.match(reviewNote(review(blueprints, fewer), "Cyanotype", "StampDuty 0.2", network),
               /, at least 256 visits a position\.$/);
  // No result: no depth
  const none = { ...data, analysis: data.analysis.map(() => null) } as unknown as ReviewData;
  assert.equal(reviewNote(review(blueprints, none), "Cyanotype", "StampDuty 0.2", network),
               `Reviewed by Cyanotype with StampDuty 0.2 (the network ${network}).`);
});

test("a variation follows the turn it changes", () => {
  const branches = {
    [`${A} ${X}`]: { move: played(1, X), order: 0 },
    [`${A} ${X} ${Y}`]: { move: played(1, Y), order: 1 },
    [`${A} ${B} ${Y}`]: { move: played(1, Y), order: 2 },
  };
  const text = annotatedRecord({ R, unit: "turn", tags: {}, result: null, branches }).replace(/\n/g, " ").replace(/\{[^}]*\}/g, "{}");
  assert.ok(text.includes(`2. ${B} {} ${C}?? {} (2. ${X} ${Y}) (2... ${Y}) 3. ${D}x+24`), text);
  assert.deepEqual(parseRecord(text.replace(/\{\}/g, "")).moves, [A, B, C, D, F]);
});

// The complete text, line for line, so that a change of the shared writer (@abstractclass/analysis/annotate.ts) shows
// here. The two records hold together each thing that the writer writes: the tags with the Annotator, the note, clocks,
// a result and none, a hard position, a bad turn with its best turn, a variation from a turn's first and from its second
// move, a line after the last move, a game that the rules ended and one that they did not, and lines of 80 characters.
const LINES = {
  [`${A} ${X}`]: { move: played(1, X), analysis: at(0.55, 5), order: 0 },
  [`${A} ${X} ${Y}`]: { move: played(1, Y), order: 1 },
  [`${A} ${B} ${Y}`]: { move: played(1, Y), analysis: at(0.6, -2.5), order: 2 },
};
const HARD: Candidate<Move>[] = [{ ...best, prior: 0.5 }, { edge: parseMove(Y), visits: 10, blueWin: 0.9, prior: 0.5 }];
const hardData: ReviewData = { ...data, analysis: [data.analysis[0], at(0.5, 0, HARD), ...data.analysis.slice(2), at(0.9, 50)] };

test("the complete record by turn, of a game that the rules ended", () => {
  assert.equal(annotatedRecord({
    R: review(blueprints, { ...hardData, positions: Array(6).fill({ ...EMPTY, over: true } as unknown as Position) }), unit: "turn",
    tags: { Blue: "Ann", Red: "Ben", Komi: "7" }, result: "b+30", clocks: ["0:10:00", null, "0:09:58", "0:09:41", "0:09:30"],
    branches: LINES, note: "Reviewed by a site with a network, at least 512 visits a position.", annotator: "A site",
  }), `[Event "?"]
[Site "?"]
[Date "????.??.??"]
[Round "-"]
[Blue "Ann"]
[Red "Ben"]
[Result "b+30"]
[Komi "7"]
[Annotator "A site"]

{ Reviewed by a site with a network, at least 512 visits a position. } 1.
2@-6,-2 { [%clk 0:10:00] [%eval 0.500 +0.0 100.0] } 2. 2@5,-2 {
[%eval 0.700 +30.0 100.0] } 1:0,0>3:1,-1?? { Blunder. 3@4,-1 1@6,-3 was best. A
hard position. [%clk 0:09:58] [%eval 0.800 +40.0 100.0] } (2. 3@4,-1 {
[%eval 0.550 +5.0 100.0] } 1@6,-3) (2... 1@6,-3 { [%eval 0.600 -2.5 100.0] }) 3.
2@-3,1x+24 { [%clk 0:09:41] [%eval 0.850 +45.0 100.0] } 1@0,2 { [%clk 0:09:30] }
b+30
`);
});

test("the complete record by move, of a game that is not over, with a line after its last move", () => {
  const after = { [`${A} ${B} ${C} ${D} ${F} ${X}`]: { move: played(1, X), analysis: at(0.8, 41), order: 3 },
                  [`${A} ${B} ${C} ${D} ${F} ${X} ${Y}`]: { move: played(1, Y), order: 4 } };
  assert.equal(annotatedRecord({
    R: review(blueprints, { ...hardData, positions: Array(6).fill({ ...EMPTY, over: false } as unknown as Position) }), unit: "edge", tags: {}, result: null,
    branches: { ...LINES, ...after },
  }), `[Event "?"]
[Site "?"]
[Date "????.??.??"]
[Round "-"]
[Blue "?"]
[Red "?"]
[Result "*"]

1. 2@-6,-2 { [%eval 0.500 +0.0 100.0] } 2. 2@5,-2 { Mistake. 3@4,-1 was best. A
hard position. [%eval 0.700 +30.0 100.0] } 1:0,0>3:1,-1 { Inaccuracy.
[%eval 0.800 +40.0 100.0] } (2. 3@4,-1 { [%eval 0.550 +5.0 100.0] } 1@6,-3)
(2... 1@6,-3 { [%eval 0.600 -2.5 100.0] }) 3. 2@-3,1x+24 {
[%eval 0.850 +45.0 100.0] } 1@0,2 { [%eval 0.900 +50.0 100.0] } 4. 3@4,-1 {
[%eval 0.800 +41.0 100.0] } 1@6,-3 *
`);
});

// What the two records above do not reach, its text written by the writer before the split too: the marks of a Great, an
// Inaccuracy and a Mistake, a variation in a variation, and a start at a turn's second move.
test("the complete record of a line from a set-up start, with each quality mark and a variation in a variation", () => {
  const from = review(blueprints, {
    players: { blue: "Ann", red: "Ben" }, result: { blue: 0, red: 0 },
    moves: [played(1, A), played(0, B), played(0, C), played(1, D), played(1, F), played(0, X)],
    positions: Array.from({ length: 7 }, (_, i) => ({ ...EMPTY, over: false, count: 2 + i }) as unknown as Position),
    analysis: [at(0.5, 0), at(0.5, 0, [best]), at(0.5, 0), at(0.4, -5, [best]), at(0.4, -5), at(0.6, 4), at(0.6, 4)],
  });
  from.turns[0].label = "great"; // the others' labels are the results' own
  const text = annotatedRecord({
    R: from, unit: "turn", tags: { Blue: "Ann", Red: "Ben" }, result: null,
    branches: {
      [`${A} ${X}`]: { move: played(0, X), order: 0 }, [`${A} ${X} ${Y}`]: { move: played(0, Y), order: 1 },
      [`${A} ${X} ${D}`]: { move: played(0, D), order: 2 }, [Y]: { move: played(1, Y), order: 3 },
    },
  });
  assert.equal(text.split("\n\n")[1], `2... 2@-6,-2! { Great. [%eval 0.500 +0.0 100.0] } (2... 1@6,-3) 3. 2@5,-2 {
[%eval 0.500 +0.0 100.0] } 1:0,0>3:1,-1?! { Inaccuracy. 3@4,-1 1@6,-3 was best.
[%eval 0.400 -5.0 100.0] } (3. 3@4,-1 1@6,-3 (3... 2@-3,1)) 4. 2@-3,1 {
[%eval 0.400 -5.0 100.0] } 1@0,2? { Mistake. 3@4,-1 1@6,-3 was best.
[%eval 0.600 +4.0 100.0] } 5. 3@4,-1 { [%eval 0.600 +4.0 100.0] } *
`);
});
