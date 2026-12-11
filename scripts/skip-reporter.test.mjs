// Tests of apps/hedgeschool/tests/skip-reporter.ts (abscls-jxc5.35). Node reads the .ts file as it is. The node:test run
// of check-all's step json-keys runs this file (`node --test "scripts/*.test.mjs"`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import SkipReporter, { skipOf } from "../apps/hedgeschool/tests/skip-reporter.ts";

const site = join(import.meta.dirname, "../apps/hedgeschool");

/** A case of a run, as Playwright gives it to a reporter: its file's path from the root, the project and the file in
 *  the title path, then the describes' titles and its own. */
const caseOf = (id, line, ...titles) => ({
  id, location: { file: join(process.cwd(), "tests", "notices.spec.ts"), line },
  titlePath: () => ["", "chromium", "notices.spec.ts", ...titles],
});
const result = (status, annotations = []) => ({ status, annotations });

/** The text that the reporter prints at the run's end, and the status that it gives, for a run of these ends, with CI
 *  set to `ci` ("" for unset). `passed` is the run's own status. */
async function run(ci, ends, passed = "passed") {
  const before = process.env.CI;
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    if (ci) process.env.CI = ci; else delete process.env.CI;
    const reporter = new SkipReporter();
    for (const [c, r] of ends) reporter.onTestEnd(c, r);
    const verdict = await reporter.onEnd({ status: passed });
    return { verdict, printed: errors.join("\n") };
  } finally {
    console.error = original;
    if (before === undefined) delete process.env.CI; else process.env.CI = before;
  }
}

const skipCase = caseOf("a", 41, "ONNX Runtime", "is not blocked on Mistak");
const skipEnd = [skipCase, result("skipped", [{ type: "skip", description: "Mistak has no Practice" }])];

test("with CI set, a case that skipped itself fails a run that passed, and the report names it", async () => {
  const { verdict, printed } = await run("1", [skipEnd]);
  assert.deepEqual(verdict, { status: "failed" });
  assert.match(printed, /1 case\(s\) skipped themselves/);
  assert.match(printed, /tests\/notices\.spec\.ts:41 "ONNX Runtime > is not blocked on Mistak": Mistak has no Practice/);
  assert.match(printed, /CI allows no skip/);
});

test("the same skip without CI fails nothing and prints nothing", async () => {
  const { verdict, printed } = await run("", [skipEnd]);
  assert.equal(verdict, undefined);
  assert.equal(printed, "");
});

test("a run with no skip passes, with CI set", async () => {
  const { verdict, printed } = await run("1", [[caseOf("a", 1, "x"), result("passed")], [caseOf("b", 2, "y"), result("failed")]]);
  assert.equal(verdict, undefined);
  assert.equal(printed, "");
});

test("a case that did not run after a failed case of its serial group is no skip", async () => {
  // The runner marks it "skipped" with no annotation; the failed case before it is the failure.
  const notRun = [caseOf("b", 60, "group", "second"), result("skipped")];
  assert.equal(skipOf(...notRun), null);
  const { verdict, printed } = await run("1", [[caseOf("a", 50, "group", "first"), result("failed")], notRun], "failed");
  assert.equal(verdict, undefined);
  assert.equal(printed, "");
});

test("test.fixme() counts, with no reason given, and a run that failed keeps its own status", async () => {
  const fixme = [caseOf("c", 7, "a fixme"), result("skipped", [{ type: "fixme" }])];
  assert.equal(skipOf(...fixme).reason, "test.fixme() gives no reason");
  const { verdict, printed } = await run("1", [fixme], "failed");
  assert.equal(verdict, undefined, "a failed run stays failed, and the report still prints");
  assert.match(printed, /tests\/notices\.spec\.ts:7 "a fixme": test\.fixme\(\) gives no reason/);
});

test("an annotation that is no skip does not count, and a retry's last result decides", async () => {
  assert.equal(skipOf(caseOf("d", 3, "x"), result("skipped", [{ type: "slow" }])), null);
  const { verdict } = await run("1", [skipEnd, [skipCase, result("passed")]]);
  assert.equal(verdict, undefined);
});

/** The names that a --reporter list of tests.yml must hold: each check reporter of playwright.config.ts's list. */
const checkReporters = readFileSync(join(site, "playwright.config.ts"), "utf8").match(/\.\/tests\/[\w-]+-reporter\.ts/g);

test("playwright.config.ts names the page log's check and the skip check", () => {
  assert.deepEqual([...new Set(checkReporters)].sort(), ["./tests/page-log-reporter.ts", "./tests/skip-reporter.ts"]);
});

test("each --reporter list of tests.yml names every check reporter of the config, as a list replaces the config's", () => {
  const workflow = readFileSync(join(import.meta.dirname, "../.github/workflows/tests.yml"), "utf8");
  const lists = [...workflow.matchAll(/--reporter[= ](\S+)/g)].map(m => m[1].replace(/["']/g, "").split(","));
  assert.ok(lists.length > 0, "the workflow has a --reporter list: the layout sweep on Windows");
  for (const list of lists)
    for (const reporter of new Set(checkReporters))
      assert.ok(list.includes(reporter), `--reporter=${list.join(",")} does not name ${reporter}`);
});
