// Checks the error report of an engine that failed in a check (checkReport.ts). Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { inSiteWords } from "./engineLines.ts";
import { reportCheck } from "./checkReport.ts";

test("an engine that failed in a check sends one `load` report, with the engine's own error as its cause", () => {
  const trap = new Error("RuntimeError: unreachable"), sent: [unknown, string][] = [];
  const failed = inSiteWords(new EngineFailed("error", trap), "StampDuty");
  reportCheck(failed, (e, kind) => sent.push([e, kind]));
  assert.deepEqual(sent, [[failed, "load"]]);
  assert.equal((sent[0][0] as Error).cause, trap);
});

test("any other failure of a way in sends no report: the rules' refusal, a record not read, a game not kept", () => {
  const sent: unknown[] = [];
  for (const e of [new Error("the move 3 is not legal"), "a text", null, undefined]) reportCheck(e, x => sent.push(x));
  assert.deepEqual(sent, []);
});
