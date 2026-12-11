// Checks the GTP reply reader that the page and the engine step share. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gtpText } from "./gtp.ts";

const fail = (reply: string) => new Error(`failed: ${reply.trim()}`);

test("an answer gives its text, and an empty answer gives an empty text", () => {
  assert.equal(gtpText("= N9-Q10\n\n", fail), "N9-Q10");
  assert.equal(gtpText("=", fail), "");
});

test("any other reply gives the error that the reader makes, with the reply", () => {
  assert.throws(() => gtpText("? illegal move\n\n", fail), { message: "failed: ? illegal move" });
  assert.throws(() => gtpText("north", fail), { message: "failed: north" });
  assert.throws(() => gtpText("", fail), { message: "failed: " });
});
