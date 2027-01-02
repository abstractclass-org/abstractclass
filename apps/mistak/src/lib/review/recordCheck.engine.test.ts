import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineError } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { takeRecord } from "../game/record.ts";
import { engineTest, nodeRules } from "./nodeRules.ts";
import { answeredStartProblem, endOf, engineProblem, lineProblem, recordChecked, startChecked } from "./recordCheck.ts";

// A record's check by the engine's rules (recordCheck.ts) on hand-made games of 5x5: a road in 5 turns, a capstone that
// flattens a wall, a false flattening mark, a move that the rules refuse, a reserve tag that is not the engine's, and
// set-up starts that the engine refuses or that no game reaches. The engine runs on the CPU in Node from the site's
// static/engine: without its files, these tests fail (engineTests.ts).
const FIVE = '[Size "5"]\n\n';
/** White's road along the first row: Black places White's first flat at a1 (the swap opening). */
const ROAD = "1. e5 a1 2. b1 a2 3. c1 a3 4. d1 a4 5. e1";

engineTest("the rules confirm a record, give each flattening and the end of the game", async () => {
  const rules = await nodeRules();
  const road = await recordChecked(rules, takeRecord(FIVE + ROAD + " R-0"));
  assert.deepEqual(road, { problem: null, flattens: Array(9).fill(false),
                           outcome: { winner: "white", kind: "road win", result: "R-0" } });
  // A capstone onto Black's wall flattens it: the mark is true, and a mark that the record leaves out is no problem
  const capstone = "1. e5 a1 2. Cb1 Sc1 3. b1>";
  assert.deepEqual((await recordChecked(rules, takeRecord(FIVE + capstone + "*"))).flattens,
                   [false, false, false, false, true]);
  assert.equal((await recordChecked(rules, takeRecord(FIVE + capstone))).problem, null);
  // The marks ' and " are read and not checked
  assert.equal((await recordChecked(rules, takeRecord(FIVE + "1. e5' a1\" 2. b1'' a2"))).problem, null);
});

engineTest("a false flattening mark refuses the record", async () => {
  const rules = await nodeRules();
  assert.equal((await recordChecked(rules, takeRecord(FIVE + "1. e5 a1 2. b1 c1 3. b1<*"))).problem,
               "Move 5 (b1<*), in turn 3, has the mark *, but the move flattens no wall.");
});

engineTest("a move that the rules refuse names the record's move", async () => {
  const rules = await nodeRules();
  assert.equal((await recordChecked(rules, takeRecord(FIVE + "1. e5 a1 2. b1 b1"))).problem,
               "Move 4 (b1), in turn 2, is not legal in its position: b1 is not empty. Check the record from there.");
  // After the road, the game is over
  assert.equal((await recordChecked(rules, takeRecord(FIVE + ROAD + " b2"))).problem,
               "Move 10 (b2), in turn 5, is not legal in its position: the game is over. Check the record from there.");
  // From a set-up start, the record numbers its moves from the start's number
  const black = takeRecord('[TPS "x5/x5/x5/x5/1,2,x3 2 2"]\n\n2... a1');
  assert.equal((await recordChecked(rules, black)).problem,
               "Move 1 (a1), in turn 2, is not legal in its position: a1 is not empty. Check the record from there.");
});

engineTest("the main line of a link or a file: the move that the rules refuse, with no record to check", async () => {
  const rules = await nodeRules(), start = "x5/x5/x5/x5/x5 1 1", road = ["e5", "a1", "b1", "a2", "c1", "a3", "d1", "a4", "e1"];
  assert.equal(await lineProblem(rules, { main: road, start, komi: 2 }), null);
  assert.equal(await lineProblem(rules, { main: ["e5", "a1", "b1", "b1"], start }),
               "Move 4 (b1), in turn 2, is not legal in its position: b1 is not empty.");
  assert.equal(await lineProblem(rules, { main: [...road, "b2"], start }),
               "Move 10 (b2), in turn 5, is not legal in its position: the game is over.");
  // From a set-up start, the start's number and player
  assert.equal(await lineProblem(rules, { main: ["a1"], start: "x5/x5/x5/x5/1,2,x3 2 2" }),
               "Move 1 (a1), in turn 2, is not legal in its position: a1 is not empty.");
});

test("an engine that fails says nothing of a link's main line", async () => {
  const fails = async () => { throw new Error("unreachable"); };
  await assert.rejects(lineProblem({ describe: fails, describeGame: fails }, { main: ["a1"], start: "x5/x5/x5/x5/x5 1 1" }),
                       e => e instanceof EngineFailed);
});

engineTest("the reserve tags must be the engine's reserve of the size", async () => {
  const rules = await nodeRules();
  const tags = '[Size "5"]\n[Flats "21"]\n[Caps "1"]\n[Flats2 "21"]\n\n';
  assert.equal((await recordChecked(rules, takeRecord(tags + ROAD))).problem, null);
  const { problem, about } = await recordChecked(rules, takeRecord('[Size "6"]\n[Flats "21"]\n\n1. a1'));
  assert.equal(problem, `the Flats tag "21" must be 30, each player's stones on 6 × 6`);
  assert.equal(about, undefined); // the start can be the wrong one of the two: it gives the size
  // The size of a TPS tag's board, and the reserve of the empty board, not of the start
  assert.equal((await recordChecked(rules, takeRecord('[TPS "x5/x5/x5/x5/1,2,x3 2 2"]\n[Caps1 "0"]\n\n2... c1')))
    .problem, `the Caps1 tag "0" must be 1, each player's capstones on 5 × 5`);
});

engineTest("a record from a TPS gets the position check first", async () => {
  const rules = await nodeRules();
  // White's capstone in the opening: no game reaches the start, and the move after it is not checked
  const opening = takeRecord('[TPS "x5/x5/x5/x5/1C,2,x3 1 2"]\n\n2. a1');
  assert.equal((await recordChecked(rules, opening)).problem, "no game can reach its start. White has no flat stone "
    + "on the board, but the swap opening places a flat of each colour: no flat becomes a wall or a capstone, and no "
    + "piece leaves the board.");
  // A start that the engine cannot hold: its words, then its other reasons
  const caps = takeRecord('[TPS "1C,1C,x3/x5/x5/x5/2,2,x3 2 5"]\n\n5... c1');
  assert.equal((await recordChecked(rules, caps)).problem, "White has 2 capstones on the board, more than the 1 that a "
    + "5x5 game gives each player. White has no flat stone on the board, but the swap opening places a flat of each "
    + "colour: no flat becomes a wall or a capstone, and no piece leaves the board.");
});

engineTest("a start alone: the engine's refusal, its check with the squares, or nothing wrong", async () => {
  const rules = await nodeRules();
  const unreached = await startChecked(rules, "x5/x5/x5/x5/1C,2,x3 1 2");
  assert.equal(unreached.refused, null);
  assert.deepEqual(unreached.reply?.check?.reasons.map(r => [r.code, r.squares]), [["opening", ["a1"]]]);
  assert.match((await answeredStartProblem(rules, "x5/x5/x5/x5/1C,2,x3 1 2", "it"))!, /^no game can reach it\. White has no flat/);
  assert.equal(await answeredStartProblem(rules, "x5/x5/x5/x5/1,2,x3 1 2", "it"), null);
  assert.equal((await startChecked(rules, "x8/x8/x8/x8/x8/x8/x8/x8 1 1")).refused, "this build reads boards up to 6x6");
  assert.equal((await startChecked(rules, "x5/x5 1 1")).refused,
               "the board has 2 rows: Tak's boards are 3 x 3 to 6 x 6");
});

// Only a failure thrown sends an error report (@abstractclass/site's checkReport.ts): a refusal is an answer
engineTest("a position that does not read is refused in the engine's words, and is no failure", async () => {
  const rules = await nodeRules();
  for (const [position, words] of [
    ["x5/x5/x5/x5/x4,3 1 1", '"3" is not a stack: its pieces are 1 (White) and 2 (Black), from the bottom up'],
    ["x5/x5/x5/x5/x5 5-3 1", 'the player to move is 1 (White) or 2 (Black), not "5-3"'],
  ])
    assert.equal(await answeredStartProblem(rules, position, "it"), words);
});

test("the end that the page shows: the rules' result counts, and the record's other result is named", () => {
  const road = { winner: "white", kind: "road win", result: "R-0" } as const;
  assert.deepEqual(endOf({ result: "R-0" }, road), { result: "R-0", byRules: road, differs: null });
  assert.deepEqual(endOf({ result: "F-0" }, road), { result: "R-0", byRules: road, differs: "F-0" });
  assert.deepEqual(endOf({ result: null }, road), { result: "R-0", byRules: road, differs: null });
  assert.deepEqual(endOf({ result: "*" }, road), { result: "R-0", byRules: road, differs: null });
  // A resignation or a time loss: the rules do not end the game, and the record's result stands
  assert.deepEqual(endOf({ result: "1-0" }, null), { result: "1-0", byRules: null, differs: null });
  assert.deepEqual(endOf({ result: "*" }, null), { result: null, byRules: null, differs: null });
});

test("an engine's refusal of a move names the record's move only for the moves' field", () => {
  const words = (i: number, why: string) => `move ${i}, ${why}`;
  assert.equal(engineProblem(new EngineError({ id: "g", error: "move 0: a1 is not empty", field: "moves" }), words),
               "move 0, a1 is not empty");
  assert.equal(engineProblem(new EngineError({ id: "d", error: "move 0: no", field: "position" }), words), "move 0: no");
  assert.equal(engineProblem(new Error("the worker stopped")), "the worker stopped");
});
