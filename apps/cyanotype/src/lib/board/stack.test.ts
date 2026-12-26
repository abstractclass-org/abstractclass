// Checks where marks of one place stand (stack.ts): a line's numbers on the field and in the hands, and a turn's labels
// in the hands. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { center, hexAt, TOUCHING, type Hex } from "./hex.ts";
import { DISC, discAt, stackY } from "./stack.ts";

const same = (a: string, b: string) => a === b;
const heights = (places: string, way: "down" | "up") => [...places].map((_, i) => stackY([...places], i, same, 10, 2, way));

test("a mark alone on its place stands at its own height, either way", () => {
  for (const way of ["down", "up"] as const) assert.deepEqual(heights("abc", way), [10, 10, 10]);
});

test("the marks of one place stand one above the other, the earliest highest", () => {
  // Down: the first keeps its height. Up: the last does. The marks between them, of other places, count for nothing.
  assert.deepEqual(heights("abca", "down"), [10, 10, 10, 12]);
  assert.deepEqual(heights("abca", "up"), [8, 10, 10, 10]);
  assert.deepEqual(heights("aaba", "down"), [10, 12, 10, 14]);
  assert.deepEqual(heights("aaba", "up"), [6, 8, 10, 10]);
});

/** The discs of a line's placements with the anchor cells `anchors`: an edit has none. */
const discs = (anchors: (Hex | null)[]) => anchors.flatMap((at, i) => (at ? [{ at, disc: discAt(anchors, i)! }] : []));
/** No disc of `all` touches or covers another, their outlines too. */
function assertApart(all: ReturnType<typeof discs>) {
  const apart = ([ax, ay]: readonly number[], [bx, by]: readonly number[]) => Math.hypot(ax - bx, ay - by);
  const least = 2 * DISC.r + DISC.outline - 1e-9;
  all.forEach((a, i) => all.slice(i + 1).forEach(b => assert(apart(a.disc, b.disc) >= least, `${a.disc} and ${b.disc}`)));
}
/** The stored line after move 86 of the seed12 game: its moves 1 and 5 are on -6,5. */
const STORED: Hex[] = [[-6, 5], [-8, 7], [-4, 5], [-6, 4], [-6, 5]];

test("a placement alone on its anchor cell has its number at the cell's upper right corner", () => {
  const line: (Hex | null)[] = [[0, 0], null, [3, -2], [1, 0]];
  for (const { at, disc } of discs(line)) assert.deepEqual(disc, [center(at)[0] + 0.6, center(at)[1] - 0.52]);
  assert.equal(discAt(line, 1), null, "an edit has no number on the field");
});

test("two numbers of one anchor cell both stand on it, the earlier one above, and cover no number", () => {
  // Made up: a cell and the six round it, each with a number, then each of the seven a second one
  const seven: Hex[] = [[0, 0], ...TOUCHING];
  for (const anchors of [STORED, [...seven, ...seven]]) {
    const all = discs(anchors);
    for (const { at, disc } of all) assert.deepEqual(hexAt(...disc), at, "the number is on its own cell");
    assertApart(all);
  }
  const [first, , , , fifth] = discs(STORED);
  assert.equal(first.disc[0], fifth.disc[0]);
  assert(first.disc[1] < fifth.disc[1], "the earlier one is above");
});

test("a number keeps its place as more of the line is drawn", () => {
  for (let n = 1; n <= STORED.length; n++) assert.deepEqual(discs(STORED.slice(0, n)), discs(STORED).slice(0, n));
});

test("a third number of one anchor cell covers none, but stands on the cell below", () => {
  const all = discs([[0, 0], ...TOUCHING, [0, 0], [0, 0]]);
  assertApart(all);
  assert.deepEqual(all.slice(-2).map(({ disc }) => hexAt(...disc)), [[0, 0], [0, 1]]);
});
