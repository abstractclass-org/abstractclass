// Tests of apps/hedgeschool/tests/skip-reporter.ts (abscls-jxc5.35). Node reads the .ts file as it is. The cases and
// results have the shapes that Playwright 1.63 gave a reporter in a real run of each form of a skip.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import SkipReporter from "../apps/hedgeschool/tests/skip-reporter.ts";

/** A case as a reporter gets it. Its title path is the root, the project, the file, the describes and its own title. */
const caseOf = (line, titles, expectedStatus = "passed", annotations = []) => ({
  id: `case-${line}`, location: { file: join(process.cwd(), "tests", "notices.spec.ts"), line },
  titlePath: () => ["", "chromium", "notices.spec.ts", ...titles], expectedStatus, annotations,
});
const result = (status, annotations = []) => ({ status, annotations });

/** What the reporter prints at the run's end and the status that it gives, for a run of these ends ([case, result]),
 *  with CI set to `ci` ("" for unset). `status` is the run's own. */
async function run(ci, ends, status = "passed") {
  const before = process.env.CI;
  const original = console.error;
  let printed = "";
  console.error = text => { printed += text; };
  try {
    if (ci) process.env.CI = ci; else delete process.env.CI;
    const reporter = new SkipReporter();
    for (const [c, r] of ends) reporter.onTestEnd(c, r);
    return { verdict: await reporter.onEnd({ status }), printed };
  } finally {
    console.error = original;
    if (before === undefined) delete process.env.CI; else process.env.CI = before;
  }
}
const nothing = { verdict: undefined, printed: "" };

const why = [{ type: "skip", description: "Mistak has no Practice" }];
const skipCase = caseOf(41, ["ONNX Runtime", "is not blocked on Mistak"], "skipped", why);
const skipEnd = [skipCase, result("skipped", why)];

test("with CI set, a case that skipped itself fails a run that passed, and the report names it", async () => {
  const { verdict, printed } = await run("1", [skipEnd]);
  assert.deepEqual(verdict, { status: "failed" });
  assert.match(printed, /1 case\(s\) skipped themselves/);
  assert.match(printed, /tests\/notices\.spec\.ts:41 "ONNX Runtime > is not blocked on Mistak": Mistak has no Practice/);
  assert.match(printed, /CI allows no skip/);
});

test("the same skip without CI fails nothing and prints nothing", async () => {
  assert.deepEqual(await run("", [skipEnd]), nothing);
});

test("a run with no skip passes, with CI set", async () => {
  assert.deepEqual(await run("1", [[caseOf(1, ["x"]), result("passed")], [caseOf(2, ["y"]), result("failed")]]), nothing);
});

test("after a failure in a serial group, a case that did not run is no skip, and a test.skip(title, fn) is one", async () => {
  // The runner gives both results the status "skipped" and no annotation: only the case tells them apart.
  const serial = { type: "serial" };
  const failed = [caseOf(50, ["group", "first"], "passed", [serial]), result("failed", [serial])];
  const notRun = [caseOf(60, ["group", "second"], "passed", [serial]), result("skipped")];
  const skip = [caseOf(70, ["group", "third"], "skipped", [serial, { type: "skip" }]), result("skipped")];
  assert.deepEqual(await run("1", [failed, notRun], "failed"), nothing);
  const { verdict, printed } = await run("1", [failed, notRun, skip], "failed");
  assert.equal(verdict, undefined, "a failed run keeps its own status, and the report still prints");
  assert.match(printed, /1 case\(s\).*\n.*:70 "group > third": the skip gives no reason/);
});

test("test.fixme() counts, with its reason", async () => {
  const fixme = [{ type: "fixme", description: "no board yet" }];
  const { verdict, printed } = await run("1", [[caseOf(7, ["a fixme"], "skipped", fixme), result("skipped", fixme)]]);
  assert.deepEqual(verdict, { status: "failed" });
  assert.match(printed, /notices\.spec\.ts:7 "a fixme": no board yet/);
});

test("a retry's last result decides", async () => {
  assert.deepEqual(await run("1", [skipEnd, [{ ...skipCase, expectedStatus: "passed" }, result("passed")]]), nothing);
});

test("each reporter list in tests.yml names every check reporter of playwright.config.ts: it replaces the config's", () => {
  const read = path => readFileSync(join(import.meta.dirname, "..", path), "utf8");
  const checks = [...read("apps/hedgeschool/playwright.config.ts").matchAll(/"(\.\/tests\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(checks.includes("./tests/skip-reporter.ts"), "the config runs the skip check");
  const lists = [...read(".github/workflows/tests.yml").matchAll(/--reporter[= ](\S+)/g)]
    .map(m => m[1].replace(/["']/g, "").split(","));
  assert.ok(lists.length > 0, "the workflow has a reporter list: the layout sweep on Windows");
  for (const list of lists)
    for (const check of checks) assert.ok(list.includes(check), `--reporter=${list.join(",")} does not name ${check}`);
});
