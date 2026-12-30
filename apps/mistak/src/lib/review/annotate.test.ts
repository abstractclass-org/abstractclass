// Checks the annotated record of a review (annotate.ts, exportText.ts): Mistak's twin of Cyanotype's annotate.test.ts and
// exportText.test.ts, in PTN. The writer's own forms are in ptn.test.ts, and the link's in ptnNinja.test.ts.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import lz from "lz-string";
import { review, type Analysis } from "@abstractclass/analysis/model.ts";
import { parseRecord } from "../game/record.ts";
import { annotatedRecord } from "./annotate.ts";
import { annotatedText, ptnNinjaPage } from "./exportText.ts";
import { tak, type Played, type ReviewData } from "./tak.ts";
import { positionAt } from "./testing/position.ts";

const RECORD = parseRecord('[Player1 "Ann"]\n[Player2 "Ben"]\n[Size "5"]\n[Komi "2"]\n\n1. a1 e5\n2. Cc3 Sc4\n3. c3+* d2 0-R\n');
// The move that flattens a wall here covers Black's piece
const played = (i: number, edge: string, flattened = false): Played =>
  ({ player: (i % 2) as 0 | 1, edge, flattened, covers: flattened });
const at = (blueWin: number, line: string[] = []): Analysis<string> =>
  ({ blueWin, draw: 0, visits: 32, candidates: line.length ? [{ edge: line[0], visits: 20, blueWin, line }] : [] });
/** The game with its results. Black's Sc4 loses 0.4 of win chance: a Blunder, where the engine's choice was b2. */
const dataOf = (over: boolean): ReviewData => ({
  players: { blue: "Ann", red: "Ben" }, result: { blue: 0, red: 1 },
  moves: RECORD.moves.map((name, i) => played(i, name, i === 4)),
  positions: Array.from({ length: 7 }, (_, count) => positionAt({ count, over: over && count === 6 })),
  analysis: [at(0.5), at(0.5), at(0.5), at(0.5, ["b2", "b3"]), at(0.9, ["c3+"]), at(0.9, ["d2"]), at(0.4)],
});
const BRANCHES = { "a1 e5 Cc3 b2": { move: played(3, "b2"), analysis: at(0.55, ["b3"]), order: 0 } };

test("the review's record in PTN: the flattening mark, the quality mark, the best move, and the engine's note", () => {
  assert.equal(annotatedText(review(tak, dataOf(true)), "turn", RECORD, BRANCHES, "takumi-x"), `[Player1 "Ann"]
[Player2 "Ben"]
[Result "0-R"]
[Size "5"]
[Komi "2"]

{*Reviewed by Mistak with takumi-x (the network takumi-x), at least 32 visits a position.}

1. a1 {name:"takumi-x" +0.000 32 visits} e5 {name:"takumi-x" +0.000 32 visits}
2. Cc3 {name:"takumi-x" +0.000 32 visits pv> b2 b3} Sc4?? {*Blunder. b2 was best.} {name:"takumi-x" +0.800 32 visits pv> c3+}
3. c3+* {name:"takumi-x" +0.800 32 visits pv> d2} d2 0-R

{2b1}
2. -- b2 {name:"takumi-x" +0.100 32 visits pv> b3}
`);
});

test("the record reads back as the same game, with its marks and its result", () => {
  const { moves, marked, result, tags } = parseRecord(annotatedText(review(tak, dataOf(true)), "turn", RECORD, BRANCHES, "takumi-x"));
  assert.deepEqual({ moves, marked, result, tags }, { moves: RECORD.moves, marked: RECORD.marked, result: "0-R", tags: { ...RECORD.tags, Result: "0-R" } });
});

test("a game that is not over keeps the engine's note after its last move", () => {
  const text = annotatedText(review(tak, dataOf(false)), "turn", { ...RECORD, result: null }, {}, "takumi-x");
  assert.ok(text.endsWith('d2 {name:"takumi-x" -0.200 32 visits}\n'), text);
});

test("the Analysis board's lines, with no results, are a record of moves and branches alone", () => {
  const R = review(tak, { ...dataOf(false), analysis: [] });
  const text = annotatedRecord({ R, unit: "turn", tags: { Size: "5" }, result: "*", branches: { "a1 d4": { move: played(1, "d4"), order: 0 } },
                                 annotator: "Mistak", note: "Mistak's Analysis board." });
  assert.equal(text, '[Size "5"]\n\n{*Mistak\'s Analysis board.}\n\n1. a1 e5\n2. Cc3 Sc4\n3. c3+* d2\n\n{1b1}\n1. -- d4\n');
});

test("the link to PTN Ninja holds the review's record, at the position on screen", () => {
  const R = review(tak, dataOf(true));
  const { href, notesLeftOut } = ptnNinjaPage(R, "turn", RECORD, BRANCHES, "takumi-x", ["a1", "e5", "Cc3", "b2"]);
  assert.equal(notesLeftOut, false);
  const [record, branch, ply] = href.replace("https://ptn.ninja/", "").split("&");
  assert.equal(lz.decompressFromEncodedURIComponent(record), annotatedText(R, "turn", RECORD, BRANCHES, "takumi-x"));
  assert.equal(lz.decompressFromEncodedURIComponent(branch.replace("targetBranch=", "")), "2b1");
  assert.equal(ply, "ply=3!");
});
