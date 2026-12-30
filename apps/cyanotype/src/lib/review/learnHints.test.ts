// Checks Cyanotype's hints of learning from mistakes (learnHints.ts, Hedge School's design 35, item 7): the kind of a
// move in words, the place where a move starts in the hand that the board shows, and the game's turn as the board
// draws it at its start. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Hand, HandHex } from "../board/position.ts";
import { hexKey } from "../board/hex.ts";
import { afterKey, blueprints, handAfter, type Position } from "./blueprints.ts";
import type { Move } from "../game/notation.ts";
import { hexAtStart, kindOf, startOf, turnAtStart } from "./learnHints.ts";
import { positionAt } from "./testing/position.ts";

// Blueprint 1 is a star with a plain cell beside it. Moving the star over the plain cell (STAR) makes the star the anchor
// again, so the plain cell goes from 1,0 to -1,1 in the frame after it.
const HAND: Hand = [{ "0,0": "star", "1,0": "plain" }, { "0,0": "plain", "1,0": "plain", "0,1": "wall" }, { "0,0": "plain" }];
const AT = positionAt({ count: 1, blueprints: [[{}, {}, {}], HAND] }); // Red to move
const move = (name: string): Move => blueprints.parseMove(name);
const STAR = move("1:0,0>1:2,-1"), PLACE = move("2@3,-1");
/** The position with the player's hand after the moves. */
const after = (...moves: Move[]): Position => ({ ...AT, blueprints: [AT.blueprints[0], moves.reduce(
  (h, m) => (m.kind === "edit" ? handAfter(h, m) as unknown as Hand : h), HAND)] });
const cell = (blueprint: 1 | 2 | 3, q: number, r: number) => ({ hand: { player: 1, blueprint, hex: [q, r] }, hex: [q, r] });
const at = (h: HandHex) => `${h.blueprint}:${hexKey(h.hex)}`;

test("the first hint names the kind of the move and its blueprint", () => {
  assert.deepEqual(kindOf(PLACE), { noun: "a placement of blueprint 2" });
  assert.deepEqual(kindOf(move("2:1,0>1:0,-1")), { noun: "an edit that takes a cell from blueprint 2", short: "an edit from blueprint 2" });
});

test("a placement starts at its anchor hex, and an edit at the cell that it takes", () => {
  assert.deepEqual(startOf(PLACE, AT, [], AT), { place: { hand: null, hex: [3, -1] }, name: "3,-1" });
  assert.deepEqual(startOf(move("2:1,0>1:0,-1"), AT, [], AT), { place: cell(2, 1, 0), name: "2:1,0" });
  assert.deepEqual(startOf(move("2:1,0>1:0,-1"), AT, [PLACE], AT).place, cell(2, 1, 0), "a placement leaves the hand as it is");
});

test("the turn's second edit starts at its cell in the hand that the board shows", () => {
  const plain = move("1:-1,1>2:0,-1"), star = move("1:0,0>2:0,-1");
  assert.notEqual(afterKey(STAR, AT), "", "the hand has the cell");
  // At the turn's start, the plain cell is at 1,0, and the star has not moved yet
  assert.deepEqual(startOf(plain, AT, [STAR], AT), { place: cell(1, 1, 0), name: "1:1,0" });
  assert.deepEqual(startOf(star, AT, [STAR], AT).place, cell(1, 0, 0));
  // After the first edit, both are at the hexes that the move names
  assert.deepEqual(startOf(plain, AT, [STAR], after(STAR)), { place: cell(1, -1, 1), name: "1:-1,1" });
  // Another first edit gives another hand, which does not have the place
  assert.equal(startOf(plain, AT, [STAR], after(move("1:0,0>2:0,-1"))).place, null);
});

test("the game's turn is drawn from the hands at its start", () => {
  const hands = AT.blueprints;
  const [first, second] = turnAtStart([STAR, move("1:-1,1>1:-1,0")], 1, hands);
  assert.ok(first.type === "edit" && second.type === "edit");
  assert.deepEqual([first.player, first.kind, at(first.from), at(first.to)], [1, "star", "1:0,0", "1:2,-1"]);
  assert.deepEqual([second.kind, at(second.from), at(second.to)], ["plain", "1:1,0", "1:1,-1"]);
  // A placement after an edit fills the hexes of the edited blueprint
  const [, placed] = turnAtStart([STAR, move("1@5,5")], 1, hands);
  assert.ok(placed.type === "place");
  assert.deepEqual(placed.footprint.map(c => `${hexKey(c.hex)} ${c.kind}`).sort(), ["4,6 plain", "5,5 star"]);
});

test("a click on the hand after a line's edits begins at the cell's place in the hand before them", () => {
  const spot = (q: number, r: number): HandHex => ({ blueprint: 1, hex: [q, r] });
  // After STAR, the star is at 0,0 and the plain cell at -1,1: before it, the star was at 0,0 and the plain cell at 1,0
  assert.equal(at(hexAtStart(spot(-1, 1), HAND, [STAR])), "1:1,0");
  assert.equal(at(hexAtStart(spot(0, 0), HAND, [STAR])), "1:0,0");
  assert.equal(at(hexAtStart(spot(1, 0), HAND, [PLACE])), "1:1,0", "a placement leaves the hand as it is");
});
