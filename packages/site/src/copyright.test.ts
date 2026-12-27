// Checks the name that the sites' userscripts take from the copyright line. No test writes the name itself: the hooks'
// check of private words allows it in copyright.ts's one line alone. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { COPYRIGHT_HOLDER, SITE_COPYRIGHT } from "./copyright.ts";

test("the holder is the copyright line's name, with no sign and no year", () => {
  assert.match(COPYRIGHT_HOLDER, /^\S/);
  assert.doesNotMatch(COPYRIGHT_HOLDER, /©|\d{4}/);
  assert.ok(SITE_COPYRIGHT.endsWith(` ${COPYRIGHT_HOLDER}`));
});
