// The tree of a game's analysis as the browser keeps it (kept.ts): the keys of the positions whose results belong to
// a game or a board. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardAfter, boardOfLine, keptBoardNotice, keptKomiProblem, leftOutNotice, mainLine, openingNotice, positionKeys,
         treeAfter, wholeLines, type KeptBranches, type KeptNode } from "./kept.ts";

const MOVES = ["ab", "cd", "ef"];
const BRANCHES: KeptBranches = { version: 2, nodes: [["ab gh", 0], ["ab gh ef", 1, 1]] };

test("a game's positions: each step of its line, and each variation node", () => {
  assert.deepEqual([...positionKeys(MOVES, BRANCHES)], ["", "ab", "ab cd", "ab cd ef", "ab gh", "ab gh ef"]);
  assert.deepEqual([...positionKeys(MOVES, null)], ["", "ab", "ab cd", "ab cd ef"]);
  // Version 1 kept a variation as its line: each node of it
  const v1 = positionKeys(MOVES, { version: 1, lines: [["ab", "gh", "ef", "ij"]] });
  assert.deepEqual([...v1].slice(4), ["ab gh", "ab gh ef", "ab gh ef ij"]);
});

test("at a komi and from a set-up start, the keys name them before the moves (cache.ts, keyMoves)", () => {
  // Hedge School's design 24: none of a game at komi 0 belongs to a game at a komi
  assert.deepEqual([...positionKeys(MOVES, BRANCHES, -300)].slice(0, 2), ["komi=-300", "komi=-300 ab"]);
  assert.deepEqual([...positionKeys(["ab"], null, 0, "a set-up start")], ["@a_set-up_start", "@a_set-up_start ab"]);
  assert.deepEqual([...positionKeys(["ab"], null, 120.5, "s")], ["@s komi=120.5", "@s komi=120.5 ab"]);
});

test("a kept board's komi beyond the game's limit, either way, is a problem in the record's words; within it, none", () => {
  // Hedge School's design 24: a board kept from a link before the limit's check
  assert.equal(keptKomiProblem(boardOfLine(["ab"], undefined, 6000), 5052), 'its komi "6000" must be from -5,052 to 5,052 points');
  assert.equal(keptKomiProblem(boardOfLine([], undefined, -5052.5), 5052), 'its komi "-5052.5" must be from -5,052 to 5,052 points');
  assert.equal(keptKomiProblem(boardOfLine(["ab"], undefined, 5052), 5052), null);
  assert.equal(keptKomiProblem(boardOfLine(["ab"]), 5052), null);
  assert.equal(keptKomiProblem(null, 5052), null);
  // Where the game gives no limit (Mistak, for a size that its network does not learn), a komi beyond 99,999.5 is a problem
  assert.equal(keptKomiProblem(boardOfLine(["ab"], undefined, -99_999.5), Infinity), null);
  for (const komi of [100_000, -Infinity])
    assert.equal(keptKomiProblem(boardOfLine(["ab"], undefined, komi), Infinity), `its komi "${komi}" must be from -99,999.5 to 99,999.5 points`);
});

test("the notice of a kept board that cannot open names the new board, unless a board brought is on screen", () => {
  const problem = 'its komi "6000" must be from -5,052 to 5,052 points';
  // The kept board alone: a new board opens in its place, and the notice says so
  assert.equal(keptBoardNotice(problem, false), 'The Analysis board cannot open your own analysis: its komi "6000" must be ' +
    "from -5,052 to 5,052 points. A new board is here instead.");
  // A link, an analysis file, New or the Import brings a board that replaces it: no new board is on screen
  assert.equal(keptBoardNotice(problem, true), 'The Analysis board cannot open your own analysis: its komi "6000" must be ' +
    "from -5,052 to 5,052 points.");
  // A problem that ends with its own period keeps one
  assert.equal(keptBoardNotice("it has a komi. The board can analyze only at komi 0.", true),
    "The Analysis board cannot open your own analysis: it has a komi. The board can analyze only at komi 0.");
});

test("the opening's notice: the kept board that cannot open first, then the refusal of a board brought", () => {
  const gone = 'its komi "6000" must be from -5,052 to 5,052 points';
  const KEPT = 'The Analysis board cannot open your own analysis: its komi "6000" must be from -5,052 to 5,052 points.';
  const refused = "The Analysis board cannot load this link: the link is cut.";
  assert.equal(openingNotice(null, null, false), "", "the kept board opens");
  assert.equal(openingNotice(null, null, true), "", "a board brought opens");
  assert.equal(openingNotice(gone, null, false), `${KEPT} A new board is here instead.`);
  assert.equal(openingNotice(gone, null, true), KEPT, "a board brought is on screen, no new board");
  assert.equal(openingNotice(null, refused, false), `${refused} Your own analysis is here instead.`);
  // Both fail: a new board is on screen, not the player's own analysis
  assert.equal(openingNotice(gone, refused, false), `${KEPT} A new board is here instead. ${refused}`);
});

test("lines kept by their ends alone: each node before an end comes from the line's start, in its first line's order", () => {
  // Version 1's lines. Two share the start "ab x", and the third ends on the first one's way
  const lines = [["ab", "x", "y", "z"], ["ab", "w"], ["ab", "x", "v", "u"], ["ab", "x", "y"]];
  const ends: KeptNode[] = [["ab x y z", 0], ["ab w", 1], ["ab x v u", 2], ["ab x y", 3]];
  // A review: "ab" is the game's own move, and no node. "ab x" has the first line's order, before "ab w"
  const review = treeAfter({ version: 1, lines }, [], MOVES);
  assert.deepEqual(review, { version: 2, nodes: [...ends, ["ab x", 0], ["ab x v", 2]] });
  // A board: the main line's moves are nodes too
  const board = boardAfter({ version: 2, nodes: ends, main: [] }, [], {});
  assert.deepEqual(board.nodes, [...ends, ["ab", 0], ["ab x", 0], ["ab x v", 2]]);
});

test("the lines of a review end at the game's own moves, where they leave it late and where a kept node is one", () => {
  const nodes: KeptNode[] = [["ab cd ef gh ij", 0], ["ab cd", 1], ["ab cd kl mn", 2]];
  assert.deepEqual(wholeLines(nodes, MOVES), [...nodes, ["ab cd ef gh", 0], ["ab cd kl", 2]]);
});

/** How often `work` makes a path key or uses one: a push, a slice or a join makes one (tree.ts), and a Set or a Map
 *  finds or takes one, also one made in another way. Every other call of these methods counts too. */
function keyCalls(work: () => void): number {
  const methods: [any, string][] = [[Array.prototype, "push"], [Array.prototype, "join"], [String.prototype, "slice"],
                                    [Set.prototype, "has"], [Set.prototype, "add"], [Map.prototype, "has"],
                                    [Map.prototype, "set"]];
  const own = methods.map(([type, name]) => type[name]);
  let calls = 0;
  // By hand: node:test's mock.method refuses Array.prototype, which is an array
  methods.forEach(([type, name], i) => {
    type[name] = function (...args: unknown[]) { calls++; return own[i].apply(this, args); };
  });
  try { work(); } finally { methods.forEach(([type, name], i) => { type[name] = own[i]; }); }
  return calls;
}

test("a move added to a board makes a few keys for each node, not every key before each node", () => {
  const moves = 400, main = Array.from({ length: moves + 1 }, (_, i) => `m${i}`);
  const kept = boardOfLine(main.slice(0, moves)), add = boardOfLine(main).nodes;
  const calls = keyCalls(() => boardAfter(kept, [{ add, main }], {}));
  assert.ok(calls > moves, `${calls} calls: the count sees the keys`);
  assert.ok(calls < 40 * moves, `${calls} calls for ${moves} moves`); // every key before each node: over 160,000
});

test("a tree's main line goes on along each position's first node: the least order, then the first given", () => {
  const nodes: KeptNode[] = [["b", 1], ["a", 0], ["a x", 3], ["a y", 2], ["a y z", 9], ["b c", 0]];
  assert.deepEqual(mainLine(nodes), ["a", "y", "z"]);
  assert.deepEqual(mainLine(nodes, ["b"]), ["b", "c"], "from a main line given");
  assert.deepEqual(mainLine([["p", 0], ["q", 0]]), ["p"], "of one order: the first given");
  assert.deepEqual([mainLine([]), mainLine([], ["a"])], [[], ["a"]]);
});

test("the notice of what a link or a file lost: once for several moves, after the opening's own, and none for others", () => {
  const link = "This link has a move that the rules do not allow. The board left out that move and the moves after it.";
  assert.equal(leftOutNotice("", "link", ["a b"]), link);
  assert.equal(leftOutNotice("", "file", ["a b", "c"]), link.replace("link", "file"));
  assert.equal(leftOutNotice("The kept board's.", "link", ["a b"]), `The kept board's. ${link}`);
  assert.equal(leftOutNotice("The kept board's.", "link", []), "The kept board's.");
  assert.equal(leftOutNotice("", undefined, ["a b"]), "", "the board kept here says nothing (design 21, item 6)");
});
