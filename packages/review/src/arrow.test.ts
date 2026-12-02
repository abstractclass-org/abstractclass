// A note's arrow (arrow.ts): its ends, its head's size, and a short arrow between neighbouring squares and hexes.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { arrowPath, NOTE_ARROW, scaleArrow } from "./arrow.ts";

/** A path's points, in order (an arc's end point too). */
const points = (d: string): [number, number][] =>
  [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);

test("an arrow as one outline: its tail, the shaft's sides to the head's base, the head and its tip, no line between", () => {
  const shape = { shaft: 10, head: 26, width: 30, inset: 8 };
  // The tail's corners at the start's centre, the tip `inset` short of the end: a round tail, or a square one
  assert.equal(arrowPath([50, 50], [250, 50], shape, { roundTail: true }),
               "M50,55 L216,55 L216,65 L242,50 L216,35 L216,45 L50,45 A5 5 0 0 0 50,55 Z");
  assert.equal(arrowPath([50, 50], [250, 50], shape), "M50,55 L216,55 L216,65 L242,50 L216,35 L216,45 L50,45 Z");
  // Pointing down: the head's corners either side of the shaft
  assert.equal(arrowPath([50, 50], [50, 250], shape), "M45,50 L45,216 L35,216 L50,242 L65,216 L55,216 L55,50 Z");
  // No "-0", and each number with the decimals asked for
  assert.doesNotMatch(arrowPath([0, 0], [0, -100], shape), /-0[,\s]/);
  assert.match(arrowPath([0, 0], [1, 1], scaleArrow(shape, 0.01), { digits: 3 }), /^M-?0\.\d{1,3},/);
});

test("a note's arrow has Lichess's proportions: a head 3 shafts long and 4 shafts wide", () => {
  assert.equal(NOTE_ARROW.head, 3 * NOTE_ARROW.shaft);
  assert.equal(NOTE_ARROW.width, 4 * NOTE_ARROW.shaft);
  // Drawn: the head's base is the head's width across, and the tip the head's length past it
  const [, , left, tip, right] = points(arrowPath([50, 50], [450, 50], NOTE_ARROW));
  assert.equal(Math.abs(right[1] - left[1]), NOTE_ARROW.width);
  assert.equal(tip[0] - left[0], NOTE_ARROW.head);
  assert.equal(450 - tip[0], NOTE_ARROW.inset);
});

test("a short note's arrow, between two squares side by side: the shaft still shows before the head", () => {
  const base = points(arrowPath([50, 50], [150, 50], NOTE_ARROW))[1][0];
  assert.ok(base - 50 >= 30, `the shaft ends at ${base}`);
});

test("a note's arrow on a hex board: a square of 100 is a hex √3 across, and the arrow keeps its proportions", () => {
  // Two touching hexes of radius 1: their centres √3 apart, as two squares' centres 100 apart
  const hex = scaleArrow(NOTE_ARROW, Math.sqrt(3) / 100), from = [0, 0] as const, to = [Math.sqrt(3), 0] as const;
  assert.ok(Math.abs(hex.width - 4 * hex.shaft) < 1e-9 && Math.abs(hex.head - 3 * hex.shaft) < 1e-9);
  const [tail, base, left, tip] = points(arrowPath(from, to, hex, { digits: 3 }));
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 0.001, `${a} is not ${b}`);
  near(tail[0], 0); near(tail[1], hex.shaft / 2); // the tail at the first hex's centre
  near(tip[0], Math.sqrt(3) - hex.inset); near(tip[1], 0); // the tip short of the second's centre
  near(left[1], hex.width / 2);
  assert.ok(base[0] >= 0.3 * Math.sqrt(3), `the shaft ends at ${base[0]}`); // as between two squares side by side
});
