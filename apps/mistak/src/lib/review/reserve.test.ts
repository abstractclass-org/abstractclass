// The skeleton's reserve (reserve.ts), counted from the start and the moves. The games are made up.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cardKomi } from "./komiCard.ts";
import { reserveText, skeletonOpens, skeletonReserves, WIDEST_RESERVE } from "./reserve.ts";

const E5 = "x5/x5/x5/x5/x5 1 1", E6 = "x6/x6/x6/x6/x6/x6 1 1";
const words = (text: readonly (string | number)[]) => text.join("").replaceAll("\u00a0", " ");
const said = (start: string | undefined, ...moves: string[]) => skeletonReserves(start, moves).map(words);

test("a card's text of a reserve", () => {
  assert.equal(reserveText({ stones: 1, capstones: 1 }).join(""), "1\u00a0stone, 1\u00a0capstone");
  assert.equal(reserveText({ stones: 9, capstones: 0 }).join(""), "9\u00a0stones, 0\u00a0capstones");
});

test("a new game's reserves are its size's", () => {
  assert.deepEqual(said(E5), ["21 stones, 1 capstone", "21 stones, 1 capstone"]);
  assert.deepEqual(said(E6), ["30 stones, 1 capstone", "30 stones, 1 capstone"]);
});

test("the first two plies place the other player's stone, and a stack move places none", () => {
  assert.deepEqual(said(E5, "a1"), ["21 stones, 1 capstone", "20 stones, 1 capstone"]);
  assert.deepEqual(said(E5, "a1", "e5", "c3", "c2", "c3-", "Sd2"), ["19 stones, 1 capstone", "18 stones, 1 capstone"]);
});

test("a set-up start's pieces are out of the reserves, and its first move places the player's own", () => {
  assert.deepEqual(said("x5/x5/x2,121C,x2/x5/x5 2 4", "Ca1"), ["20 stones, 0 capstones", "20 stones, 0 capstones"]);
});

test("a start that does not read, or of another size, gives the widest text of a game", () => {
  assert.deepEqual(said(undefined), ["30 stones, 0 capstones", "30 stones, 0 capstones"]);
  assert.deepEqual(skeletonReserves("x4/x4/x4/x4 1 1"), [WIDEST_RESERVE, WIDEST_RESERVE]);
  assert.deepEqual(skeletonReserves("no position", ["a1"]), [WIDEST_RESERVE, WIDEST_RESERVE]);
});

test("a damaged kept game, with a start or moves that are no text, still gives the cards a text", () => {
  assert.deepEqual(skeletonReserves(5 as unknown as string), [WIDEST_RESERVE, WIDEST_RESERVE]);
  assert.deepEqual(said(E5, ...[null, 7, "a1"] as string[]), ["20 stones, 1 capstone", "21 stones, 1 capstone"]);
});

test("the skeleton's cards hold each player's own reserve, and Black's the komi as the card shows it", () => {
  const { cards, komi } = skeletonOpens(E5, ["a1", "e5", "Cc3"], 2.5);
  assert.deepEqual(cards.map(words), ["20 stones, 0 capstones", "20 stones, 1 capstone"]);
  assert.deepEqual(komi, cardKomi(2.5));
  assert.equal(skeletonOpens(E5).komi, null);
});
