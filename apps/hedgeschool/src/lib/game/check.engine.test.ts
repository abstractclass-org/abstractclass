// Checks a set-up start that the engine cannot read (check.ts), by the site's engine on the CPU in Node: the player gets
// the engine's refusal, and no error report goes (checkReport.ts). Without the files of static/engine, this test fails
// (engineTests.ts). Run: npm test.
import assert from "node:assert/strict";
import { join } from "node:path";
import { nodeRules } from "@abstractclass/engine/nodeRules.ts";
import { engineTests } from "@abstractclass/engine/testing/engineTests.ts";
import { reportCheck } from "@abstractclass/site/checkReport.ts";
import { answeredStartProblem } from "./check.ts";

const APP = join(import.meta.dirname, "..", "..", "..");
const { engineTest } = engineTests(APP);

engineTest("a position that does not read is refused in the engine's words, with no report", async () => {
  const rules = await nodeRules(APP), reports: unknown[] = [];
  for (const [position, words] of [
    ["A10-D10,D10-E13* Q10-T10 r2 5-3 1", /^the scores field is Blue's\/Red's: 5-3/],
    ["A10-D99 - b1 0/0 0", /^not an edge: A10-D99/],
  ] as const) {
    const problem = await answeredStartProblem(rules, position).catch(e => { reportCheck(e, x => reports.push(x)); throw e; });
    assert.match(problem!, words);
  }
  assert.deepEqual(reports, []);
});
