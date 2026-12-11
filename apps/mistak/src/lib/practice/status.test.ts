import { test } from "node:test";
import assert from "node:assert/strict";
import { choosePiece, clickSquare, IDLE, legalOf, type InputRules, type InputState } from "../board/input.ts";
import { positionOf } from "../board/position.ts";
import { squareOf } from "../board/described.ts";
import { turnStatus } from "./status.ts";

// White's stack of 3 at c3, Black's wall at b3 and Black's flat at d4, with White to move: a part of the legal moves.
const RULES: InputRules = { final: true, position: positionOf("x5/x3,2,x/x,2S,121,x2/x5/x5 1 10"), legal: [
  "a1", "Sa1", "Ca1", "c3>", "2c3>", "3c3>", "2c3>11", "3c3>12", "3c3>21"] };
const view = (state: InputState, rules = RULES, touch = false) => turnStatus(
  { rules, legal: legalOf(rules), pending: state.begun, refused: state.refused, chosen: state.chosen, touch }, 0);
const after = (...squares: string[]) => squares.reduce<InputState>((state, name) =>
  clickSquare(state, RULES, legalOf(RULES), squareOf(5, name)).state, IDLE);
const chosen = (piece: "flat" | "wall" | "capstone", rules = RULES) => choosePiece(IDLE, legalOf(rules), piece)!.state;

/** Each text, by what it answers. */
const TEXTS: [string, string][] = [
  [view(IDLE), "Click an empty square to place a flat, or a stack that you control to move it."],
  [view(IDLE, RULES, true), "Tap an empty square to place a flat, or a stack that you control to move it."],
  [view(chosen("flat")), "Click an empty square to place a flat. For a wall, click the chosen flat again."],
  [view(chosen("wall")), "Click an empty square to place a wall. To put it back, click outside the board."],
  [view(chosen("capstone")), "Click an empty square to place a capstone. To put it back, click outside the board."],
  [view(after("c3")), "You carry 3 pieces. Click a marked square to drop 1, or c3 to carry 1 fewer."],
  [view(after("c3", "c3", "c3")), "You carry 1 piece. Click a marked square to drop it, or c3 to stop."],
  [view(after("c3", "d3")), "You carry 2 pieces. Click a marked square to drop 1, or c3 to stop."],
  [view(after("c3", "a5")), "The pieces cannot go to this square. Click a marked square, or c3 to stop."],
  [view(after("d4")), "Black's piece is on top of this stack. You cannot move it."],
  [view(after("e5")), "No move starts on this square."],
];

test("the status line asks for the next click, and says why a click did nothing", () => {
  for (const [text, expected] of TEXTS) assert.equal(text, expected);
});

test("each text fits the status line's two lines on a narrow phone", () => {
  for (const [, text] of TEXTS) assert.ok(text.length <= 84, `${text.length}: ${text}`);
});

test("each of the first two plies places one of the opponent's flats", () => {
  const first: InputRules = { final: true, position: positionOf("x5/x5/x5/x5/x5 1 1"), legal: ["a1", "b1"] };
  assert.equal(view(IDLE, first), "Click an empty square to place one of Black's flats.");
  assert.equal(view(chosen("flat", first), first), "Click an empty square to place one of Black's flats.");
  const second = { ...first, position: positionOf("x5/x5/x5/x5/2,x4 2 1") };
  assert.equal(turnStatus({ rules: second, legal: legalOf(second), pending: null, refused: null, chosen: null, touch: true }, 1),
               "Tap an empty square to place one of White's flats.");
});

test("a reserve with capstones alone names the capstone", () => {
  assert.match(view(IDLE, { ...RULES, legal: ["Ca1"] }), /place a capstone, or a stack/);
});
