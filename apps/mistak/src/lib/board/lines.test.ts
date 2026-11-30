// The review board's drawing of moves (lines.ts): a placement and a stack move by their names, the line's pieces and
// numbers, and the arrows. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Stone } from "../game/tps.ts";
import { arrow, centre, endOf, lineDrawing, moveParts, placedStone, slotPlace, touched } from "./lines.ts";

const W = (kind: Stone["kind"] = "flat"): Stone => ({ player: 1, kind });
const B = (kind: Stone["kind"] = "flat"): Stone => ({ player: 2, kind });
const empty = (size: number) => Array.from({ length: size * size }, () => [] as Stone[]);

test("a placement's parts: its square and piece; it touches and ends on its square", () => {
  const m = moveParts(5, "Sc3");
  assert.deepEqual(m, { kind: "place", at: 12, piece: "wall" });
  assert.deepEqual([touched(m), endOf(m)], [[12], 12]);
  assert.deepEqual(moveParts(5, "a1"), { kind: "place", at: 0, piece: "flat" });
});

test("a stack move's parts: its square, its path and the pieces that it drops on each square", () => {
  const m = moveParts(5, "3a1>12");
  assert.deepEqual(m, { kind: "spread", from: 0, direction: ">", drops: [1, 2], path: [1, 2] });
  assert.deepEqual([touched(m), endOf(m)], [[0, 1, 2], 2]);
  assert.deepEqual(moveParts(5, "c3+"), { kind: "spread", from: 12, direction: "+", drops: [1], path: [17] });
  assert.deepEqual(moveParts(6, "4f6-211"), { kind: "spread", from: 35, direction: "-", drops: [2, 1, 1], path: [29, 23, 17] });
  assert.throws(() => moveParts(5, "2e1>2"), /edge/);
});

test("each player's first move places the other's flat", () => {
  assert.deepEqual([0, 1, 2, 3].map(ply => placedStone((ply % 2) as 0 | 1, "flat", ply)), [B(), W(), W(), B()]);
  assert.deepEqual(placedStone(0, "capstone", 8), W("capstone"));
});

test("a line: a placement's piece on top of its stack, a stack move's path, numbers from 1 in slots on a square", () => {
  const squares = empty(5);
  squares[12] = [W(), B()];
  const line = lineDrawing(5, squares, 10, [
    { name: "Cc3", player: 0 },
    { name: "2c3>11", player: 1 },
    { name: "c3", player: 0 },
  ]);
  assert.deepEqual(line[0], { n: 1, player: 0, slot: 0, kind: "place", at: 12, stack: [W(), B(), W("capstone")],
                               covers: true });
  assert.deepEqual(line[1], { n: 2, player: 1, slot: 1, kind: "spread", from: 12, path: [13, 14], drops: [1, 1] });
  // Without the engine's stacks after move 2, the third move's stack is the position's with its piece on top
  assert.deepEqual(line[2], { n: 3, player: 0, slot: 2, kind: "place", at: 12, stack: [W(), B(), W()],
                               covers: true });
});

test("a line once the engine has played its moves: each placement's stack is the one after it", () => {
  const after1 = empty(5);
  after1[0] = [B()]; // White's first move places Black's flat
  const after2 = after1.map(s => [...s]);
  after2[24] = [W()];
  const line = lineDrawing(5, empty(5), 0, [
    { name: "a1", player: 0, after: after1 },
    { name: "e5", player: 1, after: after2 },
  ]);
  assert.deepEqual(line.map(l => l.kind === "place" && l.stack), [[B()], [W()]]);
});

test("a placement on a square whose stack the line moved away covers the stack that the board still draws", () => {
  const squares = empty(5);
  squares[6] = [W("capstone")]; // b2
  const after1 = empty(5);
  after1[5] = [W("capstone")]; // b2< moves the capstone to a2
  const after2 = after1.map(s => [...s]);
  after2[6] = [W("wall")];
  const line = lineDrawing(5, squares, 20, [
    { name: "b2<", player: 0, after: after1 },
    { name: "Sb2", player: 1, after: after2 },
    { name: "c1", player: 0 },
  ]);
  assert.deepEqual(line.map(l => l.kind === "place" && [l.stack, l.covers]), [false, [[W("wall")], true], [[W()], false]]);
});

test("the squares' centres, from White's side and from Black's", () => {
  assert.deepEqual(centre(5, 0, false), [50, 450]);
  assert.deepEqual(centre(5, 0, true), [450, 50]);
  assert.deepEqual(centre(5, 24, false), [450, 50]);
});

test("an arrow: its shaft stops at its head, and its tip is short of the end", () => {
  const a = arrow([50, 50], [250, 50]);
  assert.deepEqual(a.shaft, [50, 50, 216, 50]);
  assert.equal(a.head, "242,50 216,64.3 216,35.7");
  assert.deepEqual([0, 1, 3].map(slotPlace), [[18, 18], [50, 18], [18, 50]]);
});
