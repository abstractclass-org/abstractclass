import assert from "node:assert/strict";
import { test } from "node:test";
import { cardKomi, komiText, komiTitle } from "./komiCard.ts";

test("a komi's text has its sign, and a half as ½", () => {
  assert.deepEqual([1.5, 0.5, 2, -1.5, -0.5, 3].map(komiText), ["+1½", "+½", "+2", "−1½", "−½", "+3"]);
});

test("a komi's title says what it is, in the glossary's words", () => {
  assert.equal(komiTitle(1.5), "Komi: 1.5 flats added to Black's flat count. It counts only in a flat win.");
  assert.equal(komiTitle(1), "Komi: 1 flat added to Black's flat count. It counts only in a flat win.");
  assert.equal(komiTitle(-2), "Komi: 2 flats taken from Black's flat count. It counts only in a flat win.");
});

test("the card takes the komi's text and title, and komi 0 shows nothing", () => {
  assert.deepEqual(cardKomi(1.5), { text: "+1½", title: komiTitle(1.5) });
  assert.equal(cardKomi(0), null);
});
