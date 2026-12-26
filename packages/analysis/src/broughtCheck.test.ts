// Checks why a board brought to the Analysis board cannot open (broughtCheck.ts), with a site's checks that answer as
// the test says. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EngineFailed } from "@abstractclass/engine/startCheck.ts";
import { broughtProblem, type BroughtBoard } from "./broughtCheck.ts";
import { loadFailure } from "./games.ts";

/** The board brought `b`, with the set-up start `setUp`, checked by checks that answer `answer` or throw it: what comes
 *  back, how the failure counts, the checks asked, and the failures given to the page. */
async function checked(b: BroughtBoard<string> | undefined, setUp: string | undefined, answer: string | null | Error) {
  const asked: string[][] = [], failures: unknown[] = [];
  const say = async (...what: string[]) => {
    asked.push(what);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const { problem, error } = await broughtProblem(b, setUp, {
    record: r => say("record", r), start: (s, what) => say("start", s, what),
  }, e => { failures.push(e); return "the site's line"; });
  return { problem, error, counts: error ? loadFailure(error) : null, asked, failures };
}

test("a record refused: its own check alone, with its start, and it counts as rejected", async () => {
  const { problem, error, counts, asked, failures } = await checked({ kind: "record", record: "moves" }, "start", "move 2 is illegal");
  assert.deepEqual([problem, (error as Error).message, counts], ["move 2 is illegal", "move 2 is illegal", "rejected"]);
  assert.deepEqual([asked, failures], [[["record", "moves"]], []]);
});

test("a start refused: a position names itself, and a link or a file names its start", async () => {
  for (const [kind, what] of [["record", "it"], ["position", "it"], ["link", "its start"], ["file", "its start"]] as const) {
    const { problem, counts, asked, failures } = await checked({ kind }, "start", `no game can reach ${what}`);
    assert.deepEqual([problem, counts], [`no game can reach ${what}`, "rejected"], kind);
    assert.deepEqual([asked, failures], [[["start", "start", what]], []], kind);
  }
});

test("an engine that failed in the check: the site's line, its one report, and it counts as the engine's", async () => {
  const failure = new EngineFailed("error", new Error("unreachable"));
  for (const b of [{ kind: "record", record: "moves" }, { kind: "link" }] as const) {
    const { problem, error, counts, failures } = await checked(b, "start", failure);
    assert.deepEqual([problem, counts], ["the site's line", "engine"], b.kind);
    assert.equal(error, failure, b.kind);
    assert.deepEqual(failures, [failure], b.kind);
  }
});

test("nothing to refuse: nothing brought, a standard start, and a record or a start that the engine accepts", async () => {
  const fine = { problem: null, error: null, counts: null, failures: [] };
  assert.deepEqual(await checked(undefined, undefined, "not asked"), { ...fine, asked: [] });
  assert.deepEqual(await checked({ kind: "link" }, undefined, "not asked"), { ...fine, asked: [] });
  assert.deepEqual(await checked({ kind: "record", record: "moves" }, undefined, null), { ...fine, asked: [["record", "moves"]] });
  assert.deepEqual(await checked({ kind: "position" }, "start", null), { ...fine, asked: [["start", "start", "it"]] });
});
