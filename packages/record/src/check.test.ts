// The words of a record's check that the sites share (check.ts): a move's name, counted from 1 as the record counts
// it, and a move that the rules refuse. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { illegalMoveProblem, moveName } from "./check.ts";

test("a move's name: its number from 1, the move as the record writes it, and its turn set apart when given", () => {
  assert.equal(moveName("Edge", 3, "A10-D9x"), "Edge 4 (A10-D9x)");
  assert.equal(moveName("Move", 4, "2@1,-5x", 3), "Move 5 (2@1,-5x), in turn 3,");
});

test("a move that the rules refuse: its name, and what to do", () => {
  // Hedge School's words for an edge (its check.ts): no turn
  assert.equal(illegalMoveProblem("Edge", 3, "A10-D9"),
               "Edge 4 (A10-D9) is not legal in its position. Check the record from there.");
  assert.equal(illegalMoveProblem("Edge", 0, "A1-A2"),
               "Edge 1 (A1-A2) is not legal in its position. Check the record from there.");
  // A site that names the turn where the record shows it
  assert.equal(illegalMoveProblem("Move", 2, "1:-1,1>2:0,3", 2),
               "Move 3 (1:-1,1>2:0,3), in turn 2, is not legal in its position. Check the record from there.");
});
