// The marks of a turn's two edits in the hand (Hand.svelte, HandMarks): two of them can have one address, so no list of
// marks takes a cell's address as its key. Svelte stops the page at two entries of a list with one key
// (each_key_duplicate), and only in a browser: tests/cyanotype-hand-labels.spec.ts steps through the position.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardMove } from "./described.ts";
import { cellKey } from "./input.ts";
import { editHand, type BoardMove, type Hand } from "./position.ts";

const data = JSON.parse(readFileSync(new URL("./fixtures.json", import.meta.url), "utf8")) as
  { fixtures: { name: string; position: { blueprints: [Hand, Hand] } }[] };
const START = data.fixtures.find(f => f.name === "The start")!.position.blueprints[1];

/** The edits `names` of one turn from Red's hand at the start, each as the board draws a move played. */
function turnOf(names: string[]): Extract<BoardMove, { type: "edit" }>[] {
  let hand: Hand = START;
  return names.map(move => {
    const blueprints: [Hand, Hand] = [START, hand];
    const step = { move, player: 1, footprint: [], captured: {}, points: 0, blueprints } as const;
    const asNamed = boardMove({ ...step, footprint: [] }, blueprints, "before");
    const drawn = boardMove({ ...step, footprint: [] }, blueprints, "after");
    assert(asNamed.type === "edit" && drawn.type === "edit");
    hand = editHand(hand, asNamed.from, asNamed.to).hand as unknown as Hand;
    return drawn;
  });
}

test("two edits of one turn can have one address: each cell is its blueprint's anchor right after its own edit", () => {
  // Turn 2 of review/fixtures/stampduty-twin-turn.txt: two cells, each put before blueprint 2's anchor cell
  const turn = turnOf(["1:0,1>2:-1,0", "1:-1,2>2:3,-1"]);
  assert.deepEqual(turn.map(m => cellKey(m.to.blueprint, m.to.hex)), ["2:0,0", "2:0,0"]);
});

test("no list of the hand's marks takes a cell's address as its key", () => {
  const hand = readFileSync(new URL("./Hand.svelte", import.meta.url), "utf8");
  const lists = [...hand.matchAll(/\{#each ([^}]*\bmarks\.[^}]*)\}/g)].map(m => m[1]);
  assert(lists.some(l => l.startsWith("marks.labels ")));
  assert.deepEqual(lists.filter(l => /cellKey|hexKey|\.hex\b/.test(l)), []);
});
