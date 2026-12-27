// Checks the Analysis board's link and a record's board (board.ts): the tree comes back whole, with the moves evaluated,
// the place on the main line, the board's size as its start, and the komi within its size's limit. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { KeptBoard } from "@abstractclass/analysis/kept.ts";
import { boardLink, boardOfRecord, boardTags, keptBoardProblem, readBoardLink } from "./board.ts";
import { parseRecord, startOf } from "./record.ts";
import { encodeShare } from "./share.ts";
import { emptyBoard } from "./tps.ts";

const FIVE = emptyBoard(5), SIX = emptyBoard(6);

// The main line a1 e5 c3 on 5x5, evaluated at its second move, and a variation b2 from the first move.
const BOARD: KeptBoard = { version: 2, main: ["a1", "e5", "c3"], start: FIVE,
  nodes: [["a1", -1], ["a1 e5", -1, 1], ["a1 e5 c3", -1], ["a1 b2", 3]] };

const hashOf = (link: string) => new URLSearchParams(link.split("#")[1]);

test("a link gives back the board's tree, its size and its place on the main line", () => {
  const url = new URL(boardLink("https://example.com", BOARD, 2)), hash = hashOf(url.href);
  assert.equal(url.pathname, "/analysis");
  const back = readBoardLink(hash.get("packed")!, hash.get("at"));
  assert.equal(back.at, 2);
  assert.equal(back.board.start, FIVE);
  const byKey = new Map(back.board.nodes.map(n => [n[0], n]));
  assert.deepEqual([...byKey.keys()].sort(), BOARD.nodes.map(n => n[0]).sort());
  assert.equal(byKey.get("a1 e5")![2], 1);
  assert.equal(byKey.get("a1 b2")![2], undefined);
  assert.ok(byKey.get("a1 e5")![1] < byKey.get("a1 b2")![1]); // the main line first
});

test("a 6x6 board keeps its size by link, and an analysis file's link names the file", () => {
  const link = boardLink("", { ...BOARD, start: SIX }, 0, "analysis_file"), hash = hashOf(link);
  assert.equal(hash.get("at"), null);
  assert.equal(hash.get("via"), "analysis_file");
  assert.equal(readBoardLink(hash.get("packed")!, null).board.start, SIX);
});

test("a link with no position, one that is not TPS, or a size that the network did not learn is refused", () => {
  const packed = (tags: Record<string, string>) =>
    encodeShare({ module: "00000000", model: "00000000", visits: 1, tags, moves: [], branches: [] });
  assert.throws(() => readBoardLink(packed({}), null), /the link has no position/);
  assert.throws(() => readBoardLink(packed({ Position: "x5/x5 1" }), null), /the position of the link is not TPS/);
  assert.throws(() => readBoardLink(packed({ Position: "x5/x5/x9,x4/x5/x5 1 1" }), null),
                { message: 'the position of the link is not TPS: "X9" is not a square of a position' });
  assert.throws(() => readBoardLink(packed({ Position: emptyBoard(4) }), null),
                /the board of the link is 4 × 4: the engine learned the sizes 5 × 5 and 6 × 6 only/);
});

test("a link's komi is the board's, within its size's limit: 3 flats on 5x5, 5 on 6x6", () => {
  const link = (start: string, komi: number) => hashOf(boardLink("", { ...BOARD, start, komi }, 0)).get("packed")!;
  assert.equal(readBoardLink(link(FIVE, 2.5), null).board.komi, 2.5);
  assert.throws(() => readBoardLink(link(FIVE, 4), null), /Komi tag "4" must be from -3 to 3 flats$/);
  assert.equal(readBoardLink(link(SIX, 4), null).board.komi, 4);
});

test("a board kept here opens only with a start of a size that the network learns, and a komi within its limit", () => {
  assert.equal(keptBoardProblem(null), null);
  assert.equal(keptBoardProblem({ ...BOARD, start: SIX, komi: 4 }), null);
  assert.equal(keptBoardProblem({ ...BOARD, start: FIVE, komi: 4 }), 'its komi "4" must be from -3 to 3 flats');
  assert.equal(keptBoardProblem({ ...BOARD, start: undefined }), "your analysis has no position");
  assert.match(keptBoardProblem({ ...BOARD, start: emptyBoard(7) })!, /^the board of your analysis is 7 × 7/);
});

test("a record's board: its moves as the main line, its size's empty board as the start, and its komi", () => {
  const record = parseRecord('[Size "6"]\n[Komi "2"]\n\n1. a1 f6 2. c3 *\n');
  const board = boardOfRecord(record);
  assert.deepEqual(board.main, ["a1", "f6", "c3"]);
  assert.equal(board.start, SIX);
  assert.equal(board.komi, 2);
  assert.deepEqual(board.nodes.map(n => n[0]), ["a1", "a1 f6", "a1 f6 c3"]);
});

test("a board's tags name its size, its set-up start and its komi, and give its start back", () => {
  const setUp = "x5/x5/x2,1,x2/x5/2,x3,1 2 3";
  assert.deepEqual(boardTags(SIX, 0), { Size: "6" });
  assert.deepEqual(boardTags(setUp, 2.5), { Size: "5", Komi: "2.5", TPS: setUp });
  for (const start of [FIVE, SIX, setUp]) assert.equal(startOf(boardTags(start, 0)), start);
});
