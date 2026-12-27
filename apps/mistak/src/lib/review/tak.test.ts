// Checks Tak's game for the shared packages: the position from the engine's fields, what a move did, the moves' numbers,
// the flat margin, the record's own results and the game's ending in words. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { GamePosition } from "../board/described.ts";
import { emptyBoard } from "../game/tps.ts";
import { withKomi } from "@abstractclass/analysis/game.ts";
import { review } from "@abstractclass/analysis/model.ts";
import { endingText, fmtMargin, lineMovers, numberOf, ownResult, parseMove, positionOf, SIZES, tak,
         type ReviewData } from "./tak.ts";

/** The engine's fields of a position of 5x5, with the stacks, the flats, the ply and the end that a test gives. */
const fields = (over: Partial<GamePosition> = {}): GamePosition => ({
  position: "x5/x5/x5/x5/x5 1 1", size: 5, mover: "white", ply: 0, moveNumber: 1, drawClock: 0, stacks: {},
  reserves: { white: { stones: 21, capstones: 1 }, black: { stones: 21, capstones: 1 } }, flats: { white: 0, black: 0 },
  outcome: null, move: null, flattened: null, ...over,
});

test("a position: the flat counts are the scores, the plies the count, with the reserves and the mover", () => {
  const p = positionOf(fields({ mover: "black", ply: 3, flats: { white: 2, black: 1 }, stacks: { a1: [["white", "flat"]] },
                                reserves: { white: { stones: 19, capstones: 1 }, black: { stones: 20, capstones: 0 } } }));
  assert.deepEqual([p.player, p.count, p.scores, p.over, p.result], [1, 3, [2, 1], false, undefined]);
  assert.deepEqual(p.reserves, [{ stones: 19, capstones: 1 }, { stones: 20, capstones: 0 }]);
  assert.equal(p.squares[0].length, 1);
  // The komi that the analysis adds goes to the scores only: the cards and the image show the flats on top
  const komi = withKomi(p, 2);
  assert.deepEqual([komi.scores, komi.flats], [[2, 3], [2, 1]]);
});

test("a road and the 50-ply rule give the position's own result; a flat ending is a result by the scores", () => {
  const road = positionOf(fields({ outcome: { winner: "black", kind: "road win", result: "0-R" } }));
  assert.deepEqual([road.over, road.result], [true, { winner: 1, words: "Black won by a road" }]);
  const clock = positionOf(fields({ outcome: { winner: null, kind: "50-ply draw", result: "1/2-1/2" } }));
  assert.deepEqual(clock.result, { winner: null, words: "A draw by the 50-ply rule" });
  for (const kind of ["flat win", "flat tie"] as const) {
    const flat = positionOf(fields({ outcome: { winner: kind === "flat win" ? "white" : null, kind, result: "F-0" } }));
    assert.deepEqual([flat.over, flat.result], [true, undefined]);
  }
});

test("a move played: its player, and whether it covered an opponent's piece on the position before it", () => {
  const stacks: GamePosition["stacks"] = { a1: [["white", "flat"]], b1: [["black", "flat"]] };
  const covers = (name: string, before: Partial<GamePosition>) => tak.played(name, fields(before), fields()).covers;
  assert.equal(covers("a1>", { ply: 4, stacks }), true);
  assert.equal(covers("a1+", { ply: 4, stacks }), false); // onto an empty square
  assert.equal(covers("c3", { ply: 4, stacks }), false); // a placement
  // A capstone that flattens its own player's wall covers no opponent's piece
  const walls: GamePosition["stacks"] = { a1: [["white", "capstone"]], b1: [["white", "wall"]] };
  assert.equal(tak.played("a1>", fields({ ply: 4, stacks: walls }), fields({ flattened: true })).covers, false);
  assert.equal(covers("b1<", { ply: 5, mover: "black", stacks }), true); // Black's move onto White's flat
  assert.equal(tak.played("b1<", fields({ mover: "black", stacks }), fields()).player, 1);
});

test("the notation's numbers: White's and Black's move after it share one", () => {
  assert.deepEqual([0, 1, 2, 22, 23].map(numberOf), [{ turn: 1, first: true }, { turn: 1, first: false },
    { turn: 2, first: true }, { turn: 12, first: true }, { turn: 12, first: false }]);
  assert.deepEqual(lineMovers({ player: 1 }, 3), [1, 0, 1]);
});

test("the sizes keep their own empty boards, so that 5x5's and 6x6's stored results stay apart", () => {
  assert.deepEqual(SIZES, [{ name: "5x5", start: emptyBoard(5) }, { name: "6x6", start: emptyBoard(6) }]);
  assert.notEqual(SIZES[0].start, SIZES[1].start);
  assert.equal(tak.sizes, SIZES);
});

test("a move's name is its one spelling", () => {
  assert.deepEqual(["a1", "Fa1", "1a1>1", "3c3>12*", "Cc4'"].map(parseMove), ["a1", "a1", "a1>", "3c3>12", "Cc4"]);
  assert.throws(() => parseMove("a1→"), /^Error: "a1→": the arrow → is not read/);
  assert.throws(() => parseMove("a9?"), { message: '"a9?" is not a move, a number or a result' });
});

test("the flat margin with its unit, on the half-flat grid", () => {
  assert.deepEqual([2, 1, 1.5, 0.5, 15].map(fmtMargin), ["2 flats", "1 flat", "1.5 flats", "0.5 flats", "15 flats"]);
});

test("the record's own results: a road, the flat count, a resignation or time, a draw; none for *", () => {
  assert.deepEqual(ownResult("R-0"), { winner: 0, words: "White won by a road" });
  assert.deepEqual(ownResult("0-F"), { winner: 1, words: "Black won by the flat count" });
  assert.deepEqual(ownResult("1-0"), { winner: 0, words: "White won: Black resigned or ran out of time" });
  assert.deepEqual(ownResult("1/2-1/2"), { winner: null, words: "A draw" });
  assert.equal(ownResult("*"), undefined);
  assert.equal(ownResult(null), undefined);
});

/** A game's data as endingText reads it: its moves, its positions' counts and ends, its final scores and its ending. */
function data(moves: number, last: { over: boolean; result?: { winner: 0 | 1 | null; words: string } },
              scores: [number, number], result: string | null, start = 0): ReviewData {
  const positions = Array.from({ length: moves + 1 }, (_, i) => ({ count: start + i, over: false, ...(i === moves ? last : {}) }));
  return { moves: Array(moves).fill("a1"), positions, result: { blue: scores[0], red: scores[1] },
           ending: { result, own: ownResult(result) } } as unknown as ReviewData;
}

/** The ending's words, with the end rule that the model gives for the last position. */
const words = (...game: Parameters<typeof data>) => endingText(data(...game), game[1].over);

test("the ending: the rules' result, the flat count with the komi, the record's own, or an unfinished game (*)", () => {
  assert.equal(words(30, { over: true, result: { winner: 0, words: "White won by a road" } }, [9, 8], "R-0"),
               "White won by a road");
  // A flat win: 12 flats to 10, with a komi of 2.5 for Black
  assert.equal(words(50, { over: true }, [12, 12.5], "0-F"), "Black won by 0.5 flats");
  assert.equal(words(50, { over: true }, [12, 12], "1/2-1/2"), "A draw");
  assert.equal(words(24, { over: false }, [5, 6], "0-1"), "Black won: White resigned or ran out of time");
  assert.equal(words(23, { over: false }, [5, 6], "*"), "Unfinished after White's move 12");
  assert.equal(words(24, { over: false }, [5, 6], null), "Unfinished after Black's move 12");
  // From a set-up start with Black to move at move 7 (13 plies before it)
  assert.equal(words(1, { over: false }, [5, 6], "*", 13), "Unfinished after Black's move 7");
  assert.equal(words(0, { over: false }, [0, 0], "*"), "Unfinished: no move played");
});

/** A game of two moves, 9 flats to 3, with a position for each of `ends`: whether the rules ended the game there. */
const twoMoves = (result: string, ...ends: boolean[]) => ({
  players: { blue: "White", red: "Black" }, result: { blue: 9, red: 3 }, moves: [0, 1].map(player => ({ player, edge: null })),
  positions: ends.map((over, count) => ({ over, count, scores: [9, 3] })), analysis: [], ending: { result, own: ownResult(result) },
}) as unknown as ReviewData;

test("the ending agrees with the model's end rule: a record cut short, a resignation or time, the rules' end", () => {
  const words = (data: ReviewData) => endingText(data, review(tak, data, "margin").endedByRules);
  assert.equal(words(twoMoves("*", false, false, false)), "Unfinished after Black's move 1");
  // PTN writes a resignation and a loss on time the same way
  assert.equal(words(twoMoves("1-0", false, false, false)), "White won: Black resigned or ran out of time");
  assert.equal(words(twoMoves("0-1", false, false, false)), "Black won: White resigned or ran out of time");
  assert.equal(words(twoMoves("F-0", false, false, true)), "White won by 6 flats");
});

test("the model alone says whether the rules ended the game, also where no position stands after the last move", () => {
  const data = twoMoves("1-0", false, false);
  assert.equal(endingText(data, true), "White won by 6 flats");
  assert.equal(endingText(data, false), "White won: Black resigned or ran out of time");
  assert.equal(endingText(twoMoves("*", false, false), true), "White won by 6 flats");
  assert.equal(endingText(twoMoves("*", false, false), false), "Unfinished after Black's move 1");
});
