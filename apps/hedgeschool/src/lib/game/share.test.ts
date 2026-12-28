// Checks the shared review's link (share.ts): what it carries comes back as it was, a broken link says so, the record
// is written with the game's turns, and how long the link is for a whole game. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reviewLink } from "@abstractclass/analysis/share.ts";
import { decodeShare, ENCLOSURE_CODE, encodeShare, sharedRecord, type SharedReview } from "./share.ts";
import { importRecord } from "./import.ts";
import { moveTurn, parseRecord } from "./record.ts";
import type { BranchNode } from "./store.ts";

// The sample game (review/model's mock): 120 edges.
const sample = JSON.parse(readFileSync(new URL("../mock/review.json", import.meta.url), "utf8")) as { moves: { edge: number[] }[] };
const COLS = "ABCDEFGHJKLMNOPQRST";
const name = ([ax, ay, bx, by]: number[]) => {
  const [p, q] = ax < bx || (ax === bx && ay < by) ? [[ax, ay], [bx, by]] : [[bx, by], [ax, ay]];
  return `${COLS[p[0]]}${p[1] + 1}-${COLS[q[0]]}${q[1] + 1}`;
};
const MOVES = sample.moves.map(m => name(m.edge));
const TAGS = {
  Event: "meaf.us game", Site: "meaf.us", Date: "2026.10.12", Round: "-", Blue: "yshanpudding", Red: "YshanVerboseBot",
  Result: "r+12", Scores: "40/52", TimeControl: "60+15", Termination: "normal", GameId: "ranzn1",
};
const base = (branches: BranchNode[] = []): SharedReview =>
  ({ module: "0123abcd", model: "89ef4567", visits: 512, tags: TAGS, moves: MOVES, branches });
const at = (i: number, ...edges: string[]) => [...MOVES.slice(0, i), ...edges].join(" ");

test("a shared review comes back as it was: the settings, the tags, the moves and the variations with their order", () => {
  const branches: BranchNode[] = [
    [at(30, "D10-G12"), 0], [at(30, "D10-G12", "N9-Q10"), 1, 1], [at(30, "D10-G12", "N9-Q11"), 2], // a fork
    [at(30, "A1-A4"), 3], [at(61, "T16-T19"), 4, 1], [at(120, "B2-B5"), 5], // another line at 30, one at 61, one at the end
  ];
  const back = decodeShare(encodeShare(base(branches)));
  assert.deepEqual({ ...back, branches: [] }, { ...base(), branches: [] });
  // The order is the tree's (each line from its fork, in the player's order), and each node keeps its flag.
  assert.deepEqual(new Set(back.branches.map(b => `${b[0]}|${b[2] ?? 0}`)), new Set(branches.map(b => `${b[0]}|${b[2] ?? 0}`)));
  const order = (key: string) => back.branches.find(b => b[0] === key)![1];
  assert.ok(order(at(30, "D10-G12")) < order(at(30, "A1-A4"))); // the player's order between lines from one position
  assert.ok(order(at(30, "D10-G12", "N9-Q10")) < order(at(30, "D10-G12", "N9-Q11")));
});

test("a broken or cut link says so", () => {
  const link = encodeShare(base());
  assert.throws(() => decodeShare(link.slice(0, 40)), /not complete/);
  assert.throws(() => decodeShare("_" + link.slice(1)), /another version/);
});

test("the record has the game's turns, a pass ending its turn, and reads back", () => {
  const moves = ["D10-G12", "N9-Q10", "O9-Q10", "pass", "D11-G13", "N10-Q11"];
  const text = sharedRecord({ ...base(), moves, tags: { Blue: "a", Red: "b", Result: "*" } });
  assert.match(text, /\n\n1\. D10-G12 2\. N9-Q10 O9-Q10 3\. pass 4\. D11-G13 N10-Q11 \*\n$/);
  assert.deepEqual(parseRecord(text).moves, moves);
  assert.deepEqual(parseRecord(sharedRecord(base())).moves, MOVES);
});

/** A link's review with a set-up start: our pages share none, but the link's tags can hold one. */
const setUp = (Position: string, moves: string[]) =>
  decodeShare(encodeShare({ ...base(), moves, tags: { Blue: "a", Red: "b", Position } }));

test("the record's turns are those of moveTurn, from the standard start and from a set-up start", () => {
  const PASSES = ["D10-G12", "pass", "D11-G13", "pass", "N9-Q10", "O9-Q10", "D10-G11"];
  const starts: [string, string][] = [["A10-D10 Q10-T10 b1 0/0 0", "1."], ["A10-D10 Q10-T10 r2 0/0 1", "2."],
                                      ["A10-D10 Q10-T10 r1 0/0 2", "2..."], ["A10-D10 Q10-T10 b2 0/0 3", "3."]];
  for (const [position, opens] of starts) for (const moves of [PASSES, PASSES.slice(1), MOVES.slice(0, 9)]) {
    const text = sharedRecord(setUp(position, moves)), record = parseRecord(text);
    assert.deepEqual(record.moves, moves);
    // Each move's turn as the text writes it: the last number before the move.
    const written: number[] = [];
    let number = 0;
    for (const word of text.split("\n\n")[1].trim().split(" ").slice(0, -1)) {
      if (/^\d+\.+$/.test(word)) number = parseInt(word);
      else written.push(number);
    }
    assert.deepEqual(written, moves.map((_, i) => moveTurn(record, i)), `${position}: ${text}`);
    assert.ok(text.includes(`\n\n${opens} ${moves[0]} `), `${position}: ${text}`);
  }
});

test("a link's review from a set-up start is refused in the review's words, not for its turns' numbers", async () => {
  for (const position of ["A10-D10 Q10-T10 r1 0/0 2", "A10-D10 Q10-T10 b2 0/0 3"]) {
    const text = sharedRecord(setUp(position, ["N9-Q10", "D10-G10"]));
    await assert.rejects(async () => importRecord(text, parseRecord(text)), {
      message: "This game starts from another position. Hedge School reviews only games from the standard start. " +
        "Open this game on the Analysis board.",
    });
  }
});

/** What the shared reviews below ran with. */
const RUN = { module: "0123abcd", model: "89ef4567", visits: 512 };
/** The `packed` part of the link that shares a record's review. */
const packedOf = (text: string) => new URLSearchParams(
  new URL(reviewLink("https://example.com", RUN, parseRecord(text), [], ENCLOSURE_CODE)).hash.slice(1)).get("packed")!;
/** The record that the recipient of a link reads. */
const received = (packed: string) => parseRecord(sharedRecord(decodeShare(packed)));

test("a shared review has the record's own result, from the tag or from the word after the moves", () => {
  const result = (tag: string, end: string) => received(packedOf(`[Blue "Ann"]\n${tag}\n1. D10-G12 2. N9-Q10 O9-Q10 ${end}`)).result;
  assert.equal(result('[Result "b+12"]\n', ""), "b+12", "in the tag");
  assert.equal(result("", "b+12"), "b+12", "after the moves");
  assert.equal(result('[Result "b+12"]\n', "b+12"), "b+12", "in both");
  assert.equal(result('[Result "*"]\n', "r+R"), "r+R", "after the moves, with * in the tag");
  assert.equal(result('[Result "b+12"]\n', "r+5"), "r+5", "the reader takes the word after the moves");
  assert.equal(result("", ""), "*", "in none");
  assert.equal(result("", "*"), "*", "* after the moves");
  assert.equal(result('[Result "*"]\n', "*"), "*", "* in both");
});

test("the link leaves the kept record's own tags as they are", () => {
  for (const tag of ["", '[Result "*"]\n', '[Result "b+12"]\n']) {
    const record = parseRecord(`[Blue "Ann"]\n${tag}\n1. D10-G12 2. N9-Q10 O9-Q10 r+5`), tags = { ...record.tags };
    reviewLink("https://example.com", RUN, record, [], ENCLOSURE_CODE);
    assert.deepEqual(record.tags, tags);
  }
});

// Links made before the link took the record's own result: one with the result in its tags, and one with none.
const WON = "AQEjq82J70VnAEABVCbHVlCUFubgpSZXN1bHQJYisxMiEI-uyTP-TQ";
const OPEN = "AQEjq82J70VnAEACUJsdWUJQW5uIQj67JM_5NA";
test("a link that a player holds already opens as before", () => {
  const won = received(WON);
  assert.deepEqual([won.moves, won.result, won.tags.Blue], [["D10-G12", "N9-Q10", "O9-Q10"], "b+12", "Ann"]);
  const open = received(OPEN);
  assert.deepEqual([open.moves, open.result, open.tags.Blue], [["D10-G12", "N9-Q10", "O9-Q10"], "*", "Ann"]);
  // Today's links of such records are the same, letter for letter.
  assert.equal(packedOf('[Blue "Ann"]\n[Result "b+12"]\n\n1. D10-G12 2. N9-Q10 O9-Q10 b+12'), WON);
  assert.equal(packedOf('[Blue "Ann"]\n\n1. D10-G12 2. N9-Q10 O9-Q10 *'), OPEN);
});

// A link of today's form whose Result tag is PGN's `?`, with no result after the moves.
const UNKNOWN = "AQEjq82J70VnAEABJCbHVlCUFubgpSZXN1bHQJPyEI-uyTP-TQ";
test("a Result tag that is no result opens as a game with no result, and the tag stays", () => {
  const PLAYED = ["D10-G12", "N9-Q10", "O9-Q10"];
  const back = (tag: string, end: string) => {
    const { moves, result, tags } = received(packedOf(`[Blue "Ann"]\n[Result "${tag}"]\n\n1. D10-G12 2. N9-Q10 O9-Q10 ${end}`));
    assert.deepEqual(moves, PLAYED, `${tag}, then ${end}`);
    return [result, tags.Result];
  };
  for (const tag of ["?", "1-0", "", "-", "D11-G13"]) { // the last is a move, which the reader would take as one
    assert.deepEqual(back(tag, ""), ["*", tag], `${tag} alone`);
    assert.deepEqual(back(tag, "*"), ["*", tag], `${tag}, with * after the moves`);
    assert.deepEqual(back(tag, "b+12"), ["b+12", "b+12"], `${tag}, with a result after the moves`);
  }
  assert.equal(back(" b+12 ", "")[0], "b+12", "a result with spaces around it");
  const held = received(UNKNOWN);
  assert.deepEqual([held.moves, held.result, held.tags.Result, held.tags.Blue], [PLAYED, "*", "?", "Ann"]);
});

test("how long a link is: a whole game, and each variation edge more", () => {
  const prefix = "https://hedgeschool.abstractclass.org/review#packed=".length;
  const game = prefix + encodeShare(base()).length;
  // A line of 40 edges from the middle of the game: 20 bits each, after a little for its fork.
  const line = Array.from({ length: 40 }, (_, k) => [at(60, ...MOVES.slice(0, k + 1).map((_, j) => `A${(j % 16) + 1}-A${(j % 16) + 4}`)), k] as BranchNode);
  const withLine = prefix + encodeShare(base(line)).length;
  assert.ok(game < 900, `a whole game's link is ${game} characters`);
  assert.ok(Math.abs((withLine - game) / 40 - 20 / 6) < 0.2, `a variation edge costs ${(withLine - game) / 40} characters`);
});
