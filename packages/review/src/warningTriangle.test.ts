// The threat's warning triangle (warningTriangle.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { warningTriangle } from "./warningTriangle.ts";

test("the warning triangle points up, and its inscribed circle has its radius about its centre", () => {
  const [top, right, left] = warningTriangle(10, 20, 3).split(" ").map(p => p.split(",").map(Number));
  assert.deepEqual(top, [10, 14]);
  assert.deepEqual([right[1], left[1]], [23, 23]);
  assert.ok(Math.abs(right[0] - 10 - 3 * Math.sqrt(3)) < 1e-9 && Math.abs(10 - left[0] - 3 * Math.sqrt(3)) < 1e-9);
  // The distance from the centre to each side is the radius: the base's, and a slanted side's (top to right)
  const [dx, dy] = [right[0] - top[0], right[1] - top[1]];
  const toSide = Math.abs(dy * (10 - top[0]) - dx * (20 - top[1])) / Math.hypot(dx, dy);
  assert.ok(Math.abs(toSide - 3) < 1e-9 && right[1] - 20 === 3);
});
