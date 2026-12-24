// The image of a line, Tak's part (takImage.ts): the caption's lines by the notation's move numbers, with each player's
// flats and reserve, and the saved file's name. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lineImageName } from "@abstractclass/review/boardImage.ts";
import { FILE_WORDS, imageCaption, reserveText } from "./takImage.ts";
import type { Position } from "./tak.ts";

// `flats`: the flats on top. The scores hold a komi of 2 for Black, which the caption leaves out.
const at = (count: number, flats: [number, number], over = false) => ({
  count, flats, scores: [flats[0], flats[1] + 2], over, player: (count % 2) as 0 | 1,
  reserves: [{ stones: 18, capstones: 1 }, { stones: 1, capstones: 0 }],
}) as unknown as Position;

test("a player's reserve in words", () => {
  assert.equal(reserveText(at(0, [0, 0]), 0), "18 stones and 1 capstone");
  assert.equal(reserveText(at(0, [0, 0]), 1), "1 stone and 0 capstones");
});

test("the caption: the move's number and who plays, then the numbers before and after the line", () => {
  assert.deepEqual(imageCaption({ position: at(13, [4, 3]) }, null, 0), [
    "Move 7. Black to play.",
    "White has 4 flats on top and 18 stones and 1 capstone in reserve. Black has 3 flats on top and 1 stone and 0 capstones in reserve.",
  ]);
  const lines = imageCaption({ position: at(12, [1, 1]) }, at(15, [2, 1]), 3);
  assert.equal(lines[0], "Move 7. White to play.");
  assert.match(lines[1], /^Before move 1: White has 1 flat on top/);
  assert.match(lines[2], /^After move 3: White has 2 flats on top/);
  assert.equal(imageCaption({ position: at(40, [9, 9], true) }, null, 0)[0], "The game is over.");
});

test("the file's name", () => {
  assert.equal(lineImageName(FILE_WORDS, ["a1", "e5"], 3), "mistak-after-move-2-line-3.png");
  assert.equal(lineImageName(FILE_WORDS, [], 0, true), "mistak-start-animated.gif");
});
