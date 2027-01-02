// The words of a record's check that the sites share (check.ts): a move's name, counted from 1 as the record counts
// it, and a move that the rules refuse. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { illegalMoveProblem, moveName, moveRefused } from "./check.ts";

test("a move's name: its number from 1, the move as the record writes it, and its turn set apart", () => {
  assert.equal(moveName("Edge", 3, "A10-D9x", 3), "Edge 4 (A10-D9x), in turn 3,");
  assert.equal(moveName("Move", 4, "2@1,-5x", 3), "Move 5 (2@1,-5x), in turn 3,");
});

test("a move that the rules refuse: its name, and what to do", () => {
  // Both sites name the turn as the record numbers it: Hedge School's edge (its check.ts) and Cyanotype's move
  assert.equal(illegalMoveProblem("Edge", 3, "A10-D9", 3),
               "Edge 4 (A10-D9), in turn 3, is not legal in its position. Check the record from there.");
  assert.equal(illegalMoveProblem("Move", 2, "1:-1,1>2:0,3", 2),
               "Move 3 (1:-1,1>2:0,3), in turn 2, is not legal in its position. Check the record from there.");
});

test("a refused move of a link's or a file's line: its name, and no record to check", () => {
  assert.equal(moveRefused("Edge", 3, "A10-D9", 3), "Edge 4 (A10-D9), in turn 3, is not legal in its position.");
});

test("an engine's reason for the refusal: after a colon, before what to do, and its sentence ends once", () => {
  const move = ["Move", 3, "b1", 2] as const;
  assert.equal(moveRefused(...move, "b1 is not empty"),
               "Move 4 (b1), in turn 2, is not legal in its position: b1 is not empty.");
  assert.equal(illegalMoveProblem(...move, "b1 is not empty"),
               "Move 4 (b1), in turn 2, is not legal in its position: b1 is not empty. Check the record from there.");
  assert.equal(illegalMoveProblem(...move, "b1 is not empty. A flat is there."),
               "Move 4 (b1), in turn 2, is not legal in its position: b1 is not empty. A flat is there. Check the record from there.");
  // No reason, or an empty one: the words without it
  assert.equal(moveRefused(...move, ""), moveRefused(...move));
  assert.equal(illegalMoveProblem(...move), "Move 4 (b1), in turn 2, is not legal in its position. Check the record from there.");
});
