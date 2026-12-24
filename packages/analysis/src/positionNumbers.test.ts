// Checks that a position's number is its moves', and that a line keeps each of its moves once. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PositionNumbers } from "./positionNumbers.ts";

const lineOf = (plies: number) => Array.from({ length: plies }, (_, i) => `m${i}`);
const positionsOf = (moves: string[]) => Array.from({ length: moves.length + 1 }, (_, i) => moves.slice(0, i));

test("a line of N plies keeps N moves, from each of its positions, in any order and again", () => {
  const numbers = new PositionNumbers(), positions = positionsOf(lineOf(500));
  const first = positions.map(p => numbers.of(p));
  assert.equal(numbers.size, 500);
  assert.equal(new Set(first).size, 501);
  assert.deepEqual(positions.map(p => numbers.of([...p])), first);
  assert.deepEqual(positions.toReversed().map(p => numbers.of(p)), first.toReversed());
  assert.equal(numbers.size, 500);
});

test("a line first asked for at its end or its middle numbers the positions before it too", () => {
  const numbers = new PositionNumbers(), positions = positionsOf(lineOf(6));
  const middle = numbers.of(positions[3]), end = numbers.of(positions[6]);
  assert.equal(numbers.size, 6);
  assert.equal(numbers.of(positions[3]), middle);
  assert.equal(numbers.of(positions[6]), end);
  assert.equal(new Set(positions.map(p => numbers.of(p))).size, 7);
});

test("two lines keep their common start once, and part after it", () => {
  const numbers = new PositionNumbers();
  const one = numbers.of(["a1", "b2", "c3", "d4"]), two = numbers.of(["a1", "b2", "e5", "d4"]);
  assert.notEqual(one, two);
  assert.equal(numbers.size, 6);
  assert.equal(numbers.of(["a1", "b2", "c3", "d4"]), one);
});

test("the same moves in another order are another position, and so is a start's word", () => {
  const numbers = new PositionNumbers();
  const all = [[], ["a1"], ["b2"], ["a1", "b2"], ["b2", "a1"], ["@x5", "a1"], ["@x5", "komi=2", "a1"]].map(p => numbers.of(p));
  assert.equal(new Set(all).size, all.length);
  assert.equal(all[0], 0);
});
