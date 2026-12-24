// The page log's check at run time (abscls-sejk), a reporter of playwright.config.ts. The page log
// (tests/page-log.ts) gives each case that it reads the annotation "page-log". A case that ran without it took
// Playwright's own test: by a dynamic import() or require(), or from a helper that gave it under another name. The
// static check (scripts/spec-page-log.mjs) does not see those. This reporter names each such case and its spec file,
// says what to import, and fails the run.
//
// A reporter, not a check in the page log's fixture: the fixture runs only in the cases that take it, so it cannot see
// a case that does not. A reporter sees every case of the run. It cannot change a case's own status, so the case's
// line in the list keeps its result, and the run fails at its end.
//
// A skipped case does not count, and neither does a case that failed before its fixtures started (a beforeAll or a
// worker's fixture that failed, in the case's Before Hooks): such a case fails the run already, and its page log had
// no chance to start.
//
// It also lists, at the run's end, each case that passed with a page error (a script's error, or a promise that failed
// with no catch), with the error's first two lines. The page log gives a case an annotation for each. The list fails
// nothing: tests/page-log.ts says why. A case that did not pass is not in it: a failed one has its page-log.txt.
import type { FullResult, Reporter, TestCase, TestResult, TestStep } from "@playwright/test/reporter";
import { caseName } from "./case-name.ts";

/** The annotation that tests/page-log.ts gives each case that it reads. page-log.ts takes it from here. */
export const PAGE_LOG = "page-log";

/** The annotation that tests/page-log.ts gives a case for each page error, with the error as its description. */
export const PAGE_ERROR = "page-error";

const failedBeforeFixtures = (steps: TestStep[]) =>
  steps.some(step => step.category === "hook" && step.title === "Before Hooks" && step.error);

export default class PageLogReporter implements Reporter {
  private readonly withoutPageLog: string[] = [];
  private readonly withPageErrors: string[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === "passed") this.listPageErrors(test, result);
    if (result.status === "skipped" || result.annotations.some(a => a.type === PAGE_LOG)) return;
    if (failedBeforeFixtures(result.steps)) return;
    this.withoutPageLog.push(caseName(test));
  }

  private listPageErrors(test: TestCase, result: TestResult) {
    const errors = new Map<string, number>(); // each error's text, with its count
    for (const { type, description = "" } of result.annotations) {
      if (type === PAGE_ERROR) errors.set(description, (errors.get(description) ?? 0) + 1);
    }
    if (errors.size === 0) return;
    const rows = [...errors].map(([text, count]) => `    ${count} x ${text.replaceAll("\n", "\n      ")}`);
    this.withPageErrors.push([`  ${caseName(test)}`, ...rows].join("\n"));
  }

  async onEnd(result: FullResult): Promise<{ status?: FullResult["status"] } | undefined> {
    if (this.withPageErrors.length > 0) console.log(
      [`\nThe page log: ${this.withPageErrors.length} case(s) passed with a page error. This fails nothing:`,
        ...this.withPageErrors].join("\n"));
    if (this.withoutPageLog.length === 0) return;
    console.error([
      `\nThe page log: ${this.withoutPageLog.length} case(s) ran without it, so a failure there keeps no page-log.txt:`,
      ...this.withoutPageLog.map(c => `  ${c}`),
      'Each spec file must take test from the page log: import { expect, test } from "./page-log.ts".',
      "A helper must not give it Playwright's own test,",
      "and a spec must not import Playwright by import() or require().",
    ].join("\n"));
    return result.status === "passed" ? { status: "failed" } : undefined;
  }
}
