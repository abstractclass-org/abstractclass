// Blueprints' outcome in words (blueprints.ts, endingText and fmtMargin): the view's words and its rule for a draw
// (@abstractclass/review/game.ts, endingWords), with Blueprints' format of a margin. Then the move of a turn that each
// quality label is on (markedMoves). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { review } from "@abstractclass/analysis/model.ts";
import { blueprints, endingText, fmtMargin, markedMoves, type Played, type ReviewData } from "./blueprints.ts";
import { positionAt } from "./testing/position.ts";

test("a game's outcome: by the scores when the rules ended it, else as its record says", () => {
  const game = (over: boolean, blue: number, red: number, result: string | null): ReviewData => ({
    players: { blue: "Blue", red: "Red" }, result: { blue, red }, moves: [{} as Played, {} as Played],
    positions: [false, false, over].map((over, count) => positionAt({ count, over })), analysis: [], ending: { result },
  });
  const words = (over: boolean, blue: number, red: number, result: string | null) => endingText(game(over, blue, red, result), over);
  assert.equal(words(true, 1730, 1000, "b+730"), "Blue won by 730");
  assert.equal(words(true, 2024, 4048, "r+2024"), "Red won by 2,024");
  assert.equal(words(true, 500, 500, "0"), "A draw");
  // A record's Komi tag can be a half (the record reader takes one for every game): its margin keeps the half.
  assert.equal(words(true, 524.5, 500, "b+24.5"), "Blue won by 24.5");
  assert.equal(words(false, 3, 9, "b+24.5"), "Blue won by 24.5");
  assert.equal(words(false, 3, 9, "r+0.5"), "Red won by 0.5");
  assert.equal(words(false, 3, 9, "r+0.03"), "Red won by 0.03"); // a record's margin never reads as 0
  assert.equal(words(false, 3, 9, "0"), "A draw");
  assert.equal(words(false, 3, 9, "b+R"), "Blue won: Red resigned after move 2");
  assert.equal(words(false, 3, 9, "r+F"), "Red won: Blue left the game after move 2");
  assert.equal(words(false, 3, 9, "*"), "Unfinished after move 2");
  assert.deepEqual([24, 24.5, 1024].map(fmtMargin), ["24", "24.5", "1,024"]);
});

/** A game of two moves, Blue 9 and Red 3, with a position for each of `ends`: whether the rules ended the game there. */
const twoMoves = (result: string, ...ends: boolean[]): ReviewData => ({
  players: { blue: "Blue", red: "Red" }, result: { blue: 9, red: 3 },
  moves: [0, 1].map(player => ({ player, edge: null }) as unknown as Played),
  positions: ends.map((over, count) => positionAt({ count, over, scores: [9, 3] })), analysis: [], ending: { result },
});

test("the outcome's words agree with the model's end rule: a record cut short, a resignation, time, the rules' end", () => {
  const words = (data: ReviewData) => endingText(data, review(blueprints, data).endedByRules);
  assert.equal(words(twoMoves("*", false, false, false)), "Unfinished after move 2");
  assert.equal(words(twoMoves("b+R", false, false, false)), "Blue won: Red resigned after move 2");
  // A timeout is a forfeit in the record (strategyjam.ts)
  assert.equal(words(twoMoves("r+F", false, false, false)), "Red won: Blue left the game after move 2");
  assert.equal(words(twoMoves("b+6", false, false, true)), "Blue won by 6");
});

test("the model alone says whether the rules ended the game, also where no position stands after the last move", () => {
  const data = twoMoves("b+R", false, false);
  assert.equal(endingText(data, true), "Blue won by 6");
  assert.equal(endingText(data, false), "Blue won: Red resigned after move 2");
});

test("each quality label is on its own move of the turn, and the labels are in the turn's order", () => {
  const on = (marks: { label: string; back: number }[], ...turn: string[]) =>
    markedMoves(marks, turn).map(x => [x.mark.label, x.on]);
  const first = { label: "first", back: 1 }, last = { label: "last", back: 0 };
  // By turn, the view gives the marks in the turn's order. By move, it gives the last move's first
  assert.deepEqual(on([first, last], "a", "b"), [["first", "a"], ["last", "b"]]);
  assert.deepEqual(on([last, first], "a", "b"), [["first", "a"], ["last", "b"]]);
  // A lone label: the other move has none yet
  assert.deepEqual(on([first], "a", "b"), [["first", "a"]]);
  assert.deepEqual(on([last], "a", "b"), [["last", "b"]]);
  assert.deepEqual(on([last], "a"), [["last", "a"]], "the turn's first move, before its second");
  assert.deepEqual(on([first], "a"), [["first", undefined]], "a move that the turn does not have");
});
