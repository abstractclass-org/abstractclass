// The review board's drawing of moves (lines.ts): a placement and a stack move by their names, the line's pieces and
// numbers, and the arrows. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Stone } from "../game/tps.ts";
import { arrowPath, centre, endOf, LINE_ARROW, lineDrawing, moveParts, NOTE_ARROW, NUMBER_DISC, placedStone, rankPlaces,
         slotPlace, SYMBOL_ARROW, symbolArrow, touched } from "./lines.ts";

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

test("an arrow as one outline: its tail, the shaft's sides to the head's base, the head and its tip, no line between", () => {
  const shape = { shaft: 10, head: 26, width: 30, inset: 8 };
  // The same points as the arrow's shaft and head, joined: a round tail (the line's arrows), or a square one
  assert.equal(arrowPath([50, 50], [250, 50], shape, true),
               "M50,55 L216,55 L216,65 L242,50 L216,35 L216,45 L50,45 A5 5 0 0 0 50,55 Z");
  assert.equal(arrowPath([50, 50], [250, 50], shape), "M50,55 L216,55 L216,65 L242,50 L216,35 L216,45 L50,45 Z");
  // Pointing down: the head's corners either side of the shaft
  assert.equal(arrowPath([50, 50], [50, 250], shape), "M45,50 L45,216 L35,216 L50,242 L65,216 L55,216 L55,50 Z");
});

test("a line's numbers: a disc as wide as a rank's badge, side by side along the square's top edge", () => {
  // A rank's badge is 20 by 17 in a square of 100, with a number 13 high (ReviewBoard.svelte)
  assert.deepEqual(NUMBER_DISC, { radius: 10, text: 13 });
  assert.deepEqual([0, 1, 2, 3].map(slotPlace), [[13, 13], [37, 13], [61, 13], [13, 37]]);
  // The third disc ends before the first rank's badge at the top right corner, which starts at 75
  assert.ok(slotPlace(2)[0] + NUMBER_DISC.radius < 75);
});

test("a note's arrow has Lichess's proportions: a head 3 shafts long and 4 shafts wide", () => {
  assert.equal(NOTE_ARROW.head, 3 * NOTE_ARROW.shaft);
  assert.equal(NOTE_ARROW.width, 4 * NOTE_ARROW.shaft);
  // Between two squares side by side, the shaft still shows between the head and the square where it starts
  const base = Number(arrowPath([50, 50], [150, 50], NOTE_ARROW).match(/^M[\d.]+,[\d.]+ L([\d.]+),/)![1]);
  assert.ok(base - 50 >= 30, `the shaft ends at ${base}`);
});

test("a line's arrow reads at a phone's width: its head at least 3 shafts wide", () => {
  assert.ok(LINE_ARROW.shaft >= 12);
  assert.ok(LINE_ARROW.width >= 3 * LINE_ARROW.shaft);
  assert.ok(LINE_ARROW.head >= 36);
});

test("a stack move's symbol in the move list: one outline round a shaft and a head 4 shafts wide", () => {
  // In a box of 60 (MoveShape.svelte), pointing up: the tail at the bottom, the tip at the top
  assert.deepEqual(SYMBOL_ARROW, { shaft: 10, head: 26, width: 40, length: 54 });
  assert.equal(symbolArrow(), "-5,27 5,27 5,-1 20,-1 0,-27 -20,-1 -5,-1");
  // The head: 4 shafts wide and about half the symbol's length (it was 32 wide on a shaft of 12, and 20 of 50 long)
  assert.equal(SYMBOL_ARROW.width, 4 * SYMBOL_ARROW.shaft);
  assert.ok(SYMBOL_ARROW.head / SYMBOL_ARROW.length >= 0.45);
});

test("the ranks: at the square where each move ends, side by side on one square", () => {
  const c = [{ move: "a1", rank: 1 }, { move: "b2", rank: 2 }, { move: "a2-", rank: 3 }];
  assert.deepEqual(rankPlaces(5, c, false, null).map(r => [r.move, r.end, r.slot]),
                   [["a1", 0, 0], ["b2", 6, 0], ["a2-", 0, 1]]);
});

test("while a line shows, the rank pointed at stays in its place, so that the pointer can leave it", () => {
  const c = [{ move: "a1", rank: 1 }, { move: "b2", rank: 2 }, { move: "a2-", rank: 3 }];
  assert.deepEqual(rankPlaces(5, c, true, "a2-").map(r => [r.move, r.end, r.slot]), [["a2-", 0, 1]]);
  assert.deepEqual(rankPlaces(5, c, true, null), []);
});
