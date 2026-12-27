// The marks of a turn's two edits in the hand (Hand.svelte, HandMarks). The board draws the first edit where its cell is
// in the hand after both (position.ts, turnInHands). Two marks can still have one address, as the second edit can move
// the first one's cell again, so no list of marks takes a cell's address as its key. Svelte stops the page at two
// entries of a list with one key (each_key_duplicate), and only in a browser: tests/cyanotype-hand-labels.spec.ts steps
// through the position.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "@abstractclass/analysis/testing/svelteComponents.ts";
import { render } from "svelte/server";
import { boardMove } from "./described.ts";
import { cellKey } from "./input.ts";
import { editHand, turnInHands, type BoardMove, type Hand } from "./position.ts";
import type { HandMarks } from "./Hand.svelte";

const { default: HandView, blueprintBoxes, fitUnit } = await import("./Hand.svelte");

const data = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8")) as
  { fixtures: { name: string; position: { blueprints: [Hand, Hand] } }[] };
const START = data.fixtures.find(f => f.name === "The start")!.position.blueprints[1];

type Edit = Extract<BoardMove, { type: "edit" }>;
/** The edits `names` of one turn of Red's from `hand`, each as the board draws a move played, and the hand after them. */
function turnOf(names: string[], hand: Hand = START): { turn: Edit[]; after: Hand } {
  const turn = names.map(move => {
    const blueprints: [Hand, Hand] = [START, hand];
    const step = { move, player: 1, footprint: [], captured: {}, points: 0, blueprints } as const;
    const asNamed = boardMove({ ...step, footprint: [] }, blueprints, "before");
    const drawn = boardMove({ ...step, footprint: [] }, blueprints, "after");
    assert(asNamed.type === "edit" && drawn.type === "edit");
    hand = editHand(hand, asNamed.from, asNamed.to).hand as unknown as Hand;
    return drawn;
  });
  return { turn, after: hand };
}
const place = (h: Edit["to"]) => cellKey(h.blueprint, h.hex);
/** The first edit of a turn of two, as "old place>new place": as it was drawn right after it, and in the hand after both. */
function firstOf(names: string[], hand?: Hand): { was: string; now: string } {
  const { turn: [first, last], after } = turnOf(names, hand);
  const [now] = turnInHands([first], last, [START, after]);
  assert(now.type === "edit" && now.kind === first.kind);
  // The cell drawn is the cell that moved: the hand has its kind there
  assert.equal(after[now.to.blueprint - 1][`${now.to.hex}`], first.kind);
  return { was: `${place(first.from)}>${place(first.to)}`, now: `${place(now.from)}>${place(now.to)}` };
}
/** A hand whose cells tell each other apart by their kinds. */
const HAND: Hand = [{ "0,0": "star", "1,0": "plain", "0,1": "wall" }, { "0,0": "wall", "1,0": "plain" }, {}];

/** Turn 2 of review/fixtures/stampduty-twin-turn.txt: two cells, each put before blueprint 2's anchor cell. */
const TWIN = ["1:0,1>2:-1,0", "1:-1,2>2:3,-1"];

test("two edits of one turn can have one address: each cell is its blueprint's anchor right after its own edit", () => {
  const { turn } = turnOf(TWIN);
  assert.deepEqual(turn.map(m => place(m.to)), ["2:0,0", "2:0,0"]);
});

test("in the hand after the turn, the first of those two cells is at another hex than the second", () => {
  assert.deepEqual(firstOf(TWIN), { was: "1:0,1>2:0,0", now: "1:0,1>2:-3,1" });
});

test("a later edit that puts a cell before a blueprint's anchor cell moves the earlier edit's hexes there", () => {
  assert.deepEqual(firstOf(["1:1,0>2:0,1", "1:0,1>2:0,-1"], HAND), { was: "1:1,0>2:0,1", now: "1:1,0>2:0,2" });
});

test("a later edit that takes a blueprint's anchor cell moves the earlier edit's old place there", () => {
  // The star goes from blueprint 1, whose anchor cell is then the wall, from 0,1
  assert.deepEqual(firstOf(["1:1,0>2:0,1", "1:0,0>2:2,0"], HAND), { was: "1:1,0>2:0,1", now: "1:1,-1>2:0,1" });
});

test("a later edit that moves the same cell again takes the earlier edit's new place with it", () => {
  assert.deepEqual(firstOf(["1:1,0>2:0,1", "2:0,1>2:2,0"], HAND), { was: "1:1,0>2:0,1", now: "1:1,0>2:2,0" });
  // Also to another blueprint, which was empty
  assert.deepEqual(firstOf(["1:1,0>2:0,1", "2:0,1>3:0,0"], HAND), { was: "1:1,0>2:0,1", now: "1:1,0>3:0,0" });
});

test("an earlier edit stays where it is when the later move does not touch it", () => {
  assert.deepEqual(firstOf(["1:1,0>1:-1,1", "2:1,0>3:0,0"], HAND), { was: "1:1,0>1:-1,1", now: "1:1,0>1:-1,1" });
  const { turn: [edit], after } = turnOf(["1:1,0>2:0,1"], HAND);
  const placed: BoardMove = { type: "place", player: 1, blueprint: 1, at: [4, 4], footprint: [], captured: [] };
  assert.deepEqual(turnInHands([edit], placed, [START, after]), [edit], "a placement after it");
  assert.deepEqual(turnInHands([placed], edit, [START, after]), [placed], "a placement before it");
  assert.deepEqual(turnInHands([], edit, [START, after]), [], "a turn of one edit");
});

test("no list of the hand's marks takes a cell's address as its key", () => {
  const hand = readFileSync(new URL("./Hand.svelte", import.meta.url), "utf8");
  const lists = [...hand.matchAll(/\{#each (.*\bmarks\..*)\}$/gm)].map(m => m[1]);
  assert(lists.some(l => l.startsWith("marks.labels ")));
  assert.deepEqual(lists.filter(l => /cellKey|hexKey|\.hex\b/.test(l)), []);
});

test("an arrow's outline covers no blueprint's number and no rank chip", () => {
  // A candidate's arrow from blueprint 1 to blueprint 3, across blueprint 2's panel, and a chip on each blueprint
  const marks: HandMarks = {
    last: null, turn: [], line: [], labels: [], ghost: [], ring: null,
    candidates: [{ from: { blueprint: 1, hex: [0, 0] }, to: { blueprint: 3, hex: [0, -1] }, name: "1:0,0>3:0,-1", rank: 1 }],
    placed: ([1, 2, 3] as const).map(n => ({ blueprint: n, name: `${n}@0,0`, rank: n + 1 })),
  };
  const size = { width: 312, height: 100 }, boxes = blueprintBoxes(START, marks), unit = fitUnit(size, "row", boxes);
  const { body } = render(HandView, { props: { hand: START, player: 1, ...size, direction: "row", unit, boxes, marks } });
  // SVG paints in the order of the text, and each panel's own drawing is clipped to the panel
  const panels = body.split(/(?=<rect[^>]* class="panel)/).slice(1);
  assert.equal(panels.length, 3);
  for (const [i, panel] of panels.entries()) {
    const outline = panel.lastIndexOf('class="arrow-outline'), number = panel.indexOf('class="label');
    assert(outline >= 0 && outline < number, `blueprint ${i + 1}: its outline is under its number and its chips`);
  }
});
