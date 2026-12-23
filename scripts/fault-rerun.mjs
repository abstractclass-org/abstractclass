// The Tests workflow's rerun of the cases that a machine fault failed (abscls-ch8v.1). On GitHub's Windows runner, a
// page's request for a chunk of the site's code sometimes fails with net::ERR_NO_BUFFER_SPACE (Windows' WSAENOBUFS).
// The page then shows "Part of this page did not load", and the case fails. The fault is the runner's, not the
// branch's. This is the rule of the planning repository's scripts/site_suite.py, `--rerun-failed`, for one job.
//
//   node scripts/fault-rerun.mjs REPORT -- COMMAND...
//
// Run it after COMMAND failed. COMMAND is the Playwright command that wrote the JSON report REPORT. The script reads
// each failed case of REPORT and that case's page log (tests/page-log.ts attaches it as "page-log"). It reruns the
// failed cases once only when each of them has a machine fault in its page log (MACHINE_FAULT), when the report has
// no error outside the cases, when each case that did not fail ran with the page log (tests/page-log-reporter.ts
// fails the run for one that did not), when no case skipped itself in a run with CI set (tests/skip-reporter.ts fails
// the run for one, and the rerun would lose it), and when at most MAX_RERUN cases failed. The rerun is COMMAND with
// --last-failed, so it runs the failed cases, the cases that a failure left unrun (of their beforeAll, or of an earlier
// case of their serial group), and no other. Its JSON report has REPORT's name with "-rerun" before ".json". Before
// the rerun, the script copies test-results to test-results-first: the rerun empties test-results, and the first
// failures' screenshots and page logs stay as evidence.
//
// It exits 0 only when each of those cases passed on the rerun and the rerun's command exited 0. Else it exits 1: a
// failure with no fault, too many failures, a report that it cannot read, or a rerun that fails again. It prints its
// summary, and adds it to the job's summary (GITHUB_STEP_SUMMARY). It writes `rerun=none`, `rerun=passed` or
// `rerun=failed` to the step's outputs (GITHUB_OUTPUT). Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, readFileSync, rmSync } from "node:fs";

/** A machine fault in a page log: a request that failed on the machine's sockets, not on the site. ERR_ADDRESS_IN_USE
 *  on a loopback request is Windows' WSAEADDRINUSE (no free ephemeral port): a site-suite run had it in a chunk's
 *  request (abscls-ch8v.1). The words are those of site_suite.py's MACHINE_FAULT in the planning repository, and its
 *  test reads them from this line, `export const MACHINE_FAULT = /.../;` (abscls-ch8v.2): keep the line whole. */
export const MACHINE_FAULT = /request failed: (\S+ \S+): net::(ERR_NO_BUFFER_SPACE|ERR_NETWORK_CHANGED|ERR_ADDRESS_IN_USE)\b/;

/** The most failed cases that the rerun takes. On Windows the sweep's longest case ("layout of a review") took 2.9 to
 *  3.4 minutes, and the next ones about 1.3. So a rerun of three cases takes about 6 to 7 minutes, and about 9 on a
 *  slow runner. The sweep's job without a rerun takes 37 to 41 minutes. It took 43 on a slow runner, when the sweep had
 *  fewer cases. So it stays inside its limit of 75. The other parts' longest cases took 3.6, 3.0 and 2.5 minutes on a
 *  slow runner, in jobs shorter than the sweep's. The cases that a failure leaves unrun are not counted here, and they
 *  add little: the one file with a beforeAll or a serial group, cyanotype-review.spec.ts, takes about half a minute. A
 *  rerun that reached the limit would end the job as cancelled, with no artifacts. More failed cases than this are
 *  seldom one fault. */
export const MAX_RERUN = 3;

/** Each test of a Playwright JSON report: { file, line, title, test }. The title joins the describe blocks' titles
 *  and the test's with " › ", as Playwright's list reporter does. */
function tests(report) {
  const out = [];
  const walk = (suite, path) => {
    for (const spec of suite.specs ?? [])
      for (const test of spec.tests ?? [])
        out.push({ file: spec.file ?? suite.file, line: spec.line, title: [...path, spec.title].join(" › "), test });
    for (const child of suite.suites ?? []) walk(child, [...path, child.title]);
  };
  for (const top of report.suites ?? []) walk(top, []); // a file's suite: its title is the file's name
  return out;
}

/** A failed test's machine fault, "net::ERR_NO_BUFFER_SPACE at GET <url>", or null. `read` gives a file's text. */
function faultOf(test, read) {
  for (const result of test.results ?? [])
    for (const attachment of result.attachments ?? []) {
      if (attachment.name !== "page-log" || !attachment.path) continue;
      let text;
      try { text = read(attachment.path); } catch { continue; }
      const m = MACHINE_FAULT.exec(text);
      if (m) return `net::${m[2]} at ${m[1]}`;
    }
  return null;
}

/** A case that did not fail but ran without the page log (its annotation "page-log"). tests/page-log-reporter.ts
 *  fails the run for it at the run's end, on the console only: the JSON report does not show that failure, and the
 *  rerun of the other cases would not repeat it. */
const withoutPageLog = test => test.status !== "skipped" && test.status !== "unexpected" &&
  (test.results ?? []).some(r => r.status !== "skipped" && !(r.annotations ?? []).some(a => a.type === "page-log"));

/** A case that skipped itself, by the rule of tests/skip-reporter.ts, which fails the run for it on the console only,
 *  as the page log's check does. A case that did not run after a failure is "skipped" too, but was expected to pass. */
const skippedItself = test => test.status === "skipped" && test.expectedStatus === "skipped";
const didNotRun = test => test.status === "skipped" && test.expectedStatus !== "skipped";

/** The decision on a failed run's report: { failures: [{ file, line, title, fault }], notRun: [{ file, line, title }],
 *  rerun, why }. The skip check works only with CI set (`ci`). */
export function plan(report, read, ci = Boolean(process.env.CI)) {
  const all = tests(report);
  const failures = all.filter(t => t.test.status === "unexpected")
    .map(({ file, line, title, test }) => ({ file, line, title, fault: faultOf(test, read) }));
  const notRun = all.filter(t => didNotRun(t.test)).map(({ file, line, title }) => ({ file, line, title }));
  const errors = report.errors?.length ?? 0;
  const noLog = all.filter(t => withoutPageLog(t.test)).length;
  const skips = ci ? all.filter(t => skippedItself(t.test)).length : 0;
  const noFault = failures.filter(f => !f.fault).length;
  const why = failures.length === 0 ? "no case failed: Playwright's output above says why"
    : errors ? `the report has ${plural(errors, "error")} outside the cases`
    : noLog ? `${plural(noLog, "case")} ran without the page log, which fails the run (tests/page-log-reporter.ts)`
    : skips ? `${plural(skips, "case")} skipped, which fails the run (tests/skip-reporter.ts)`
    : noFault ? `${plural(noFault, "failed case")} had no machine fault`
    : failures.length > MAX_RERUN ? `${failures.length} cases failed, and the rerun takes at most ${MAX_RERUN}`
    : "";
  return { failures, notRun, rerun: !why, why };
}

/** The rerun's result: { passed, still }, where still holds the cases of `cases` that did not pass on the rerun. Each
 *  must pass (status "expected") in the rerun's report, and the rerun's command must exit 0. */
export function rerunResult(cases, again, code) {
  const passed = new Set(tests(again).filter(t => t.test.status === "expected").map(key));
  const still = cases.filter(c => !passed.has(key(c)));
  return { passed: code === 0 && still.length === 0, still };
}

const key = ({ file, line, title }) => `${file}:${line} › ${title}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A command's words as one line for the shell: a word with other characters than these goes in double quotes. */
const shellLine = words => words.map(w => /^[\w.,/=:@+-]+$/.test(w) ? w : JSON.stringify(w)).join(" ");

function main(argv) {
  const [reportPath, dash, ...command] = argv;
  if (!reportPath || dash !== "--" || command.length === 0) {
    console.error("usage: node scripts/fault-rerun.mjs REPORT -- COMMAND...");
    return 2;
  }
  const lines = ["### Rerun of the cases that a machine fault failed (scripts/fault-rerun.mjs)"];
  /** The step's end: its summary, its output `rerun=STATE`, and its exit code, 0 only after a rerun that passed. */
  const finish = state => {
    console.log(lines.join("\n"));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `rerun=${state}\n`);
    return state === "passed" ? 0 : 1;
  };
  const readReport = path => JSON.parse(readFileSync(path, "utf8"));
  let first;
  try { first = readReport(reportPath); } catch (e) {
    lines.push(`No rerun: the report ${reportPath} cannot be read (${e.message}).`);
    return finish("none");
  }
  // The page logs are in test-results: read them before the rerun empties it.
  const decision = plan(first, path => readFileSync(path, "utf8"));
  // A blank line before each paragraph: in Markdown, a line just after a list item joins that item.
  lines.push("", "First failures:", ...decision.failures.map(f => `- ${key(f)}: ${f.fault ?? "no machine fault"}`), "");
  if (decision.notRun.length) lines.push("Cases that a failure left unrun (their beforeAll, or a serial group): " +
    `${decision.notRun.length}.${decision.rerun ? " The rerun takes them too." : ""}`, "");
  if (!decision.rerun) {
    lines.push(`No rerun: ${decision.why}. The job fails.`);
    return finish("none");
  }
  rmSync("test-results-first", { recursive: true, force: true });
  if (existsSync("test-results")) cpSync("test-results", "test-results-first", { recursive: true });
  const rerunPath = reportPath.replace(/(\.json)?$/, "-rerun.json");
  rmSync(rerunPath, { force: true });
  const start = Date.now();
  const run = spawnSync(shellLine([...command, "--last-failed"]), {
    shell: true, stdio: "inherit", env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: rerunPath },
  });
  const cases = [...decision.failures, ...decision.notRun], n = cases.length;
  const head = `Rerun of ${plural(n, "case")} (${((Date.now() - start) / 60_000).toFixed(1)} min, exit ${run.status})`;
  let again;
  try { again = readReport(rerunPath); } catch (e) {
    lines.push(`${head}: its report ${rerunPath} cannot be read (${e.message}). The job fails.`);
    return finish("failed");
  }
  const result = rerunResult(cases, again, run.status);
  lines.push(`${head}: ${n - result.still.length} of ${n} passed.`,
    ...result.still.map(f => `- did not pass: ${key(f)}`), "",
    result.passed ? "The job passes on the rerun: a machine fault failed the first run."
      : "The job fails: the rerun did not pass.");
  return finish(result.passed ? "passed" : "failed");
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
