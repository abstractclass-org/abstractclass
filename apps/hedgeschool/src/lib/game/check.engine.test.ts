// Checks a record that a link brings to Practice (recordProblem), and a set-up start that the engine cannot read
// (check.ts), by the site's engine on the CPU in Node: the check answers with the engine's refusal. It throws nothing,
// and only a failure thrown sends an error report (checkReport.ts). Without the files of static/engine, this test
// fails (engineTests.ts). Run: npm test.
import assert from "node:assert/strict";
import { join } from "node:path";
import { nodeRules } from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { answeredStartProblem, recordProblem } from "./check.ts";
import { parseRecord, withStart } from "./record.ts";

const APP = join(import.meta.dirname, "..", "..", "..");
const { engineTest } = engineTests(APP);

engineTest("a position that does not read is refused in the engine's words, and is no failure", async () => {
  const rules = await nodeRules(APP);
  for (const [position, words] of [
    ["A10-D10,D10-E13* Q10-T10 r2 5-3 1", /^the scores field is Blue's\/Red's: 5-3/],
    ["A10-D99 - b1 0/0 0", /^not an edge: A10-D99/],
  ] as const)
    assert.match((await answeredStartProblem(rules, position))!, words);
});

engineTest("a record brought to Practice is refused for its start, a move or a cut mark, and else has no problem", async () => {
  const rules = await nodeRules(APP);
  for (const [record, start, words] of [
    ["D10-G10 N11-Q10", null, null],
    ["1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *", null,
     /^Edge 4 \(A10-D9\), in turn 3, is not legal in its position\. Check the record from there\.$/],
    ["1. A10-D9x *", null, /^Edge 1 \(A10-D9x\), in turn 1, has the cut mark, but it cuts nothing\.$/],
    ["D10-G10", "A1-B2,A10-D10 Q10-T10 b1 0/0 0", /^no game can reach its start\. Before the first edge, /],
  ] as const) {
    const problem = await recordProblem(rules, parseRecord(withStart(record, start)));
    if (words) assert.match(problem!, words);
    else assert.equal(problem, null);
  }
});
