// What Practice reads from its address (address.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { practiceHref } from "@abstractclass/practice/practice.ts";
import { emptyBoard } from "../game/tps.ts";
import { readAddress, type Given } from "./address.ts";
import { PRACTICE_RULES } from "./takumi.ts";

const SET_UP = "x5/x5/x2,12,x2/x5/1,x3,2 2 4";
const read = (href: string, size = "6x6") => readAddress(href.split("#")[1] ?? "", size);

test("no start: the card keeps its size, and the game starts from it", () => {
  assert.deepEqual(read("/practice"), { size: "6x6", start: null, record: null });
  assert.deepEqual(read("/practice", "5x5"), { size: "5x5", start: null, record: null });
});

test("a size's empty board alone chooses the size, and is no start brought", () => {
  assert.deepEqual(read(practiceHref(emptyBoard(5), [], PRACTICE_RULES)), { size: "5x5", start: null, record: null });
  assert.deepEqual(read(`/practice#${new URLSearchParams({ position: emptyBoard(5) })}`), { size: "5x5", start: null, record: null });
});

test("moves from a standard start keep the empty board of their size as the start, whatever size the card has", () => {
  const given = read(practiceHref(emptyBoard(5), ["a1", "e5", "c3"], PRACTICE_RULES), "6x6") as Given;
  assert.equal(given.size, "5x5");
  assert.equal(given.start, emptyBoard(5));
  assert.deepEqual(given.record?.moves, ["a1", "e5", "c3"]);
});

test("a set-up start comes as it is, alone or with moves", () => {
  assert.deepEqual(read(practiceHref(SET_UP, [], PRACTICE_RULES)), { size: "5x5", start: SET_UP, record: null });
  const given = read(practiceHref(SET_UP, ["b2"], PRACTICE_RULES)) as Given;
  assert.equal(given.start, SET_UP);
  assert.deepEqual(given.record?.moves, ["b2"]);
});

test("an address that cannot be read says what it gave and why", () => {
  for (const [hash, what, why] of [["position=nothing", "position", /./], ["position=x7/x7/x7/x7/x7/x7/x7 1 1", "position", /7 × 7/],
                                   ["size=5x5&record=a1 z9", "record", /z9/]] as const) {
    const unread = readAddress(hash, "6x6");
    assert.ok("reason" in unread, hash);
    assert.equal(unread.what, what);
    assert.match(unread.reason, why);
  }
});
