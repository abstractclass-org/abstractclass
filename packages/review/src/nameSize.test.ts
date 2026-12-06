import { test } from "node:test";
import assert from "node:assert/strict";
import { fitSizes, nameSize } from "./nameSize.ts";

test("a name that fits its cell keeps its full size", () => {
  assert.equal(nameSize(93, 50, 0.65), 1);
  assert.equal(nameSize(93, 93, 0.65), 1);
});

test("a name wider than its cell gets just as small as it must be", () => {
  assert.equal(nameSize(93, 109.2, 0.65), 0.851);
  assert.ok(109.2 * 0.851 <= 93);
});

test("below the least size, a name keeps the least size and is cut", () => {
  assert.equal(nameSize(62, 139.4, 0.65), 0.65);
  assert.ok(139.4 * 0.65 > 62);
});

test("a cell with no width (a hidden tab's) keeps the name's full size", () => {
  assert.equal(nameSize(0, 120, 0.65), 1);
});

// A renderer that draws a font at whole-pixel advances (Linux's Chromium draws Fira Code so): each of the name's
// `chars` characters is 0.6 em of its size, rounded to a whole pixel, so that the width is not proportional to the size.
const steps = (chars: number) => (size: number) => chars * Math.round(0.6 * 14 * size);

test("a name drawn at whole-pixel advances gets smaller again until it fits its cell", () => {
  const width = steps(15); // 120 px at full size
  assert.equal(nameSize(110, width(1), 0.65), 0.916);
  assert.ok(width(0.916) > 110, "the proportional size leaves the name wider than its cell");
  const [size] = fitSizes([110], [width(1)], 0.65, sizes => sizes.map(s => [width(s), 110]));
  assert.ok(size < 0.916 && size >= 0.65);
  assert.ok(width(size) <= 110, `${width(size)} px in 110`);
});

test("a name whose width is proportional to its size is measured once more, and keeps nameSize's size", () => {
  let draws = 0;
  const sizes = fitSizes([93, 93], [109.2, 50], 0.65, s => { draws++; return s.map((x, i) => [[109.2, 50][i] * x, 93]); });
  assert.deepEqual(sizes, [0.851, 1]);
  assert.equal(draws, 1);
});

test("a name that does not fit at the least size keeps the least size, and the passes stop", () => {
  let draws = 0;
  const width = steps(19);
  const [size] = fitSizes([62], [width(1)], 0.65, s => { draws++; return s.map(x => [width(x), 62]); });
  assert.equal(size, 0.65);
  assert.ok(draws <= 2);
});

test("the names are drawn at the sizes that come back, in at most five passes", () => {
  let last: number[] = [], draws = 0;
  // A width that never fits until the least size: each pass makes the name only a little smaller
  const sizes = fitSizes([100], [101], 0.65, s => { draws++; last = s; return s.map(() => [101, 100]); });
  assert.deepEqual(last, sizes);
  assert.ok(draws <= 5, `${draws} draws`);
});

test("a cell with no width keeps the full size after its measure", () => {
  assert.deepEqual(fitSizes([0], [120], 0.65, s => s.map(() => [120, 0])), [1]);
});
