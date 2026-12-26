// The review's view of Tak (takView.ts): the words of the candidates' table's mark ⇅. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Candidate } from "@abstractclass/analysis/model.ts";
import "@abstractclass/review/testing/gameFacts.ts"; // its hooks load the view's components
import { twinsTitle } from "@abstractclass/review/twinsTitle.ts";

test("the mark's title calls the first move's turned and mirrored twins the same by symmetry, not one position", async () => {
  const { takView } = await import("./takView.ts"); // a static import would load before the hooks
  const corner = (edge: string): Candidate<string> => ({ edge, visits: 9, blueWin: 0.5, twinOf: "a1" });
  assert.equal(twinsTitle(takView, ["a5", "e1", "e5"].map(corner)), "Same by symmetry: a5, e1, e5");
});
