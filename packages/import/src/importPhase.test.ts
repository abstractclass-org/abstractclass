// Checks when the import page has the parts under its main text (importPhase.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { settled, type ImportPhase } from "./importPhase.ts";

test("the record and the footer come with the choice, a partner's step or a failure, and not while the page works", () => {
  const phases: ImportPhase[] = ["reading", "playtak", "checking", "choose", "keeping", "partner", "failed"];
  assert.deepEqual(phases.filter(settled), ["choose", "partner", "failed"]);
});
