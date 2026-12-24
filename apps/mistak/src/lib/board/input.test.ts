import { test } from "node:test";
import assert from "node:assert/strict";
import { positionOf } from "./position.ts";
import { squareOf } from "./squares.ts";
import { carriedOf, choosePiece, clickReserve, clickSquare, countKey, firstStatus, IDLE, inputStatus, legalOf, reserveChosen, shownOf, targetsOf,
         type Click, type InputRules, type InputState } from "./input.ts";

// The board's input (input.ts) on a hand-made position of 5x5: White's stack of 3 at c3 (White on top), Black's wall at
// b3 and Black's flat at d4, with White to move. The legal moves are a part of the real list, written by hand: the input
// only matches clicks against the list, so the list need not be complete.
const position = positionOf("x5/x3,2,x/x,2S,121,x2/x5/x5 1 10");
const LEGAL = ["a1", "Sa1", "Ca1", "b1", "Sb1", "c3>", "2c3>", "3c3>", "2c3>11", "3c3>12", "3c3>21",
               "c3+", "2c3+", "3c3+", "2c3+11", "3c3+21", "c3-", "2c3-", "3c3-", "3c3-12"];
const rules: InputRules = { position, legal: LEGAL };
const legal = legalOf(rules);
const sq = (name: string) => squareOf(5, name);

/** The steps in order from nothing begun: a square's name (a click), "key:", a count and a name (a count's key on that
 *  square), or a piece (its button). The last step's result. */
function steps(...all: string[]): Click {
  let click: Click = { state: IDLE, move: null };
  for (const step of all) {
    assert.equal(click.move, null, `a move was made before ${step}`);
    const [kind, a, b] = step.split(":");
    const next = kind === "key" ? countKey(click.state, rules, legal, sq(b), Number(a))
      : ["flat", "wall", "capstone"].includes(kind) ? choosePiece(click.state, legal, kind as "flat")
      : clickSquare(click.state, rules, legal, sq(kind));
    assert.ok(next, `${step} did nothing`);
    click = next;
  }
  return click;
}

test("a click on an empty square places a flat", () => {
  const flat = steps("a1");
  assert.equal(flat.move, "a1");
  assert.deepEqual(flat.state.placed, { at: sq("a1"), choices: legal.placements.get(sq("a1")), piece: "flat" });
});

test("the input takes no right click: a click has no button (the right button draws the notes)", () => {
  assert.equal(clickSquare.length, 4);
});

test("a click on the piece just placed changes it: flat, wall, capstone, and the flat again", () => {
  const changed = (from: InputState) => clickSquare(from, rules, legal, sq("a1"));
  const flat = steps("a1").state;
  assert.deepEqual(changed(flat), { state: { ...IDLE, placed: { ...flat.placed!, piece: "wall" } }, move: "Sa1",
                                    replaces: true });
  const wall = changed(flat).state;
  assert.equal(changed(wall).move, "Ca1");
  assert.equal(changed(changed(wall).state).move, "a1");
  // b1 has no capstone: the reserve has none left in this list
  assert.equal(clickSquare(steps("b1").state, rules, legal, sq("b1")).move, "Sb1");
  const b1 = (from: InputState) => clickSquare(from, rules, legal, sq("b1"));
  assert.equal(b1(b1(steps("b1").state).state).move, "b1");
  // Where only one piece is legal, as in the opening, the piece stays
  const opening: InputRules = { position: positionOf("x5/x5/x5/x5/x5 1 1"), legal: ["a1", "b1"] };
  const first = clickSquare(IDLE, opening, legalOf(opening), 0);
  assert.equal(first.move, "a1");
  const after: InputRules = { position: positionOf("x5/x5/x5/x5/2,x4 2 1"), legal: ["b1", "c1"] };
  assert.equal(clickSquare(first.state, after, legalOf(after), 0).move, null);
});

test("a piece chosen first goes on the next empty square clicked", () => {
  assert.equal(steps("wall", "b1").move, "Sb1");
  assert.equal(steps("capstone", "a1").move, "Ca1");
  assert.equal(steps("wall", "wall").state.chosen, null, "the same piece again unchooses it");
  assert.equal(steps("wall", "capstone").state.chosen, "capstone");
  // A piece that no empty square takes cannot be chosen
  const none: InputRules = { position, legal: ["a1", "b1"] };
  assert.equal(choosePiece(IDLE, legalOf(none), "capstone"), null);
});

test("a stack move: the click picks up the most, each click on a square of the path drops 1 piece", () => {
  const begun = steps("c3").state.begun;
  assert.deepEqual(begun, { from: sq("c3"), count: 3, counts: [3, 2, 1], direction: null, drops: [] });
  assert.deepEqual(targetsOf(begun, rules, legal).sort((a, b) => a - b), [sq("c2"), sq("d3"), sq("c4")]);
  const part = steps("c3", "d3");
  assert.equal(part.move, null);
  assert.equal(carriedOf(part.state.begun), 2);
  assert.deepEqual(targetsOf(part.state.begun, rules, legal), [sq("d3"), sq("e3")]);
  assert.equal(steps("c3", "d3", "d3", "d3").move, "3c3>");
  assert.equal(steps("c3", "d3", "d3", "e3").move, "3c3>21");
  assert.equal(steps("c3", "c4", "c4", "c5").move, "3c3+21");
});

test("where the pieces can go no farther, the rest drop at once", () => {
  // e3 is the edge: the last piece's click drops the rest there
  assert.equal(steps("c3", "d3", "e3").move, "3c3>12");
  // From c2 the list has no move on to c1 with 1 piece dropped on c2: the rest go to c1 at once
  assert.equal(steps("c3", "c2", "c1").move, "3c3-12");
  assert.equal(steps("c3", "c3", "d3", "e3").move, "2c3>11");
});

test("a click on the stack again carries one fewer piece", () => {
  assert.equal(steps("c3", "c3").state.begun?.count, 2);
  assert.equal(steps("c3", "c3", "c3", "d3").move, "c3>");
  assert.deepEqual(steps("c3", "c3", "c3", "c3").state, IDLE, "past the last count the move stops");
  // After a drop, the stack's square stops the move
  assert.deepEqual(steps("c3", "d3", "c3").state, IDLE);
});

test("clicks on one square of the path drop all the pieces there, one at a time", () => {
  assert.deepEqual(steps("c3", "d3", "d3").state.begun?.drops, [2]);
  assert.equal(steps("c3", "d3", "d3", "d3").move, "3c3>");
  assert.equal(steps("c3", "d3", "e3").move, "3c3>12");
});

test("the keys 1 to 8 pick up or drop that many pieces on the square pointed at", () => {
  assert.equal(steps("key:2:c3").state.begun?.count, 2);
  assert.equal(steps("key:8:c3").state.begun?.count, 3, "at most the most that a legal move carries");
  assert.equal(steps("key:2:c3", "key:2:c4").move, "2c3+");
  assert.equal(steps("c3", "key:2:d3", "e3").move, "3c3>21");
  assert.equal(steps("c3", "key:1:c3").state.begun?.count, 2, "on the stack before a drop, it puts pieces back");
  assert.equal(countKey(IDLE, rules, legal, sq("a1"), 2), null, "on an empty square, the key does nothing");
});

test("a capstone carried with other pieces flattens a wall: the others drop before it", () => {
  // White's stack of 3 at c3 with White's capstone on top, and Black's walls at b3 and e3
  const capped = positionOf("x5/x5/x,2S,121C,x,2S/x5/x5 1 10");
  const walls: InputRules = { position: capped, legal: ["c3<", "c3>", "2c3>", "3c3>", "2c3>11", "3c3>21"] };
  const smash = legalOf(walls);
  const begun = clickSquare(IDLE, walls, smash, sq("c3"));
  assert.equal(begun.state.begun?.count, 3);
  assert.equal(clickSquare(begun.state, walls, smash, sq("b3")).move, "c3<", "next to the stack, the others stay on it");
  const one = clickSquare(begun.state, walls, smash, sq("d3"));
  assert.deepEqual(one.state.begun?.drops, [1]);
  assert.equal(clickSquare(one.state, walls, smash, sq("e3")).move, "3c3>21");
  assert.deepEqual(targetsOf(one.state.begun, walls, smash), [sq("d3"), sq("e3")]);
  assert.deepEqual(shownOf({ from: sq("c3"), count: 2, counts: [3, 2, 1], direction: ">", drops: [1, 1] }, capped)
    .position.squares[sq("e3")], [{ player: 2, kind: "flat" }, { player: 1, kind: "capstone" }], "the wall is flattened");
});

test("the board shows the pieces dropped on their squares, and the carried pieces over theirs", () => {
  const start = shownOf(steps("c3").state.begun, position);
  assert.deepEqual(start.position.squares[sq("c3")], position.squares[sq("c3")]);
  assert.deepEqual(start.lifted, { at: sq("c3"), count: 3 });
  const part = shownOf(steps("c3", "d3").state.begun, position);
  assert.deepEqual(part.position.squares[sq("c3")], []);
  assert.deepEqual(part.position.squares[sq("d3")], position.squares[sq("c3")]);
  assert.deepEqual(part.lifted, { at: sq("d3"), count: 2 });
  assert.deepEqual(shownOf(null, position), { position, lifted: null });
});

test("a click that matches no legal move is refused, and says why", () => {
  const view = (state: InputState) => inputStatus({ rules, legal, pending: state.begun, refused: state.refused,
                                                    chosen: state.chosen, placed: state.placed, touch: false }, 0);
  const wall = steps("b3").state;
  assert.deepEqual(wall, { ...IDLE, refused: "opponent" });
  assert.equal(view(wall), "Black's piece is on top of this stack. Click an empty square to place a flat, or click a "
    + "stack with White's piece on top to move it.");
  const nothing = steps("e5").state;
  assert.deepEqual(nothing, { ...IDLE, refused: "nothing" });
  assert.match(view(nothing)!, /^No move starts on this square\. /);
  // With a piece chosen, the refusal names that piece: the next empty square takes it
  assert.match(view(steps("wall", "b3").state)!, / Click an empty square to place a wall, or click a stack /);
  // A square off the path: the move stays, and the page says why
  const off = steps("c3", "d3", "a5").state;
  assert.equal(off.refused, "path");
  assert.equal(carriedOf(off.begun), 2);
  assert.equal(view(off), "The pieces cannot go to this square. You carry 2 pieces. Click a marked square to drop 1 "
    + "more piece there. To stop the move, click c3.");
  // b3, next to c3, holds a wall: not a square of a legal path. Another square keeps the move too, as on PTN Ninja.
  assert.equal(steps("c3", "b3").state.refused, "path");
  assert.equal(steps("c3", "a1").state.begun?.from, sq("c3"));
});

test("the status line asks for what the move needs next", () => {
  const view = (state: InputState, touch = false) =>
    inputStatus({ rules, legal, pending: state.begun, refused: state.refused, chosen: state.chosen,
                  placed: state.placed, touch }, 0);
  assert.equal(view(IDLE), null);
  assert.equal(firstStatus({ touch: true, legal, placed: null, rules }, 0),
               "Tap an empty square to place a flat, or tap a stack with White's piece on top to move it.");
  assert.equal(firstStatus({ touch: false, legal, placed: steps("a1").state.placed, rules }, 1),
               "Click an empty square to place a flat, or click a stack with Black's piece on top to move it. To change "
               + "the flat on a1 to a wall, click a1 again.");
  assert.equal(view(steps("wall").state), "Click an empty square to place a wall.");
  assert.equal(view(steps("c3").state), "You carry 3 pieces from c3. Click a marked square to drop 1 piece there. To "
    + "carry fewer pieces, click c3 again.");
  assert.equal(view(steps("c3", "c3", "c3").state, true), "You carry 1 piece from c3. Tap a marked square to drop 1 "
    + "piece there. To stop, tap c3 again.");
});

// Practice (`final`)
const FINAL: InputRules = { ...rules, final: true };

test("in Practice a placed piece is final: a click on it does not change it", () => {
  const placed = clickSquare(IDLE, FINAL, legal, sq("a1"));
  assert.deepEqual(placed, { state: IDLE, move: "a1" });
  assert.equal(clickSquare(choosePiece(IDLE, legal, "wall")!.state, FINAL, legal, sq("a1")).move, "Sa1");
});

test("in Practice a chosen piece stays chosen at a click on an occupied square", () => {
  const { state } = choosePiece(IDLE, legal, "wall")!;
  for (const name of ["c3", "b3", "d4"]) assert.deepEqual(clickSquare(state, FINAL, legal, sq(name)), { state, move: null }, name);
  assert.equal(clickSquare(state, FINAL, legal, sq("b1")).move, "Sb1");
  assert.equal(countKey(state, FINAL, legal, sq("c3"), 2)!.state.begun, null);
  // On the Analysis board the click picks the stack up
  assert.equal(clickSquare(state, rules, legal, sq("c3")).state.begun?.count, 3);
});

test("the reserve: the flat is chosen at first, a click chooses a piece, and a second click turns the flat and the wall, and puts the capstone back", () => {
  const chosen = (...clicks: ("flat" | "wall" | "capstone")[]) =>
    reserveChosen(clicks.reduce<InputState>((state, piece) => clickReserve(state, legal, piece)?.state ?? state, IDLE), legal);
  assert.equal(chosen(), "flat", "the piece that a click on an empty square places");
  assert.equal(chosen("flat"), "wall", "the flat shown as chosen stands up at the first click");
  assert.equal(chosen("flat", "flat"), "flat");
  assert.equal(chosen("wall"), "wall");
  assert.equal(chosen("wall", "wall"), "flat");
  assert.equal(chosen("capstone"), "capstone");
  assert.equal(chosen("capstone", "capstone"), "flat", "the capstone goes back, and the flat shows as chosen");
  assert.equal(chosen("wall", "capstone", "flat"), "flat", "another piece is chosen at once");
  // A placement, Escape (reset) and a new position give the state IDLE again: the flat shows as chosen
  assert.equal(reserveChosen(clickSquare({ ...IDLE, chosen: "wall" }, FINAL, legal, sq("a1")).state, legal), "flat");
  // A stack in hand: no piece shows as chosen, and a click on the reserve chooses that piece, and the stack goes back
  const inHand = steps("c3", "d3").state;
  assert.equal(reserveChosen(inHand, legal), null);
  assert.deepEqual(clickReserve(inHand, legal, "wall")!.state, { ...IDLE, chosen: "wall" });
  assert.deepEqual(clickReserve(inHand, legal, "flat")!.state, { ...IDLE, chosen: "flat" });
  // Where only a flat is legal, as in the first two plies, the flat shows as chosen and does not stand up
  const opening = legalOf({ position: positionOf("x5/x5/x5/x5/x5 1 1"), legal: ["a1", "b1"] });
  assert.equal(reserveChosen(IDLE, opening), "flat");
  assert.equal(clickReserve(IDLE, opening, "wall"), null);
  assert.equal(clickReserve(IDLE, opening, "flat"), null);
  assert.equal(clickReserve({ ...IDLE, chosen: "flat" }, opening, "flat"), null);
  // With no flat stone left the capstone, and with no piece to place none
  const capOnly = legalOf({ position: positionOf("x5/x5/x5/x5/x5 1 3"), legal: ["Ca1", "Cb1"] });
  assert.equal(reserveChosen(IDLE, capOnly), "capstone");
  assert.equal(reserveChosen(IDLE, legalOf({ position: positionOf("x5/x5/x5/x5/x5 1 3"), legal: [] })), null);
  assert.equal(reserveChosen(IDLE, null), null);
});
