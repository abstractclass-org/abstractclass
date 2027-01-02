// Checks the moves pasted in the Analysis board's Import (paste.ts): a record or a plain list of moves, with a start
// given apart in TPS or none. The records and positions are made by hand. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wholeSentence } from "@abstractclass/engine/errors.ts";
import { givenStart, readPasted } from "./paste.ts";
import { startOf } from "./record.ts";

const SET_UP = "x5/x5/x5/x5/1,2,x3 1 2"; // White's a1 and Black's b1, White to move at move 2

test("a plain list of moves takes the size of the board on screen, or the size of the position given", () => {
  const five = readPasted("a1 e5 c3", null, 5);
  assert.deepEqual(five.record.moves, ["a1", "e5", "c3"]);
  assert.equal(startOf(five.record.tags), "x5/x5/x5/x5/x5 1 1");
  assert.equal(five.recordText, '[Size "5"]\na1 e5 c3');
  const six = readPasted("a1 f6", "x6/x6/x6/x6/x6/x6 1 1", 5);
  assert.equal(startOf(six.record.tags), "x6/x6/x6/x6/x6/x6 1 1");
});

test("moves from a set-up position given apart: the position goes in as the record's TPS tag", () => {
  const read = readPasted("2. c3 d4", SET_UP, 6);
  assert.equal(read.recordText, `[TPS "${SET_UP}"]\n2. c3 d4`);
  assert.equal(startOf(read.record.tags), SET_UP);
  assert.deepEqual(read.record.moves, ["c3", "d4"]);
});

test("a record keeps its own tags: its size, its start and its komi", () => {
  const read = readPasted('[Size "6"]\n[Komi "2"]\n\n1. a1 f6 *', null, 5);
  assert.equal(startOf(read.record.tags), "x6/x6/x6/x6/x6/x6 1 1");
  assert.equal(read.record.komi, 2);
  const tagged = readPasted(`[TPS "${SET_UP}"]\n\n2. c3 *`, SET_UP, 5);
  assert.equal(startOf(tagged.record.tags), SET_UP);
});

test("a record whose start is not the position given is refused, and so is a size or a komi that the network does not learn", () => {
  assert.throws(() => readPasted('[Size "6"]\n\n1. a1 f6', SET_UP, 5), /the Size tag "6" is not the size of the TPS tag's board \(5\)/);
  assert.throws(() => readPasted('[Size "6"]\n\n1. a1 f6', "x5/x5/x5/x5/x5 1 1", 5),
                e => wholeSentence(e) === "The record's start is not the position that you gave."); // as the dialog shows it
  assert.throws(() => readPasted("a1 b2", "x4/x4/x4/x4 1 1", 5),
                { message: "the engine learned the sizes 5 × 5 and 6 × 6 only, and this board is 4 × 4" });
  assert.throws(() => readPasted('[Size "5"]\n[Komi "4"]\n\n1. a1 e5', null, 5), /komi/i);
  assert.throws(() => readPasted("x5/x5", null, 5), /x5/);
});

test("a position given apart is read as the board editor reads it, and its problem is said once", () => {
  assert.equal(givenStart(SET_UP), SET_UP);
  assert.throws(() => givenStart("x5/x5"), { message: "a position must look like x5/x5/x5/x5/x5 1 1" });
  // With moves too, the error says that it is about the position (aboutBox)
  assert.throws(() => readPasted("a1", "x5/x5", 5), { message: "a position must look like x5/x5/x5/x5/x5 1 1", box: "position" });
});

test("a problem that the position can cause is about both boxes of the Import, and another is about the moves", () => {
  for (const text of ["1. c3", "2. -- c3", '[Size "6"]\n\nc3', '[Site "x"]\n[Komi "4"]\n\nc3'])
    assert.throws(() => readPasted(text, SET_UP, 5), { box: undefined }, text);
  // The position's player is Black, so `c3` is Black's move, and the reader asks for a number before `d4`
  assert.throws(() => readPasted("2. c3 d4 3. e5", "x5/x5/x5/x5/1,2,x3 2 2", 5), { box: undefined });
  for (const text of ["2. zz", "c3 zz", "2. c3 d4 3. zz", '[Opening "no-swap"]\n\nc3'])
    assert.throws(() => readPasted(text, SET_UP, 5), { box: "moves" }, text);
});

test("a comma with no square beside it in the TPS tag: its place, then what to do", () => {
  const fault = 'the TPS tag "x5/x5/1,,x3/x5/x5 1 1": a comma must have a square on each side';
  for (const [before, place] of [["", "line 1, column 1"], ['[Site "a. B"]\n', "line 2, column 1"]])
    assert.throws(() => readPasted(`${before}[TPS "x5/x5/1,,x3/x5/x5 1 1"]\n\na1`, null, 5),
                  { message: `${fault} (${place}). Write x for an empty square.` });
  // The quoted tag's long number gets shorter (LONG_NUMBER in record.ts), and the place and what to do stay
  const long = fault.replace("1,,", "1212121212…,,");
  assert.throws(() => readPasted(`[TPS "x5/x5/${"12".repeat(15)},,x3/x5/x5 1 1"]\n\na1`, null, 5),
                { message: `${long} (line 1, column 1). Write x for an empty square.` });
  // A position given apart has no place
  assert.throws(() => givenStart("x5/x5/1,,x3/x5/x5 1 1"),
                { message: "a comma must have a square on each side. Write x for an empty square" });
});

test("a move that the notation does not read says where it is in the pasted text", () => {
  for (const word of ["zz9", "a9?", "a9\""])
    assert.throws(() => readPasted(`a1 e5\nc3 ${word}`, null, 5),
                  { message: `"${word}" is not a move, a number or a result (line 2, column 4).` });
});

test("a number that JavaScript cannot hold exactly is refused with the readers' sentence, at its place", () => {
  const max = Number.MAX_SAFE_INTEGER, over = "9".repeat(21), shown = "9999999999…";
  assert.throws(() => readPasted("a1", `x5/x5/x5/x5/x5 1 ${over}`, 5),
                { message: `a position's number of the move must be ${max} or less` });
  assert.throws(() => readPasted(`[Site "x"]\n[TPS "x5/x5/x5/x5/x5 1 ${over}"]\n\n1. a1`, null, 5),
                { message: `the TPS tag "x5/x5/x5/x5/x5 1 ${shown}": a position's number of the move must be ${max} or less (line 2, column 1).` });
  assert.throws(() => readPasted(`a1 e5\n${over}. c3`, null, 5),
                { message: `"${shown}": a number before a move must be ${max} or less (line 2, column 1).` });
});
