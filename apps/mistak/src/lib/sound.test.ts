import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MOVE_SOUNDS } from "@abstractclass/site/sound.ts";
import { positionOf } from "./board/position.ts";
import { covers } from "./sound.ts";

// White to move: a white flat at a1, a black flat at b1, a black wall at c1, a white capstone at a2, a white flat at b2.
const WHITE = positionOf("x5/x5/x5/1C,1,x3/1,2,2S,x2 1 5");

test("a placement plays the move's sound", () => {
  for (const move of ["e5", "Se5", "Ce5"]) assert.equal(covers(WHITE, move), false, move);
});

test("a stack move onto empty squares and the mover's own pieces plays the move's sound", () => {
  assert.equal(covers(WHITE, "b2+"), false); // an empty square
  assert.equal(covers(WHITE, "b2<"), false); // the mover's own capstone: the rules refuse it, and the sound reads the top alone
  assert.equal(covers(positionOf("x5/x5/x5/x5/1,1,x3 1 5"), "a1>"), false);
});

test("a stack move that covers the opponent's piece plays the removal's sound, for each player", () => {
  assert.equal(covers(WHITE, "a1>"), true);
  assert.equal(covers({ ...WHITE, mover: 1 }, "b1<"), true);
});

test("a flattening plays the removal's sound", () => {
  assert.equal(covers(positionOf("x5/x5/x5/x5/1C,2S,x3 1 5"), "a1>"), true);
});

test("a stack move that covers the opponent's piece on any square of its path plays the removal's sound", () => {
  assert.equal(covers(positionOf("x5/x5/x5/x5/211,x,2,x2 1 5"), "3a1>12"), true);
  assert.equal(covers(positionOf("x5/x5/x5/x5/211,2,x3 1 5"), "3a1>12"), true);
  assert.equal(covers(positionOf("x5/x5/x5/x5/211,x2,2,x 1 5"), "3a1>12"), false);
});

test("Mistak ships Hedge School's clips, byte for byte", () => {
  const clip = (site: string, url: string) => readFileSync(new URL(`../../../${site}/static${url}`, import.meta.url));
  for (const set of Object.values(MOVE_SOUNDS))
    for (const { url } of Object.values(set)) assert.ok(clip("mistak", url).equals(clip("hedgeschool", url)), url);
});
