// The skip check (abscls-jxc5.35), a reporter of playwright.config.ts. With CI set, a case that skips itself fails the
// run. Playwright counts a skip as no failure, so a run with one passes and tests nothing there: on 2026-12-01 the first
// run of a Mistak change had 506 cases passed and none failed, and one case had skipped itself. This reporter names each
// such case with its file, line, title and reason, says what to do, and fails the run that passed otherwise.
//
// What counts is a case that skipped itself: test.skip() or test.fixme(), on the case, on its describe, or in its body
// (a beforeEach hook, or the case). Playwright gives such a case the annotation "skip" or "fixme" in the result's
// annotations, and the status "skipped". What does not count:
// - A case that a filter leaves out (--grep, --grep-invert, a file argument, --last-failed). Playwright takes it out of
//   the run before it starts, so no reporter sees it.
// - A case that did not run because an earlier case of its serial group failed. Its status is "skipped" too, but
//   Playwright gives it no annotation: the runner marks it from its list of the remaining cases and sets neither
//   "skip" nor "fixme" (node_modules/playwright/lib/runner, `_failTestWithErrors` with no error). That run is red
//   already, and to call these cases skips would hide the real failure.
//
// It works only with CI set. A worker's short run without Cyanotype's or Mistak's address skips those sites' cases on
// purpose and stays green. Who wants the check outside CI sets CI=1 and both addresses.
//
// A command line's --reporter replaces the config's list: each --reporter list in .github/workflows/tests.yml must name
// this file too (scripts/skip-reporter.test.mjs checks it).
import { relative } from "node:path";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

/** One case that skipped itself. */
export interface Skip {
  /** The case's file, relative to the folder of the run, with forward slashes. */
  file: string;
  line: number;
  /** The describes' titles and the case's own, joined with " > ". */
  title: string;
  /** The reason that the skip gives, or a note that it gives none. */
  reason: string;
}

const SKIP_TYPES = ["skip", "fixme"];

/** The case's skip when its last result skipped itself, else null. */
export function skipOf(test: TestCase, result: TestResult): Skip | null {
  if (result.status !== "skipped") return null;
  const annotation = result.annotations.find(a => SKIP_TYPES.includes(a.type));
  if (!annotation) return null; // not run after a failure in its serial group: no annotation
  return {
    file: relative(process.cwd(), test.location.file).replaceAll("\\", "/"),
    line: test.location.line,
    // titlePath(): the root, the project and the file, then the describes and the case's own title
    title: test.titlePath().slice(3).join(" > "),
    reason: annotation.description || `test.${annotation.type}() gives no reason`,
  };
}

/** The report's lines for these skips. */
export function skipReport(skips: Skip[]): string {
  return [
    `\nThe skip check: ${skips.length} case(s) skipped themselves, and a skipped case tests nothing:`,
    ...skips.map(s => `  ${s.file}:${s.line} "${s.title}": ${s.reason}`),
    "Make each case run in CI (give the address or the condition that it waits for), or delete it: CI allows no skip.",
  ].join("\n");
}

export default class SkipReporter implements Reporter {
  private readonly skips = new Map<string, Skip>();

  onTestEnd(test: TestCase, result: TestResult) {
    // The last result of a case is the one that counts: a retry replaces the earlier ones.
    const skip = skipOf(test, result);
    if (skip) this.skips.set(test.id, skip);
    else this.skips.delete(test.id);
  }

  async onEnd(result: FullResult): Promise<{ status?: FullResult["status"] } | undefined> {
    if (!process.env.CI || this.skips.size === 0) return;
    console.error(skipReport([...this.skips.values()]));
    return result.status === "passed" ? { status: "failed" } : undefined;
  }
}
