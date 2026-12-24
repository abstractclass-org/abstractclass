// A game's analysis as the review reads it (model.ts, reviewDataOf), for the Review tab (GameAnalysis.data) and for the
// home board's scenes (homeScene.ts): the positions that confirm a Great, by move and by turn, and the opening book's
// values. The game's turns are of one or two moves, as Enclosure's. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewDataOf, turnFrom, type Analysis } from "./model.ts";
import type { Player } from "./game.ts";
import { wordFields, words, type Words } from "./testing/game.ts";

/** A game of four turns: a alone, then b and c, then d and e, then f alone. */
const PLAYED = ([["a", 0], ["b", 1], ["c", 1], ["d", 0], ["e", 0], ["f", 1]] as [string, Player][])
  .map(([edge, player]) => ({ edge, player }));
const POSITIONS = Array.from({ length: PLAYED.length + 1 }, (_, k) => words.position({ ...wordFields(k), scores: [k, 10 * k] }));
const PLAYERS = { blue: "Ann", red: "Bob" };

/** An analysis whose candidates are the moves `edges`, the first choice first. */
const analysis = (...edges: string[]): Analysis<string> =>
  ({ blueWin: 0.5, visits: 512, lead: 0, candidates: edges.map(edge => ({ edge, visits: 100, blueWin: 0.5, lead: 0 })) });
/** The engine's results: at each position the played move, the next move of the game, then another move. */
const OWN = POSITIONS.map((_, i) => analysis(PLAYED[i]?.edge ?? "z", PLAYED[i + 1]?.edge ?? "y", `x${i}`));
/** The result after a move from a position, which names both. */
const after = (i: number, name: string) => analysis(`${i} ${name}`);
const names = (list: (Analysis<string> | undefined)[] | undefined) => list?.map(a => a?.candidates[0].edge);

test("the turn that opens with a move: one move or two, and none in a turn's middle or after the game", () => {
  assert.deepEqual(PLAYED.map((_, i) => turnFrom<Words>(PLAYED, i)),
                   [["a"], ["b", "c"], undefined, ["d", "e"], undefined, ["f"]]);
  assert.equal(turnFrom<Words>(PLAYED, PLAYED.length), undefined);
  assert.equal(turnFrom<Words>([], 0), undefined);
});

test("a timeout is a move of its turn: the second one, or the turn's only one", () => {
  // As in "4. N9-Q10 pass 5. pass 6. …": the first timeout ends a turn after one move, the second takes a whole turn
  const played = ([["a", 0], [null, 0], [null, 1], ["b", 0]] as [string | null, Player][])
    .map(([edge, player]) => ({ edge, player }));
  assert.deepEqual(played.map((_, i) => turnFrom<Words>(played, i)), [["a", null], undefined, [null], ["b"]]);
});

test("the positions that confirm a Great: after each move's second choice, and after each turn's other candidate", () => {
  const data = reviewDataOf<Words>(words, { players: PLAYERS, positions: POSITIONS, played: PLAYED, own: OWN }, after);
  // The game's last move has none
  assert.deepEqual(names(data.seconds), ["0 b", "1 c", "2 d", "3 e", "4 f", undefined]);
  // By turn: the first candidate that is not a move of the turn. The last turn has none
  assert.deepEqual(names(data.others), ["0 b", "1 x1", undefined, "3 x3", undefined, undefined]);
  assert.deepEqual(data.result, { blue: 6, red: 60 }, "the scores after the last move");
  assert.equal(data.players, PLAYERS);
  assert.equal(data.analysis, OWN);
  assert.ok(!("searched" in data) && !("ending" in data), "no book and no ending were given");
});

test("a position that the engine did not analyze confirms nothing", () => {
  const own = OWN.map((a, i) => (i === 1 ? undefined : a));
  const data = reviewDataOf<Words>(words, { players: PLAYERS, positions: POSITIONS, played: PLAYED, own }, after);
  assert.deepEqual(names(data.seconds)?.slice(0, 3), ["0 b", undefined, "2 d"]);
  assert.deepEqual(names(data.others)?.slice(0, 2), ["0 b", undefined]);
});

test("how the game ended goes to the review as it was given", () => {
  const ending = { result: "b+R", termination: "resignation" };
  const data = reviewDataOf<Words>(words, { players: PLAYERS, positions: POSITIONS, played: PLAYED, own: OWN, ending }, after);
  assert.equal(data.ending, ending);
});

test("the opening book's values judge its positions, and the engine's own results stay beside them", () => {
  const held = analysis("book"), book = [undefined, held];
  const data = reviewDataOf<Words>(words, { players: PLAYERS, positions: POSITIONS, played: PLAYED, own: OWN, book }, after);
  assert.deepEqual(data.analysis, OWN.map((a, i) => (i === 1 ? held : a)));
  assert.equal(data.searched, OWN);
  // The confirmations go by the engine's choices, not by the book's
  assert.equal(names(data.seconds)?.[1], "1 c");
  assert.equal(names(data.others)?.[1], "1 x1");
});
