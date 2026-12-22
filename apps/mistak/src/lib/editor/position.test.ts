// Checks the board editor's changes to a position (position.ts), in TPS. The positions are made by hand. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPosition, writePosition, type Position } from "#lib/game/tps.ts";
import { editablePosition, emptyPosition, putPiece, putProblem, removeAll, takePiece, withNumber, withPlayer } from "./position.ts";

const read = (text: string): Position => { const p = readPosition(text); assert.ok(typeof p !== "string", `${text}: ${p}`); return p; };
// The squares by their PTN names on 5x5: a1 is 0, b1 1, a2 5
const A1 = 0, B1 = 1, A2 = 5;

test("each trained size's empty board is its standard start in TPS", () => {
  assert.equal(writePosition(emptyPosition(5)), "x5/x5/x5/x5/x5 1 1");
  assert.equal(writePosition(emptyPosition(6)), "x6/x6/x6/x6/x6/x6 1 1");
});

test("a piece goes on top of a stack, piece by piece, and the top piece comes off", () => {
  let p = emptyPosition(5);
  p = putPiece(p, A1, 1, "flat");
  p = putPiece(p, A1, 2, "flat");
  p = putPiece(p, A1, 1, "capstone");
  p = putPiece(p, B1, 2, "wall");
  p = putPiece(p, A2, 2, "flat");
  assert.equal(writePosition(p), "x5/x5/x5/2,x4/121C,2S,x3 1 1");
  p = takePiece(p, A1);
  assert.equal(writePosition(p), "x5/x5/x5/2,x4/12,2S,x3 1 1");
  const empty = emptyPosition(5);
  assert.equal(takePiece(empty, A1), empty, "an empty square keeps the position");
});

test("only a stack's top piece can be a wall or a capstone: a piece on one of them is refused, with why", () => {
  for (const tps of ["x5/x5/x5/x5/1S,x4 2 2", "x5/x5/x5/x5/21C,x4 1 2"]) {
    const p = read(tps), kind = tps.includes("S") ? "wall" : "capstone";
    assert.equal(putProblem(p, A1), `Only the top piece of a stack can be a wall or a capstone. Remove the ${kind} first.`);
    assert.equal(putPiece(p, A1, 2, "flat"), p);
  }
  assert.equal(putProblem(read("x5/x5/x5/x5/12,x4 1 2"), A1), null);
});

test("the player and the number of the move change, the board stays, and a number that is no move's is not taken", () => {
  const p = read("x5/x5/x5/x5/12,x4 1 2");
  assert.equal(writePosition(withPlayer(p, 2)), "x5/x5/x5/x5/12,x4 2 2");
  assert.equal(writePosition(withNumber(p, 7)), "x5/x5/x5/x5/12,x4 1 7");
  for (const n of [0, -1, 2.5, NaN]) assert.equal(withNumber(p, n), p);
  // The largest number that JavaScript holds exactly is kept. A larger one, as the field reads it, is not
  assert.equal(writePosition(withNumber(p, 9007199254740991)), "x5/x5/x5/x5/12,x4 1 9007199254740991");
  for (const text of ["9007199254740992", "123456789012345678901"]) assert.equal(withNumber(p, Number(text)), p, text);
  assert.equal(writePosition(removeAll(withNumber(p, 7))), "x5/x5/x5/x5/x5 1 7");
});

test("the editor sets up a TPS of a trained size, and says what is wrong with another text", () => {
  assert.equal(writePosition(editablePosition("x6/x6/x6/x6/x6/x6 2 3") as Position), "x6/x6/x6/x6/x6/x6 2 3");
  assert.equal(editablePosition("x4/x4/x4/x4 1 1"), "the engine learned the sizes 5 × 5 and 6 × 6 only, and this board is 4 × 4");
  assert.equal(editablePosition("x5/x5"), "a position must look like x5/x5/x5/x5/x5 1 1");
});
