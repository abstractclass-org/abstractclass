// The made-up tries of learning from mistakes that the browser tests play on Cyanotype
// (apps/hedgeschool/tests/cyanotype-learn-data.ts): each has the verdict that its spec expects, at the best turn of the
// review file that the spec opens: a made-up one or the engine's own. Hedge School's are in
// apps/hedgeschool/src/lib/review/learnTries.test.ts, whose header says why.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { moverOf } from "@abstractclass/analysis/turns.ts";
import { BAD_TRY, BEST, EDIT_START, FIRST_MOVE_RIGHT, GAME_TURN, GOOD_TRY, OFF_TRY, RED_BAD_TRY, RED_START, RED_TRIES, RING_ON_1,
         TRIES, TWIN, TWO_ORDERS, learnFile } from "../../../../hedgeschool/tests/cyanotype-learn-data.ts";
import { wrongTries, type LearnCase, type LearnSite } from "../../../../hedgeschool/tests/learn-verdicts.ts";
import { FIXTURE_DATA } from "../board/fixtures.ts";
import type { Hand } from "../board/position.ts";
import { parseMove } from "../game/notation.ts";
import { parseRecord } from "../game/record.ts";
import { blueprints, handAfter, type Blueprints } from "./blueprints.ts";

/** The hands after a game's moves, from the engine's hands at the start: an edit changes the mover's, and a placement
 *  none. Two edits that give one hand are one move (afterKey). */
function handsAfter(moves: string[]): { blueprints: [Hand, Hand] } {
  const hands: [Hand, Hand] = [...FIXTURE_DATA.fixtures.find(f => !f.moves.length)!.position.blueprints];
  moves.map(parseMove).forEach((move, n) => {
    const { player } = moverOf(n);
    if (move.kind === "edit") hands[player] = handAfter(hands[player], move) as unknown as Hand;
  });
  return { blueprints: hands };
}

const site: LearnSite<Blueprints> = { game: blueprints, movesOf: record => parseRecord(record).moves, position: handsAfter };
const start = EDIT_START;
const CASES: LearnCase[] = [
  { spec: "cyanotype-learn.spec.ts, the engine's own best turn", start, file: learnFile("stored", { tries: TRIES }),
    tries: [["BAD_TRY", BAD_TRY, "refused"], ["GOOD_TRY", GOOD_TRY, "accepted"], ["BEST in the other order", BEST.toReversed(), "best"]] },
  { spec: "cyanotype-learn.spec.ts (one height) and layout.spec.ts, FIRST_MOVE_RIGHT", start,
    file: learnFile("stored", { tries: TRIES, first: FIRST_MOVE_RIGHT }),
    tries: [["OFF_TRY", OFF_TRY, null], ["BAD_TRY", BAD_TRY, "refused"], ["GAME_TURN", GAME_TURN, "game"], ["GOOD_TRY", GOOD_TRY, "accepted"]] },
  // This spec plays first moves only, which have no verdict: the case holds that the game's turn is still a mistake
  // where the best turn is the made-up one
  { spec: "cyanotype-learn.spec.ts, RING_ON_1", start, file: learnFile("stored", { first: RING_ON_1 }), tries: [] },
  ...TWO_ORDERS.map(({ side, turn, best, first, points }): LearnCase => (
    { spec: `cyanotype-learn.spec.ts, TWO_ORDERS, ${side}'s turn ${turn} with ${points} points`, start: 2 * turn - 3,
      file: learnFile("whole", { first }), tries: [["the best turn in the other order", best.toReversed(), "best"]] })),
  { spec: "cyanotype-learn.spec.ts, RED_TRIES", start: RED_START, file: learnFile("whole", { tries: RED_TRIES }),
    tries: [["RED_BAD_TRY", RED_BAD_TRY, "refused"]] },
  { spec: "cyanotype-learn.spec.ts, TWIN", start: TWIN.start, file: learnFile("twin", TWIN.file),
    tries: [["TWIN.turn", TWIN.turn, "best"]] },
];

for (const c of CASES) {
  test(`${c.spec}: each try has the verdict that the spec expects`, () => {
    assert.deepEqual(wrongTries(site, c), []);
  });
}
