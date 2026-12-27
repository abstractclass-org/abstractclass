// A list in a sentence (listText.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { listText } from "./listText.ts";

test("numbers and words as a list in a sentence", () => {
  assert.equal(listText([1, 2, 3, 4, 6, 8]), "1, 2, 3, 4, 6 and 8");
  assert.equal(listText([1, 2]), "1 and 2");
  assert.equal(listText([1]), "1");
  assert.equal(listText(["a", "b", "c"]), "a, b and c");
  assert.equal(listText([]), "");
});
