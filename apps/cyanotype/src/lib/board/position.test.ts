// Checks a hand's edit (position.ts, editHand): the hand after it, each blueprint back in its own frame, and the anchor
// cells by which the blueprints moved, which the review's frames "after" take (described.ts, editAfter). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorOf, hexKey, parseHex, type Hex } from "./hex.ts";
import { editHand, type Blueprint, type BlueprintNumber, type Hand, type HandHex, type Kind } from "./position.ts";

/** The same cells, moved by `d`. */
const moved = (b: Blueprint, [dq, dr]: Hex): Blueprint => Object.fromEntries(Object.entries(b)
  .map(([key, kind]) => { const [q, r] = parseHex(key); return [hexKey([q + dq, r + dr]), kind]; }));

/** The hand with the edit made in the frames before it, and no blueprint moved back to its frame. */
function editedInPlace(hand: Hand, from: HandHex, to: HandHex): Blueprint[] {
  const next = hand.map(b => ({ ...b })), kind = next[from.blueprint - 1][hexKey(from.hex)];
  delete next[from.blueprint - 1][hexKey(from.hex)];
  next[to.blueprint - 1][hexKey(to.hex)] = kind;
  return next;
}

const STAR_RING: Hand = [{ "0,0": "plain", "-1,1": "star", "1,0": "wall" }, { "0,0": "star" }, {}];

test("a cell moves within its blueprint, which then goes back to its frame by its new anchor cell", () => {
  // The anchor cell 0,0 moves below the others: the cell at 1,0 is then the anchor cell
  const { hand, anchors } = editHand(STAR_RING, { blueprint: 1, hex: [0, 0] }, { blueprint: 1, hex: [0, 2] });
  assert.deepEqual(anchors, [[1, 0], [0, 0], [0, 0]]);
  assert.deepEqual(hand, [{ "0,0": "wall", "-2,1": "star", "-1,2": "plain" }, { "0,0": "star" }, {}]);
});

test("a cell goes to another blueprint, and an empty blueprint takes it as its anchor cell", () => {
  const { hand, anchors } = editHand(STAR_RING, { blueprint: 1, hex: [-1, 1] }, { blueprint: 3, hex: [2, -1] });
  assert.deepEqual(anchors, [[0, 0], [0, 0], [2, -1]]);
  assert.deepEqual(hand, [{ "0,0": "plain", "1,0": "wall" }, { "0,0": "star" }, { "0,0": "star" }]);
});

test("no cell at the first hex: no hand, and the anchor cells as if the second hex had a cell", () => {
  const { hand, anchors } = editHand(STAR_RING, { blueprint: 2, hex: [3, 3] }, { blueprint: 2, hex: [0, -1] });
  assert.equal(hand, null);
  assert.deepEqual(anchors, [[0, 0], [0, -1], [0, 0]]);
});

/** Random numbers from a seed (mulberry32), the same for each run. */
const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test("on random hands, each blueprint after the edit is in its frame, and its anchor moves it back to the edit", () => {
  const random = seeded(8), int = (n: number) => Math.floor(random() * n);
  const KINDS: Kind[] = ["plain", "star", "wall"];
  const hexIn = (): Hex => [int(7) - 3, int(7) - 3];
  const pick = () => (1 + int(3)) as BlueprintNumber;
  const blueprint = (): Blueprint => {
    const b: Blueprint = Object.fromEntries(Array.from({ length: int(6) }, () => [hexKey(hexIn()), KINDS[int(3)]]));
    const [aq, ar] = anchorOf(Object.keys(b).map(parseHex)) ?? [0, 0];
    return moved(b, [-aq, -ar]);
  };
  for (let n = 0; n < 2000; n++) {
    const hand: Hand = [blueprint(), blueprint(), blueprint()];
    const number = pick(), cells = Object.keys(hand[number - 1]);
    // Most edits start from a cell of the hand, some from a hex with no cell, and some go back to the same hex
    const from: HandHex = { blueprint: number, hex: cells.length && int(8) ? parseHex(cells[int(cells.length)]) : hexIn() };
    const to: HandHex = int(10) ? { blueprint: pick(), hex: hexIn() } : from;
    const { hand: after, anchors } = editHand(hand, from, to);
    if (!hand[from.blueprint - 1][hexKey(from.hex)]) { assert.equal(after, null); continue; }
    assert.ok(after);
    const edited = editedInPlace(hand, from, to);
    after.forEach((b, i) => {
      const keys = Object.keys(b);
      if (keys.length) assert.deepEqual(anchorOf(keys.map(parseHex)), [0, 0], `blueprint ${i + 1} of hand ${n}`);
      assert.deepEqual(moved(b, anchors[i]), edited[i], `blueprint ${i + 1} of hand ${n}`);
    });
  }
});
