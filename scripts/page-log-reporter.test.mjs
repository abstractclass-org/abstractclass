// Tests of the list of page errors in apps/hedgeschool/tests/page-log-reporter.ts (abscls-leapi). Node reads the .ts
// file as it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import PageLogReporter, { PAGE_ERROR, PAGE_LOG } from "../apps/hedgeschool/tests/page-log-reporter.ts";

const caseOf = (line, title) => ({
  location: { file: join(process.cwd(), "tests", "x.spec.ts"), line },
  titlePath: () => ["", "chromium", "x.spec.ts", title],
});
const passed = (...errors) => ({
  status: "passed", steps: [],
  annotations: [{ type: PAGE_LOG }, ...errors.map(description => ({ type: PAGE_ERROR, description }))],
});

/** What the reporter prints at the run's end and the status that it gives, for a run of these ends ([case, result]). */
async function run(ends) {
  const original = console.log;
  let printed = "";
  console.log = text => { printed += text; };
  try {
    const reporter = new PageLogReporter();
    for (const [c, r] of ends) reporter.onTestEnd(c, r);
    return { verdict: await reporter.onEnd({ status: "passed" }), printed };
  } finally {
    console.log = original;
  }
}

test("a case that passed with page errors is listed, each error once with its count, and the run passes", async () => {
  const { verdict, printed } = await run([
    [caseOf(3, "quiet"), passed()],
    [caseOf(9, "loud"), passed("Error: a\n    at f (x.js:1:2)", "Error: b", "Error: b")],
  ]);
  assert.equal(verdict, undefined);
  assert.equal(printed, [
    "\nThe page log: 1 case(s) passed with a page error. This fails nothing:",
    '  tests/x.spec.ts:9 "loud"',
    "    1 x Error: a",
    "          at f (x.js:1:2)",
    "    2 x Error: b",
  ].join("\n"));
});

test("a run with no page error prints no list", async () => {
  assert.deepEqual(await run([[caseOf(3, "quiet"), passed()]]), { verdict: undefined, printed: "" });
});
