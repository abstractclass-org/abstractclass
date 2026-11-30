// Checks the record check's query to the engine. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { takQuery } from "./recordCheck.ts";

test("the query's komi is in flats, as the engine takes it: a record's 2.5 stays 2.5", () => {
  assert.deepEqual(takQuery(undefined, 6, ["a1"], 2.5), { size: 6, moves: ["a1"], komi: 2.5 });
  assert.deepEqual(takQuery(undefined, 6, ["a1"], 2), { size: 6, moves: ["a1"], komi: 2 });
  assert.deepEqual(takQuery("x5/x5/x5/x5/x5 1 1", 5, []), { position: "x5/x5/x5/x5/x5 1 1", moves: [] });
});
