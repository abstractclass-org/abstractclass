// Checks the code of Tak's moves in a shared review's link. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeShare, encodeShare, sharedRecord } from "./share.ts";
import { parseRecord } from "./record.ts";

const MOVES = ["a1", "e5", "Sc3", "Cd4", "c3>", "2d4<", "5b2+221", "8a1>1124", "3h8-12", "f6"];

test("each move's one spelling comes back from the link, with the tags and the visits", () => {
  const s = { module: "01234567", model: "89abcdef", visits: 800, tags: { Size: "8", Komi: "2", Player1: "Ann" },
              moves: MOVES, branches: [] };
  const back = decodeShare(encodeShare(s));
  assert.deepEqual([back.moves, back.tags, back.visits], [MOVES, s.tags, 800]);
});

test("a shared review's record reads back with its start, komi and result", () => {
  const record = parseRecord(sharedRecord({ module: "", model: "", visits: 1, branches: [],
                                            tags: { Size: "6", Komi: "2.5", Result: "R-0" }, moves: ["a1", "f6", "Cc3"] }));
  assert.deepEqual([record.moves, record.komi, record.result, record.tags.Size], [["a1", "f6", "Cc3"], 2.5, "R-0", "6"]);
});
