import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_RERUN, plan, rerunResult } from "./fault-rerun.mjs";

const script = join(import.meta.dirname, "fault-rerun.mjs");
const FAULT = "0.1 s  request failed: GET http://127.0.0.1:4175/_app/immutable/chunks/BUuhafmE.js: net::ERR_NO_BUFFER_SPACE";
const OTHER = "2.0 s  page error: TypeError: x is undefined";
/** The page log of mistak-review-early.spec.ts:92 in a site-suite run (abscls-ch8v.1): no free ephemeral port. */
const IN_USE = "0.8 s  request failed: GET http://127.0.0.1:4244/_app/immutable/chunks/iH3qAA2z.js: net::ERR_ADDRESS_IN_USE";

/** A case of a Playwright JSON report, with its page log at `log` when it has one. It ran with the page log (its
 *  annotation "page-log") unless `pageLog` is false. */
const spec = (title, line, status, log, pageLog = true) => ({
  title, line, file: "layout.spec.ts",
  tests: [{ status, expectedStatus: "passed", results: [{
    status: status === "expected" ? "passed" : "failed",
    annotations: pageLog ? [{ type: "page-log" }] : [],
    attachments: log ? [{ name: "page-log", path: log, contentType: "text/plain" }] : [],
  }] }],
});
/** A case of status "skipped", as a real report has it after a failure in its serial group: the result has no
 *  annotation, for a skip too. It skipped itself when `expectedStatus` is "skipped", and did not run when "passed". */
const skipped = (title, line, expectedStatus) => ({
  title, line, file: "layout.spec.ts",
  tests: [{ status: "skipped", expectedStatus, results: [{ status: "skipped", annotations: [], attachments: [] }] }],
});
/** A report of layout.spec.ts with these cases. */
const report = (...specs) => ({ suites: [{ title: "layout.spec.ts", file: "layout.spec.ts", specs }], errors: [] });
/** Page logs by path. */
const logs = {
  "faulted.txt": FAULT, "other.txt": OTHER, "in-use.txt": IN_USE,
  "changed.txt": "0.4 s  request failed: GET http://127.0.0.1:4173/_app/immutable/nodes/3.js: net::ERR_NETWORK_CHANGED",
};
const read = path => {
  if (!(path in logs)) throw new Error(`no file ${path}`);
  return logs[path];
};

test("a report whose one failure has a machine fault in its page log gets a rerun", () => {
  const p = plan(report(spec("layout of /", 227, "expected"), spec("layout of a review", 848, "unexpected", "faulted.txt")),
    read);
  assert.equal(p.rerun, true);
  assert.deepEqual(p.failures, [{ file: "layout.spec.ts", line: 848, title: "layout of a review",
    fault: "net::ERR_NO_BUFFER_SPACE at GET http://127.0.0.1:4175/_app/immutable/chunks/BUuhafmE.js" }]);
});

test("each listed fault in a failure's page log gets a rerun", () => {
  for (const [log, fault] of [
    ["faulted.txt", "net::ERR_NO_BUFFER_SPACE at GET http://127.0.0.1:4175/_app/immutable/chunks/BUuhafmE.js"],
    ["in-use.txt", "net::ERR_ADDRESS_IN_USE at GET http://127.0.0.1:4244/_app/immutable/chunks/iH3qAA2z.js"],
    ["changed.txt", "net::ERR_NETWORK_CHANGED at GET http://127.0.0.1:4173/_app/immutable/nodes/3.js"],
  ]) {
    const p = plan(report(spec("a case", 92, "unexpected", log)), read);
    assert.equal(p.rerun, true, log);
    assert.equal(p.failures[0].fault, fault);
  }
});

test("a report whose failure has no machine fault gets no rerun", () => {
  const p = plan(report(spec("layout of a review", 848, "unexpected", "other.txt")), read);
  assert.equal(p.rerun, false);
  assert.equal(p.why, "1 failed case had no machine fault");
  assert.equal(p.failures[0].fault, null);
});

test("a report with a faulted failure and a failure with no fault gets no rerun", () => {
  const p = plan(report(spec("layout of a review", 848, "unexpected", "faulted.txt"),
    spec("layout of /openings", 1040, "unexpected", "other.txt")), read);
  assert.equal(p.rerun, false);
  assert.equal(p.why, "1 failed case had no machine fault");
  assert.deepEqual(p.failures.map(f => Boolean(f.fault)), [true, false]);
});

test("no rerun when a case that passed ran without the page log: its reporter's failure is in no report", () => {
  const p = plan(report(spec("layout of /", 227, "expected", undefined, false),
    spec("layout of a review", 848, "unexpected", "faulted.txt")), read);
  assert.equal(p.rerun, false);
  assert.equal(p.why, "1 case ran without the page log, which fails the run (tests/page-log-reporter.ts)");
  assert.equal(plan(report(skipped("layout of /", 227, "passed"), spec("layout of a review", 848, "unexpected", "faulted.txt")), read).rerun, true,
    "a skipped case has no page log");
});

test("no rerun when a case skipped itself with CI set: the skip check's failure is in no report", () => {
  const first = report(spec("a group's first case", 10, "unexpected", "faulted.txt"),
    skipped("its test.skip(title, fn)", 20, "skipped"));
  const p = plan(first, read, true);
  assert.equal(p.rerun, false);
  assert.equal(p.why, "1 case skipped, which fails the run (tests/skip-reporter.ts)");
  assert.equal(plan(first, read, false).rerun, true, "without CI the skip check does not run");
});

test("a case that did not run after a failed case of its serial group is no skip, and blocks no rerun", () => {
  const p = plan(report(spec("a group's first case", 10, "unexpected", "faulted.txt"),
    skipped("its second case", 20, "passed")), read, true);
  assert.equal(p.rerun, true);
  assert.equal(p.why, "");
  assert.deepEqual(p.notRun, [{ file: "layout.spec.ts", line: 20, title: "its second case" }]);
});

test("the rerun of a serial group passes only when the cases that did not run pass too", t => {
  const first = () => report(spec("a group's first case", 10, "unexpected", "test-results/case/page-log.txt"),
    skipped("its second case", 20, "passed"));
  const whole = runScript(t, first(), report(spec("a group's first case", 10, "expected"), spec("its second case", 20, "expected")), 0);
  assert.equal(whole.status, 0, whole.stdout);
  assert.match(whole.summary, /\n\nCases that a failure left unrun \(their beforeAll, or a serial group\): 1\. The rerun takes them too\.\n/);
  assert.match(whole.summary, /Rerun of 2 cases \([\d.]+ min, exit 0\): 2 of 2 passed\./);
  const lost = runScript(t, first(), report(spec("a group's first case", 10, "expected")), 0);
  assert.equal(lost.status, 1);
  assert.match(lost.summary, /- did not pass: layout\.spec\.ts:20 › its second case/);
});

test("a failure with no page log, or one that cannot be read, has no fault", () => {
  assert.equal(plan(report(spec("a", 1, "unexpected")), read).rerun, false);
  assert.equal(plan(report(spec("a", 1, "unexpected", "gone.txt")), read).rerun, false);
});

test("no rerun for a run with no failed case, an error outside the cases, or more than MAX_RERUN failures", () => {
  assert.match(plan(report(spec("a", 1, "expected")), read).why, /^no case failed/);
  const withError = { ...report(spec("a", 1, "unexpected", "faulted.txt")), errors: [{ message: "a file did not load" }] };
  assert.equal(plan(withError, read).why, "the report has 1 error outside the cases");
  const many = Array.from({ length: MAX_RERUN + 1 }, (_, i) => spec(`case ${i}`, i, "unexpected", "faulted.txt"));
  assert.equal(plan(report(...many), read).rerun, false);
  assert.equal(plan(report(...many.slice(1)), read).rerun, true);
});

test("a describe block's title goes into the case's title", () => {
  const nested = { suites: [{ title: "layout.spec.ts", file: "layout.spec.ts", suites: [
    { title: "the menu", file: "layout.spec.ts", specs: [spec("at 360", 5, "unexpected", "faulted.txt")] }] }] };
  assert.equal(plan(nested, read).failures[0].title, "the menu › at 360");
});

test("the rerun passes only when each first failure passed on it and its command exited 0", () => {
  const failures = plan(report(spec("layout of a review", 848, "unexpected", "faulted.txt")), read).failures;
  const passed = report(spec("layout of a review", 848, "expected"));
  assert.equal(rerunResult(failures, passed, 0).passed, true);
  assert.equal(rerunResult(failures, passed, 1).passed, false);
  const again = rerunResult(failures, report(spec("layout of a review", 848, "unexpected")), 1);
  assert.equal(again.passed, false);
  assert.equal(again.still.length, 1);
  assert.equal(rerunResult(failures, report(), 0).passed, false, "a rerun that ran nothing does not pass");
});

/** The script in a folder of its own, after a run whose report is `first`. The rerun's command is a script that
 *  checks its --last-failed, then writes `again` as its report and exits with `code`. */
function runScript(t, first, again, code) {
  const dir = mkdtempSync(join(tmpdir(), "fault-rerun-"));
  t.after(() => rmSync(dir, { recursive: true }));
  mkdirSync(join(dir, "test-results", "case"), { recursive: true });
  writeFileSync(join(dir, "test-results", "case", "page-log.txt"), FAULT);
  for (const s of first.suites[0].specs) s.tests[0].results[0].attachments.forEach(a => a.path = join(dir, a.path));
  writeFileSync(join(dir, "layout-report.json"), JSON.stringify(first));
  writeFileSync(join(dir, "rerun.mjs"), `import { writeFileSync } from "node:fs";
if (process.argv.at(-1) !== "--last-failed") process.exit(9);
writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, ${JSON.stringify(JSON.stringify(again))});
process.exit(${code});\n`);
  const env = { ...process.env, GITHUB_STEP_SUMMARY: join(dir, "summary.md"), GITHUB_OUTPUT: join(dir, "output") };
  const run = spawnSync(process.execPath, [script, "layout-report.json", "--", "node", "rerun.mjs"],
    { cwd: dir, env, encoding: "utf8" });
  const file = name => { try { return readFileSync(join(dir, name), "utf8"); } catch { return null; } };
  return { status: run.status, stdout: run.stdout, output: file("output"), summary: file("summary.md"),
    kept: file("test-results-first/case/page-log.txt") };
}

test("the script reruns a faulted failure, keeps the first run's files, and passes when the rerun passes", t => {
  const first = report(spec("layout of a review", 848, "unexpected", "test-results/case/page-log.txt"));
  const r = runScript(t, first, report(spec("layout of a review", 848, "expected")), 0);
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.output, "rerun=passed\n");
  assert.equal(r.kept, FAULT);
  assert.match(r.summary, /layout\.spec\.ts:848 › layout of a review: net::ERR_NO_BUFFER_SPACE at GET http/);
  assert.match(r.summary, /fault-rerun\.mjs\)\n\nFirst failures:\n- layout/);
  assert.match(r.summary, /http\S+\n\nRerun of 1 case \([\d.]+ min, exit 0\): 1 of 1 passed\.\n\nThe job passes on the rerun/);
});

test("the script fails the job when the rerun fails again", t => {
  const first = report(spec("layout of a review", 848, "unexpected", "test-results/case/page-log.txt"));
  const r = runScript(t, first, report(spec("layout of a review", 848, "unexpected")), 1);
  assert.equal(r.status, 1);
  assert.equal(r.output, "rerun=failed\n");
  assert.match(r.summary, /- did not pass: layout\.spec\.ts:848 › layout of a review\n\nThe job fails/);
});

test("the script runs no rerun for a failure with no fault, and fails the job", t => {
  const first = report(spec("layout of a review", 848, "unexpected"));
  const r = runScript(t, first, report(spec("layout of a review", 848, "expected")), 0);
  assert.equal(r.status, 1);
  assert.equal(r.output, "rerun=none\n");
  assert.equal(r.kept, null);
  assert.match(r.summary, /: no machine fault\n\nNo rerun: 1 failed case had no machine fault\. The job fails\./);
});
