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
import { relative } from "node:path";
import type { FullResult, Reporter, TestCase, TestResult, TestStep } from "@playwright/test/reporter";

/** The annotation that tests/page-log.ts gives each case that it reads. page-log.ts takes it from here. */
export const PAGE_LOG = "page-log";

const failedBeforeFixtures = (steps: TestStep[]) =>
  steps.some(step => step.category === "hook" && step.title === "Before Hooks" && step.error);

export default class PageLogReporter implements Reporter {
  private readonly withoutPageLog: string[] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    if (result.status === "skipped" || result.annotations.some(a => a.type === PAGE_LOG)) return;
    if (failedBeforeFixtures(result.steps)) return;
    const file = relative(process.cwd(), test.location.file).replaceAll("\\", "/");
    // titlePath(): the root, the project and the file, then the describes and the case's own title
    this.withoutPageLog.push(`${file}:${test.location.line} "${test.titlePath().slice(3).join(" > ")}"`);
  }

  async onEnd(result: FullResult): Promise<{ status?: FullResult["status"] } | undefined> {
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
