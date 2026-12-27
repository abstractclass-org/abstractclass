// Checks a position that the notation's reader refuses, in each check by the engine's rules (recordCheck.ts): the
// player gets the refusal in the reader's words, and no error report goes (checkReport.ts). The engine's rules worker is
// a stand-in, which such a position never reaches. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EngineWorker } from "@abstractclass/engine/client.ts";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { reportCheck } from "@abstractclass/site/checkReport.ts";
import { parseRecord } from "../game/record.ts";
import { answeredStartProblem, recordProblem, rulesBy, startChecked } from "./recordCheck.ts";

/** A rules worker whose every request fails with `error`. */
const failing = (error: Error) => {
  const fail = async () => { throw error; };
  return rulesBy({ describe: fail, describeGame: fail } as unknown as EngineWorker);
};
const unasked = failing(new Error("the engine got the position"));

/** Positions that do not read, each with the reader's words. The last one reads, but not in the engine's form. */
const UNREAD: [string, string][] = [
  ["- - -|-|- -|-|- b1 5-3 0", '"5-3" is not two scores (Blue\'s, then Red\'s, such as 0/24)'],
  ["0,0x - -|-|- -|-|- b1 0/0 0",
   '"0,0x" is not a cell of Blue\'s cells (a cell is q,r, then s for a star or w for a wall)'],
  ["-300,0;211,4 - -|-|- -|-|- b1 0/0 0",
   "the cells are 512 hexes from end to end, and the engine takes at most 511"],
];

/** What `check` answers, and the error reports that the page's catch sends for it. */
async function told(check: Promise<string | null>): Promise<{ problem: string | null; reports: unknown[] }> {
  const reports: unknown[] = [];
  const problem = await check.catch(e => { reportCheck(e, x => reports.push(x)); return `failed: ${e.message}`; });
  return { problem, reports };
}

for (const [position, words] of UNREAD) {
  test(`a position that does not read is refused in the reader's words, with no report: ${words}`, async () => {
    const refused = { problem: words, reports: [] };
    assert.deepEqual(await told(answeredStartProblem(unasked, position, "it")), refused);
    // A record whose Position tag holds it, with a move
    const record = parseRecord(`[Position "${position.replaceAll('"', "")}"]\n\n1. 1:-1,1>2:0,-1 *`);
    assert.deepEqual(await told(recordProblem(unasked, record)), refused);
    assert.deepEqual(await startChecked(unasked, position), { refused: words, check: null }); // the board editor's
  });
}

test("an engine that fails on a position that reads is no refusal, and its report goes", async () => {
  const trap = new Error("RuntimeError: unreachable"), position = "0,0 - -|-|- -|-|- b1 0/0 0";
  const { reports } = await told(answeredStartProblem(failing(trap), position, "it"));
  assert.equal(reports.length, 1);
  assert.ok(reports[0] instanceof EngineFailed && reports[0].cause === trap);
});

test("a fault of the site's code as it reads a position is no refusal, and its report goes", async () => {
  const { problem, reports } = await told(answeredStartProblem(unasked, null as unknown as string, "it"));
  assert.match(problem!, /^failed: /);
  assert.equal(reports.length, 1);
  assert.ok(reports[0] instanceof EngineFailed && reports[0].cause instanceof TypeError);
});
