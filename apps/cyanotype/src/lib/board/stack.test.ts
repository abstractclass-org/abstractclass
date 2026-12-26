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
const apart = ([ax, ay]: readonly number[], [bx, by]: readonly number[]) => Math.hypot(ax - bx, ay - by);

test("a placement alone on its anchor cell has its number at the cell's upper right corner", () => {
  const line: (Hex | null)[] = [[0, 0], null, [3, -2], [1, 0]];
  for (const { at, disc } of discs(line)) assert.deepEqual(disc, [center(at)[0] + 0.6, center(at)[1] - 0.52]);
  assert.equal(discAt(line, 1), null, "an edit has no number on the field");
});

test("two numbers of one anchor cell both stand on it, the earlier one above, and cover no number", () => {
  // The stored line after move 86 of the seed12 game: moves 1 and 5 on -6,5
  const stored: Hex[] = [[-6, 5], [-8, 7], [-4, 5], [-6, 4], [-6, 5]];
  // Made up: a cell and the six round it, each with a number, then each of the seven a second one
  const seven: Hex[] = [[0, 0], ...TOUCHING];
  for (const anchors of [stored, [...seven, ...seven]]) {
    const all = discs(anchors);
    for (const { at, disc } of all) assert.deepEqual(hexAt(...disc), at, "the number is on its own cell");
    all.forEach((a, i) => all.slice(i + 1).forEach(b => assert(apart(a.disc, b.disc) >= 2 * DISC.r, `${a.disc} and ${b.disc}`)));
  }
  const [first, , , , fifth] = discs(stored);
  assert.equal(first.disc[0], fifth.disc[0]);
  assert(first.disc[1] < fifth.disc[1], "the earlier one is above");
});

test("three numbers of one anchor cell cover no number of the cells round it", () => {
  const all = discs([[0, 0], ...TOUCHING, [0, 0], [0, 0]]);
  all.forEach((a, i) => all.slice(i + 1).forEach(b => assert(apart(a.disc, b.disc) >= 2 * DISC.r, `${a.disc} and ${b.disc}`)));
});
