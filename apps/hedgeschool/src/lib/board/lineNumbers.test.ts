// The places of the numbers of the engine's line (lineNumbers.ts). Run: npm test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEdge, type Edge } from "#lib/engine/notation.ts";
import { numberPlaces } from "./lineNumbers.ts";

const edges = (line: string) => line.split(" ").map(parseEdge) as Edge[];
const middle = ([x1, y1, x2, y2]: Edge) => [(x1 + x2) / 2, (y1 + y2) / 2];
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far the point `p` is from the edge's line, and from its midpoint along it as a share of the half edge. */
function onEdge([x1, y1, x2, y2]: Edge, [x, y]: readonly number[]) {
  const length = Math.hypot(x2 - x1, y2 - y1), dx = x - (x1 + x2) / 2, dy = y - (y1 + y2) / 2;
  return { off: Math.abs(dx * (y2 - y1) - dy * (x2 - x1)) / length,
           share: Math.abs(dx * (x2 - x1) + dy * (y2 - y1)) / length / (length / 2) };
}
/** The least distance between two of the places. */
const closest = (places: (readonly number[])[]) =>
  Math.min(...places.flatMap((a, i) => places.slice(i + 1).map(b => apart(a, b))));
/** Two discs of radius 0.3 with an outline of 0.05 on their edge do not touch from here. */
const CLEAR = 0.65;

test("each number stands on its edge's midpoint where no two have one midpoint", () => {
  // Midpoints 0.5 apart: the discs overlap, and both numbers can be read
  const line = edges("A10-D9 A9-D9 D9-G10");
  assert.equal(apart(middle(line[0]), middle(line[1])), 0.5);
  assert.deepEqual(numberPlaces(line), line.map(middle));
  assert.deepEqual(numberPlaces([]), []);
});

test("two numbers on one midpoint move apart, each along its own edge, and the others stay", () => {
  const line = edges("K9-N11 D9-G10 D10-G9 H6-K9"), places = numberPlaces(line);
  assert.deepEqual([places[0], places[3]], [middle(line[0]), middle(line[3])]);
  for (const i of [1, 2]) {
    assert.ok(onEdge(line[i], places[i]).off < 1e-9, `number ${i + 1} is on its edge`);
    assert.ok(Math.abs(apart(places[i], middle(line[i])) - 0.65) < 1e-9);
  }
  assert.ok(places[1][0] < places[2][0], "the earlier number is on the left");
  assert.ok(apart(places[1], places[2]) > CLEAR);
  // Before the second of the two is drawn, the first stands on its midpoint
  assert.deepEqual(numberPlaces(line.slice(0, 2)), line.slice(0, 2).map(middle));
});

test("an edge that the line plays again has its two numbers on its two halves", () => {
  const line = edges("J7-L10 J7-L10"), [a, b] = numberPlaces(line);
  assert.ok(Math.abs(apart(a, b) - 1.3) < 1e-9);
  assert.ok(a[1] > b[1], "the earlier number is above");
});

test("no two edges that share a midpoint hide each other's number, whatever their shapes", () => {
  const steps = [-3, -2, -1, 0, 1, 2, 3], shapes = steps.flatMap(x => steps.map(y => [x, y])).filter(([x, y]) => x || y);
  for (const [ax, ay] of shapes) for (const [bx, by] of shapes) {
    if ((ax - bx) % 2 || (ay - by) % 2) continue;
    const pair: Edge[] = [[-ax / 2, -ay / 2, ax / 2, ay / 2], [-bx / 2, -by / 2, bx / 2, by / 2]];
    const places = numberPlaces(pair), at = `${pair.join(" and ")}: ${places.join(" and ")}`;
    assert.ok(apart(places[0], places[1]) > CLEAR, at);
    for (const i of [0, 1]) {
      const { off, share } = onEdge(pair[i], places[i]);
      assert.ok(off < 1e-9 && share > 0 && share < 0.75, at);
    }
  }
});

test("a pair keeps clear of a third number near its midpoint", () => {
  // A stored line (book-left-review.json, after 17 edges, the second choice): numbers 1 and 5 have one midpoint, and
  // number 2 is so near that it would hide a number at either edge's lower right end
  const line = edges("J12-K10 H13-K10 K3-N6 K9-N6 H12-L10"), places = numberPlaces(line);
  for (const i of [0, 4]) for (const k of line.keys())
    if (k !== i) assert.ok(apart(places[i], places[k]) >= 0.5, `${i + 1} and ${k + 1}`);
});

test("an edge that the board draws next does not move a pair", () => {
  const line = edges("D9-G10 D10-G9 E9-F9 E10-F10 D8-E10");
  assert.deepEqual(numberPlaces(line).slice(0, 2), numberPlaces(line.slice(0, 2)));
});

test("a pair gives way to a later number that would hide one of the two", () => {
  // The later midpoint is half a step from the pair's, 0.24 from where one of the two went before that edge was drawn
  for (const later of ["E9-G10", "D9-F10", "E10-G9", "D10-F9"])
    assert.ok(closest(numberPlaces(edges(`D9-G10 D10-G9 ${later}`))) >= 0.45, later);
});

test("many numbers on one midpoint take no time that a player notices", () => {
  // Two players can cut each other's edge there again and again: legal play puts 12 numbers of 72 edges on one midpoint
  // The process's own time on the CPU, not the clock's: on a loaded machine the clock runs on while the test waits
  const line = edges(Array(6).fill("D9-G10 D10-G9").join(" ")), start = process.cpuUsage();
  assert.equal(numberPlaces(line).length, 12);
  const { user, system } = process.cpuUsage(start), ms = (user + system) / 1000;
  assert.ok(ms < 1000, `${Math.round(ms)} ms`);
});

test("three numbers on one midpoint are all apart", () => {
  assert.ok(closest(numberPlaces(edges("D9-G10 D10-G9 E8-F11"))) >= 0.5);
});

test("the threat's triangles move apart from 0.5 on: a corner would cover the number above", () => {
  const line = edges("D10-G10 D9-G10"), [a, b] = numberPlaces(line, 0.5);
  assert.equal(apart(middle(line[0]), middle(line[1])), 0.5);
  assert.ok(apart(a, b) > 0.79);
  assert.deepEqual(numberPlaces(edges("D10-G10 D8-G10"), 0.5), edges("D10-G10 D8-G10").map(middle));
});
