// Checks where the board draws the edits of a line (boardLine.ts): each edit's cell and its old place, in the hands after
// the line's last move drawn. The random lines follow each cell of a hand by an identity, with a count of frames that
// does not use the board's own step through an edit (position.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LineMove } from "@abstractclass/review/game.ts";
import { hexKey, type Hex } from "../board/hex.ts";
import { cellKey } from "../board/input.ts";
import type { Blueprint, BlueprintNumber, Hand, HandHex, Kind, Player } from "../board/position.ts";
import { parseMove } from "../game/notation.ts";
import type { Blueprints } from "./blueprints.ts";
import { boardLine } from "./boardLine.ts";

const TOUCHING: Hex[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const KINDS: Kind[] = ["plain", "star", "wall"];
const plus = (a: Hex, b: Hex): Hex => [a[0] + b[0], a[1] + b[1]], minus = (a: Hex, b: Hex): Hex => [a[0] - b[0], a[1] - b[1]];

/** A cell of a hand, which keeps its identity: its blueprint (0 to 2) and its hex on a plane that never moves. */
interface Tracked { kind: Kind; blueprint: number; hex: Hex }
/** A player's hand on that plane: its cells, and the plane's hex of each blueprint's 0,0. A blueprint with no cell keeps
 *  the last one. */
class TrackedHand {
  cells: Tracked[] = [];
  origins: Hex[] = [[0, 0], [0, 0], [0, 0]];
  constructor(hand: Hand) {
    hand.forEach((b, blueprint) => Object.entries(b).forEach(([key, kind]) =>
      this.cells.push({ kind, blueprint, hex: key.split(",").map(Number) as unknown as Hex })));
  }
  of(blueprint: number) { return this.cells.filter(c => c.blueprint === blueprint); }
  at(blueprint: number, hex: Hex) { return this.of(blueprint).find(c => hexKey(c.hex) === hexKey(hex)); }
  shown(blueprint: number, hex: Hex): HandHex {
    return { blueprint: (blueprint + 1) as BlueprintNumber, hex: minus(hex, this.origins[blueprint]) };
  }
  move(cell: Tracked, blueprint: number, hex: Hex) {
    [cell.blueprint, cell.hex] = [blueprint, hex];
    this.origins = this.origins.map((o, b) => this.of(b).map(c => c.hex).toSorted((x, y) => x[1] - y[1] || x[0] - y[0])[0] ?? o);
  }
  hand(): Hand {
    return [0, 1, 2].map((b): Blueprint => Object.fromEntries(this.of(b).map(c => [hexKey(this.shown(b, c.hex).hex), c.kind]))) as unknown as Hand;
  }
}

/** A line of the moves `names`, "player name" each ("0 1:0,1>2:-1,0"), played from `hands`, with where each edit
 *  belongs after the first k moves (`places[k - 1]`), as "old place>new place". */
function played(names: string[], hands: readonly [Hand, Hand]) {
  const both = hands.map(h => new TrackedHand(h));
  const edits: { n: number; player: Player; blueprint: number; from: Hex; cell: Tracked }[] = [];
  const line: LineMove<Blueprints>[] = [], places: string[][] = [];
  names.forEach((name, n) => {
    const player = Number(name[0]) as Player, move = parseMove(name.slice(2)), hand = both[player];
    if (move.kind === "edit") {
      const [f, t] = [move.from, move.to], from = plus([f.q, f.r], hand.origins[f.blueprint - 1]);
      const cell = hand.at(f.blueprint - 1, from);
      assert(cell, `${name}: the hand has the cell`);
      const to = plus([t.q, t.r], hand.origins[t.blueprint - 1]);
      edits.push({ n, player, blueprint: f.blueprint - 1, from, cell });
      hand.move(cell, t.blueprint - 1, to);
    }
    line.push({ move, player, step: { footprint: [], captured: {}, points: 0, stars: [0, 0], blueprints: [both[0].hand(), both[1].hand()] } });
    places.push(edits.map(e => {
      const h = both[e.player], from = h.shown(e.blueprint, e.from), to = h.shown(e.cell.blueprint, e.cell.hex);
      return `${e.n + 1}: ${cellKey(from.blueprint, from.hex)}>${cellKey(to.blueprint, to.hex)}`;
    }));
  });
  return { line, places };
}
/** Where the board draws a line's edits, in the same words. */
const drawn = (line: LineMove<Blueprints>[], hands: readonly [Hand, Hand]) => boardLine(line, hands).flatMap(({ move: m }, k) =>
  (m.type === "edit" ? [`${k + 1}: ${cellKey(m.from.blueprint, m.from.hex)}>${cellKey(m.to.blueprint, m.to.hex)}`] : []));

const HAND: Hand = [{ "0,0": "star", "1,0": "plain", "0,1": "wall" }, { "0,0": "wall", "1,0": "plain" }, {}];
const HANDS: [Hand, Hand] = [HAND, HAND];

test("a later edit that puts a cell before a blueprint's anchor cell moves the earlier edit's number there", () => {
  const { line } = played(["0 1:1,0>2:0,1", "0 1:0,1>2:0,-1"], HANDS);
  assert.deepEqual(drawn(line, HANDS), ["1: 1:1,0>2:0,2", "2: 1:0,1>2:0,0"]);
  // Up to the first move, the hand is the one after that move
  assert.deepEqual(drawn(line.slice(0, 1), HANDS), ["1: 1:1,0>2:0,1"]);
});

test("a later edit that takes a blueprint's anchor cell moves the earlier edit's old place", () => {
  const { line } = played(["0 1:1,0>2:0,1", "0 1:0,0>2:2,0"], HANDS);
  assert.deepEqual(drawn(line, HANDS)[0], "1: 1:1,-1>2:0,1");
});

test("a cell that the line moves twice has both edits' new place", () => {
  const { line } = played(["0 1:1,0>2:0,1", "1 1@5,5", "0 2:0,1>3:0,0"], HANDS);
  assert.deepEqual(drawn(line, HANDS), ["1: 1:1,0>3:0,0", "3: 2:0,1>3:0,0"]);
});

test("one player's edits do not move the other's", () => {
  // Each player's second edit moves the frame of its own blueprint 2
  const { line } = played(["0 1:1,0>2:0,1", "1 1:1,0>2:2,0", "1 1:0,1>2:0,-1", "0 1:0,1>1:-1,1"], HANDS);
  assert.deepEqual(drawn(line, HANDS), ["1: 1:1,0>2:0,1", "2: 1:1,0>2:2,1", "3: 1:0,1>2:0,0", "4: 1:0,1>1:-1,1"]);
});

test("a move that the rules have not played yet stays in the frames of the hands shown, and moves no other", () => {
  const { line } = played(["0 1:1,0>2:0,1", "0 1:0,1>2:0,-1"], HANDS);
  const waits = [line[0], { ...line[1], step: undefined }];
  assert.deepEqual(drawn(waits, HANDS), ["1: 1:1,0>2:0,1", "2: 1:0,1>2:0,-1"]);
  assert.equal(boardLine(waits, HANDS)[1].hands, undefined);
});

/** Random numbers from a seed (mulberry32), the same for each run. */
const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test("on random lines of both players, each edit is where its cell and its old place are, at each length", () => {
  const random = seeded(17), int = (n: number) => Math.floor(random() * n);
  let again = 0, emptied = 0, shifted = 0;
  for (let n = 0; n < 600; n++) {
    // Connected blueprints of 0 to 4 cells, in their frames: made on the plane, then shown
    const hands = [0, 1].map(() => {
      const made = new TrackedHand([{}, {}, {}]);
      for (let b = 0; b < 3; b++) for (let k = int(5); k > 0; k--) {
        const beside = made.of(b), hex = beside.length ? plus(beside[int(beside.length)].hex, TOUCHING[int(6)]) : [0, 0] as Hex;
        if (made.at(b, hex)) continue;
        const cell = { kind: KINDS[int(3)], blueprint: b, hex };
        made.cells.push(cell);
        made.move(cell, b, hex);
      }
      return made.hand();
    }) as unknown as [Hand, Hand];
    // Two to six edits, one or two a turn as the turns go, with a placement at times
    const now = hands.map(h => new TrackedHand(h)), names: string[] = [], last: (Tracked | null)[] = [null, null];
    for (let k = 1, edits = 2 + int(5); edits > 0 && k < 16; k++) {
      const player = ((k >> 1) & 1) as Player, hand = now[player];
      if (!int(6)) { names.push(`${player} 1@${int(9)},${int(9)}`); continue; }
      if (!hand.cells.length) continue;
      const cell = last[player] && !int(4) ? last[player] : hand.cells[int(hand.cells.length)];
      const from = hand.shown(cell.blueprint, cell.hex), b = int(3), others = hand.of(b).filter(c => c !== cell);
      const to = others.length ? plus(others[int(others.length)].hex, TOUCHING[int(6)]) : hand.origins[b];
      if (hand.at(b, to)) continue; // a cell is there
      names.push(`${player} ${cellKey(from.blueprint, from.hex)}>${cellKey(...Object.values(hand.shown(b, to)) as [BlueprintNumber, Hex])}`);
      const origins = `${hand.origins}`, was = cell.blueprint;
      if (last[player] === cell) again++;
      hand.move(cell, b, to);
      if (!hand.of(was).length) emptied++;
      if (last[player] && `${hand.origins}` !== origins) shifted++;
      last[player] = cell;
      edits--;
    }
    const { line, places } = played(names, hands);
    places.forEach((expected, k) => assert.deepEqual(drawn(line.slice(0, k + 1), hands), expected, `line ${n}, ${names.slice(0, k + 1).join(" ")}`));
  }
  assert(again > 100 && emptied > 50 && shifted > 200, `the lines have the cases: ${again}, ${emptied}, ${shifted}`);
});
