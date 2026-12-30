// Checks why a board brought to the Analysis board cannot open (broughtCheck.ts), with a site's checks that answer as
// the test says. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { broughtProblem, linesProblem, type BroughtBoard, type BroughtLine } from "./broughtCheck.ts";
import { loadFailure } from "./games.ts";
import type { KeptBoard } from "./kept.ts";

/** A board with no moves, and a link's tree: its nodes in order, and no main line, which is a, b, c. */
const EMPTY: KeptBoard = { version: 2, main: [], nodes: [] };
const TREE: KeptBoard = { version: 2, main: [], nodes: [["a", 0], ["a b", 1], ["a b c", 2], ["a x", 3]], komi: 2 };

/** The board brought `b`, with the set-up start `setUp`, checked by checks that answer `answer` or throw it: what comes
 *  back, how the failure counts, the checks asked, and the failures given to the page. */
async function checked(b: (Omit<BroughtBoard<string>, "board"> & { board?: KeptBoard }) | undefined, setUp: string | undefined,
                       answer: string | null | Error) {
  const asked: string[][] = [], failures: unknown[] = [];
  const say = async (...what: string[]) => {
    asked.push(what);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const { problem, error } = await broughtProblem(b && { board: EMPTY, ...b }, setUp, {
    record: r => say("record", r), start: (s, what) => say("start", s, what), line: l => say("line", ...l.main),
  }, e => { failures.push(e); return "the site's line"; }, e => { throw e; });
  return { problem, error, counts: error ? loadFailure(error) : null, asked, failures };
}

test("a record refused: its own check alone, with its start, and it counts as rejected", async () => {
  const { problem, error, counts, asked, failures } = await checked({ kind: "record", record: "moves" }, "start", "move 2 is illegal");
  assert.deepEqual([problem, (error as Error).message, counts], ["move 2 is illegal", "move 2 is illegal", "rejected"]);
  assert.deepEqual([asked, failures], [[["record", "moves"]], []]);
});

test("a start refused: a position names itself, and a link or a file names its start", async () => {
  for (const [kind, what] of [["record", "it"], ["position", "it"], ["link", "its start"], ["file", "its start"]] as const) {
    const { problem, counts, asked, failures } = await checked({ kind }, "start", `no game can reach ${what}`);
    assert.deepEqual([problem, counts], [`no game can reach ${what}`, "rejected"], kind);
    assert.deepEqual([asked, failures], [[["start", "start", what]], []], kind);
  }
});

test("an engine that failed in the check: the site's line, its one report, and it counts as the engine's", async () => {
  const failure = new EngineFailed("error", new Error("unreachable"));
  for (const b of [{ kind: "record", record: "moves" }, { kind: "link" }] as const) {
    const { problem, error, counts, failures } = await checked(b, "start", failure);
    assert.deepEqual([problem, counts], ["the site's line", "engine"], b.kind);
    assert.equal(error, failure, b.kind);
    assert.deepEqual(failures, [failure], b.kind);
  }
});

test("nothing to refuse: nothing brought, a standard start, and a record or a start that the engine accepts", async () => {
  const fine = { problem: null, error: null, counts: null, failures: [] };
  assert.deepEqual(await checked(undefined, undefined, "not asked"), { ...fine, asked: [] });
  assert.deepEqual(await checked({ kind: "link" }, undefined, "not asked"), { ...fine, asked: [] });
  assert.deepEqual(await checked({ kind: "record", record: "moves" }, undefined, null), { ...fine, asked: [["record", "moves"]] });
  assert.deepEqual(await checked({ kind: "position" }, "start", null), { ...fine, asked: [["start", "start", "it"]] });
});

/** The checks of the lines `board` with the set-up start `setUp`: `start` and `line` are the answers, or throw. */
async function lines(board: KeptBoard, setUp: string | null, start: string | null | Error, line: string | null | Error) {
  const asked: unknown[] = [], unchecked: unknown[] = [];
  const say = async (what: string | BroughtLine, answer: string | null | Error) => {
    asked.push(what);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const problem = await linesProblem(board, setUp, { start: s => say(s, start), line: l => say(l, line) },
                                     e => { unchecked.push(e); });
  return { problem, asked, unchecked };
}

test("a link's main line is checked whole, at the board's start and komi, and no variation is", async () => {
  const board = { ...TREE, start: "s" };
  assert.deepEqual(await lines(board, "s", null, "move 2 is illegal"),
                   { problem: "move 2 is illegal", asked: ["s", { main: ["a", "b", "c"], start: "s", komi: 2 }], unchecked: [] });
  assert.deepEqual(await lines(TREE, null, "not asked", null),
                   { problem: null, asked: [{ main: ["a", "b", "c"], start: undefined, komi: 2 }], unchecked: [] });
});

test("a start refused: its line is not asked. No moves: the start alone", async () => {
  assert.deepEqual(await lines(TREE, "s", "no game can reach its start", null),
                   { problem: "no game can reach its start", asked: ["s"], unchecked: [] });
  assert.deepEqual(await lines(EMPTY, null, null, "not asked"), { problem: null, asked: [], unchecked: [] });
});

test("an engine that failed in the main line's check refuses nothing: the board opens, and the page gets the failure", async () => {
  const failure = new EngineFailed("error", new Error("unreachable"));
  const { problem, unchecked } = await lines(TREE, null, null, failure);
  assert.deepEqual([problem, unchecked], [null, [failure]]);
  await assert.rejects(lines(TREE, "s", failure, null), e => e === failure); // a start that was not checked, as before
});

test("a link's or a file's refused main line refuses the board, and counts as rejected", async () => {
  for (const kind of ["link", "file"] as const) {
    const { problem, counts, asked } = await checked({ kind, board: TREE }, undefined, "move 2 is illegal");
    assert.deepEqual([problem, counts, asked], ["move 2 is illegal", "rejected", [["line", "a", "b", "c"]]], kind);
  }
  // A record's own check has its moves already
  assert.deepEqual((await checked({ kind: "record", record: "moves", board: TREE }, undefined, null)).asked, [["record", "moves"]]);
});
