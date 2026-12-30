// Checks the query of a search (query.ts), which the review and the engine measure share: its fields go to the engine
// as they are. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { earlySlice, searchQuery } from "./query.ts";

const ASKED = { includePVVisits: true, includeOwnership: true };

test("a search's query has the position, the visits, the lines' visits and the ownership, and no slice without one", () => {
  assert.deepEqual(searchQuery({ moves: ["a", "b"] }, 32, null), { moves: ["a", "b"], maxVisits: 32, ...ASKED });
});

test("a search's query has its slice", () => {
  assert.deepEqual(searchQuery({ moves: ["a"] }, 512, 256), { moves: ["a"], maxVisits: 512, ...ASKED, slice: { visits: 256 } });
});

test("a search's query keeps the position's start and komi", () => {
  assert.deepEqual(searchQuery({ position: "the start", moves: [], komi: 2.5 }, 512, 256),
                   { position: "the start", moves: [], komi: 2.5, maxVisits: 512, ...ASKED, slice: { visits: 256 } });
});

test("a search that shows its result early has slices of that size, and none where it ends by then", () => {
  assert.deepEqual([255, 256, 257, 512].map(visits => earlySlice(visits, 256)), [null, null, 256, 256]);
  assert.equal(earlySlice(512, undefined), null);
});
