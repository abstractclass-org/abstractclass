// Checks a hand's edit (position.ts, editHand): the hand after it, each blueprint back in its own frame, and the anchor
// cells by which the blueprints moved, which the review's frames "after" take (described.ts, editAfter). Checks where the
// earlier edits of a turn are in the hand after it (turnInHands). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorOf, hexKey, parseHex, type Hex } from "./hex.ts";
import { editHand, turnInHands, type Blueprint, type BlueprintNumber, type BoardMove, type Hand, type HandHex, type Kind }
  from "./position.ts";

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

test("on random turns, an earlier edit's cell and its old place are where they are in the hand after the turn", () => {
  const random = seeded(33), int = (n: number) => Math.floor(random() * n);
  const KINDS: Kind[] = ["plain", "star", "wall"];
  const minus = (h: Hex, d: Hex): Hex => [h[0] - d[0], h[1] - d[1]], plus = (h: Hex, d: Hex): Hex => [h[0] + d[0], h[1] + d[1]];
  let again = 0;
  for (let n = 0; n < 2000; n++) {
    // The hands in fixed coordinates: no blueprint goes back to its frame, and each keeps its anchor cell's hex apart
    let hand: Hand = [0, 1, 2].map(() => {
      const hexes: Hex[] = Array.from({ length: int(5) }, () => [int(5) - 2, int(5) - 2]);
      const [aq, ar] = anchorOf(hexes) ?? [0, 0];
      return Object.fromEntries(hexes.map(h => [hexKey(minus(h, [aq, ar])), KINDS[int(3)]]));
    }) as unknown as Hand;
    const origin: Hex[] = [[0, 0], [0, 0], [0, 0]];
    const moves: { drawn: BoardMove & { type: "edit" }; from: HandHex; cell: { at: HandHex } }[] = [];
    const cells: { at: HandHex }[] = [];
    const fixed = (h: HandHex): HandHex => ({ ...h, hex: plus(h.hex, origin[h.blueprint - 1]) });
    const shown = (h: HandHex): HandHex => ({ ...h, hex: minus(h.hex, origin[h.blueprint - 1]) });
    for (let k = 0; k < 3; k++) {
      const all = hand.flatMap((b, i) => Object.keys(b).map((key): HandHex => ({ blueprint: (i + 1) as BlueprintNumber, hex: parseHex(key) })));
      if (!all.length) break;
      const lastTo = moves.length && int(3) === 0 ? shown(moves[moves.length - 1].cell.at) : null; // the same cell again
      const from = lastTo ?? all[int(all.length)], number = (1 + int(3)) as BlueprintNumber;
      const empty = !Object.keys(hand[number - 1]).length;
      const to: HandHex = { blueprint: number, hex: empty ? [0, 0] : [int(7) - 3, int(7) - 3] };
      if (hand[number - 1][hexKey(to.hex)]) continue; // a cell is there
      const kind = hand[from.blueprint - 1][hexKey(from.hex)], { hand: next, anchors } = editHand(hand, from, to);
      assert.ok(next);
      const fromFixed = fixed(from), toFixed = fixed(to);
      let cell = cells.find(c => c.at.blueprint === from.blueprint && hexKey(c.at.hex) === hexKey(fromFixed.hex));
      if (cell) { cell.at = toFixed; again++; } else cells.push((cell = { at: toFixed }));
      anchors.forEach((a, i) => { origin[i] = plus(origin[i], a); });
      hand = next as unknown as Hand;
      moves.push({ drawn: { type: "edit", player: 0, kind, from: shown(fromFixed), to: shown(toFixed) }, from: fromFixed, cell });
    }
    if (moves.length < 2) continue;
    const before = moves.slice(0, -1);
    const got = turnInHands(before.map(m => m.drawn), moves[moves.length - 1].drawn, [hand, [{}, {}, {}]]);
    assert.deepEqual(got, before.map(m => ({ ...m.drawn, from: shown(m.from), to: shown(m.cell.at) })), `turn ${n}`);
  }
  assert(again > 100, `${again} edits move a cell again`);
});
