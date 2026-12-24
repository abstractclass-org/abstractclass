// The made-up tries of learning from mistakes that the browser tests play on Hedge School (tests/learn-data.ts): each has
// the verdict that its spec expects, at the best turn of the review file that the spec opens: a made-up one or the
// engine's own. So a change of the rule (judgeTry), or of the data, fails here in seconds and not in a browser test
// (tests/learn-verdicts.ts says how). Cyanotype's are in apps/cyanotype/src/lib/review/learnTries.test.ts. A spec that
// makes up a best turn or a try takes a case here.
// Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BAD_TRY, BLUNDER, EDGE_TRIES, FIRST_EDGE_RIGHT, GAME_TURN, GOOD_TRY, OFF_TRY, OTHER_ORDER, SECOND, SHALLOW_TRIES, TRIES, TWO,
         bestTurn, learnFile } from "../../../tests/learn-data.ts";
import { wrongTries, type LearnCase } from "../../../tests/learn-verdicts.ts";
import { parseRecord } from "../game/record.ts";
import { enclosure } from "./enclosure.ts";

const start = BLUNDER;
const CASES: LearnCase[] = [
  { spec: "learn.spec.ts and analytics.spec.ts, the engine's own best turn", start, file: learnFile({ tries: TRIES }),
    tries: [["BAD_TRY", BAD_TRY, "refused"], ["GOOD_TRY", GOOD_TRY, "accepted"], ["OFF_TRY", OFF_TRY, null],
            ["GAME_TURN", GAME_TURN, "game"], ["bestTurn", bestTurn(BLUNDER), "best"]] },
  { spec: "layout.spec.ts, FIRST_EDGE_RIGHT", start, file: learnFile({ tries: TRIES, first: FIRST_EDGE_RIGHT }),
    tries: [["BAD_TRY", BAD_TRY, "refused"], ["GOOD_TRY", GOOD_TRY, "accepted"]] },
  // This spec plays the game's first edge only, which has no verdict: the case holds the best turn that learn-data.ts names
  { spec: "learn.spec.ts, FIRST_EDGE_RIGHT", start, file: learnFile({ first: FIRST_EDGE_RIGHT }),
    tries: [["the best turn", ["G10-J13", "F6-G9"], "best"]] },
  { spec: "learn.spec.ts, SHALLOW_TRIES", start, file: learnFile({ tries: SHALLOW_TRIES }), tries: [["GOOD_TRY", GOOD_TRY, null]] },
  { spec: "learn.spec.ts, no result for a try", start, file: learnFile(), tries: [["GOOD_TRY", GOOD_TRY, null]] },
  { spec: "learn.spec.ts, EDGE_TRIES by edge", start: SECOND, unit: "edge", file: learnFile({ wins: TWO, tries: EDGE_TRIES }),
    tries: [["the first edge of OTHER_ORDER", OTHER_ORDER.slice(0, 1), "refused"]] },
];

for (const c of CASES) {
  test(`${c.spec}: each try has the verdict that the spec expects`, () => {
    assert.deepEqual(wrongTries({ game: enclosure, movesOf: record => parseRecord(record).moves }, c), []);
  });
}
