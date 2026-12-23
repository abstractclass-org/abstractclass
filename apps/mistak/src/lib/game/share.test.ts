// Checks the code of Tak's moves in a shared review's link. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeShare, encodeShare, reviewLink, sharedRecord } from "./share.ts";
import { parseRecord } from "./record.ts";

const MOVES = ["a1", "e5", "Sc3", "Cd4", "c3>", "2d4<", "5b2+221", "8a1>1124", "3h8-12", "f6"];

test("each move's one spelling comes back from the link, with the tags and the visits", () => {
  const s = { module: "01234567", model: "89abcdef", visits: 800, tags: { Size: "8", Komi: "2", Player1: "Ann" },
              moves: MOVES, branches: [] };
  const back = decodeShare(encodeShare(s));
  assert.deepEqual([back.moves, back.tags, back.visits], [MOVES, s.tags, 800]);
});

test("a shared review's record reads back with its start, komi and result", () => {
  const record = parseRecord(sharedRecord({ module: "", model: "", visits: 1, branches: [],
                                            tags: { Size: "6", Komi: "2.5", Result: "R-0" }, moves: ["a1", "f6", "Cc3"] }));
  assert.deepEqual([record.moves, record.komi, record.result, record.tags.Size], [["a1", "f6", "Cc3"], 2.5, "R-0", "6"]);
});

/** What the shared reviews below ran with. */
const RUN = { module: "0123abcd", model: "89ef4567", visits: 512 };
/** The `packed` part of the link that shares a record's review. */
const packedOf = (text: string) =>
  new URLSearchParams(new URL(reviewLink("https://example.com", parseRecord(text), [], RUN)).hash.slice(1)).get("packed")!;
/** The record that the recipient of a link reads. */
const received = (packed: string) => parseRecord(sharedRecord(decodeShare(packed)));

test("a shared review has the record's own result, from the tag or from the word after the moves", () => {
  const result = (tag: string, end: string) => {
    const { result, tags } = received(packedOf(`[Player1 "Ann"]\n[Size "6"]\n${tag}\n1. a1 f6\n2. Cc3 ${end}`));
    return [result, tags.Result];
  };
  assert.deepEqual(result('[Result "R-0"]\n', ""), ["R-0", "R-0"], "a road, in the tag");
  assert.deepEqual(result("", "R-0"), ["R-0", "R-0"], "a road, after the moves");
  assert.deepEqual(result('[Result "R-0"]\n', "R-0"), ["R-0", "R-0"], "a road, in both");
  assert.deepEqual(result('[Result "0-F"]\n', ""), ["0-F", "0-F"], "flats, in the tag");
  assert.deepEqual(result("", "0-F"), ["0-F", "0-F"], "flats, after the moves");
  assert.deepEqual(result('[Result "*"]\n', "0-F"), ["0-F", "0-F"], "after the moves, with * in the tag");
  // A game with no result: the record ends in "*", and has no Result tag.
  assert.deepEqual(result("", ""), ["*", undefined], "in none");
  assert.deepEqual(result("", "*"), ["*", undefined], "* after the moves");
  assert.deepEqual(result('[Result "*"]\n', "*"), ["*", undefined], "* in both");
});

test("the link leaves the kept record's own tags as they are", () => {
  for (const tag of ["", '[Result "*"]\n']) {
    const record = parseRecord(`[Size "6"]\n${tag}\n1. a1 f6\n2. Cc3 0-F`), tags = { ...record.tags };
    reviewLink("https://example.com", record, [], RUN);
    assert.deepEqual(record.tags, tags);
  }
});

test("a record whose Result tag and last word disagree has no link: the reader refuses it", () => {
  assert.throws(() => packedOf('[Size "6"]\n[Result "R-0"]\n\n1. a1 f6\n2. Cc3 0-F'), /is not the result that ends the moves/);
});

// Links made before the link took the record's own result: one with the result in its tags, and one with none.
const WON = "AQEjq82J70VnAEAB5QbGF5ZXIxCUFubgpTaXplCTYKUmVzdWx0CVItMCABbJQA";
const OPEN = "AQEjq82J70VnAEABNQbGF5ZXIxCUFubgpTaXplCTYgAWyUA";
test("a link that a player holds already opens as before", () => {
  const won = received(WON);
  assert.deepEqual([won.moves, won.result, won.tags.Player1], [["a1", "f6", "Cc3"], "R-0", "Ann"]);
  const open = received(OPEN);
  assert.deepEqual([open.moves, open.result, open.tags.Player1], [["a1", "f6", "Cc3"], "*", "Ann"]);
  // Today's links of such records are the same, letter for letter.
  assert.equal(packedOf('[Player1 "Ann"]\n[Size "6"]\n[Result "R-0"]\n\n1. a1 f6\n2. Cc3 R-0'), WON);
  assert.equal(packedOf('[Player1 "Ann"]\n[Size "6"]\n\n1. a1 f6\n2. Cc3 *'), OPEN);
});

// A link of today's form whose Result tag is PGN's `?`, with no result after the moves.
const UNKNOWN = "AQEjq82J70VnAEABxQbGF5ZXIxCUFubgpTaXplCTYKUmVzdWx0CT8gAWyUA";
test("a Result tag that is no result opens as a game with no result, and the tag stays", () => {
  const back = (tag: string, end: string) => {
    const { moves, result, tags } = received(packedOf(`[Player1 "Ann"]\n[Size "6"]\n[Result "${tag}"]\n\n1. a1 f6\n2. Cc3 ${end}`));
    assert.deepEqual(moves, ["a1", "f6", "Cc3"], `${tag}, then ${end}`);
    return [result, tags.Result];
  };
  for (const tag of ["?", "", "-"]) {
    assert.deepEqual(back(tag, ""), ["*", tag], `${tag} alone`);
    assert.deepEqual(back(tag, "*"), ["*", tag], `${tag}, with * after the moves`);
    assert.deepEqual(back(tag, "R-0"), ["R-0", "R-0"], `${tag}, with a result after the moves`);
  }
  // PTN's `1-0` is a result, which Tak's reader knows, so it goes after the moves.
  assert.deepEqual(back("1-0", ""), ["1-0", "1-0"]);
  const held = received(UNKNOWN);
  assert.deepEqual([held.moves, held.result, held.tags.Result, held.tags.Player1], [["a1", "f6", "Cc3"], "*", "?", "Ann"]);
});

test("a result in another spelling in a link's tag is the result, and the tag stays", () => {
  // Today's link takes the reader's spelling. An older link can hold the record's own.
  for (const [tag, result] of [["r-0", "R-0"], [" R-0 ", "R-0"], ["1/2", "1/2-1/2"], ["0-0", "*"]]) {
    const tags = { Size: "6", Result: tag };
    const back = parseRecord(sharedRecord({ ...RUN, tags, moves: ["a1", "f6", "Cc3"], branches: [] }));
    assert.deepEqual([back.result, back.tags.Result], [result, tag], `"${tag}"`);
  }
});
