// Checks when the import page has its footer (importPhase.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { footerStands, type ImportPhase } from "./importPhase.ts";

test("the footer comes with the choice, a partner's step or a failure, and not while the page works", () => {
  const phases: ImportPhase[] = ["reading", "playtak", "checking", "choose", "keeping", "partner", "failed"];
  assert.deepEqual(phases.filter(footerStands), ["choose", "partner", "failed"]);
});
