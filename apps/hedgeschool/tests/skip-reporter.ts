// The skip check (abscls-jxc5.35), a reporter of playwright.config.ts. Playwright counts a skip as no failure. With CI
// set, this reporter names each case that skipped itself, and fails the run that passed otherwise. The rule, and what to
// do with a red run: docs/hosting.md, "A run that is red by a skip".
//
// A case skipped itself when its result is "skipped" and Playwright expected that: each form of test.skip() and
// test.fixme() sets the case's expectedStatus. A case that did not run after a failure (of its beforeAll, or of an
// earlier case of its serial group) is "skipped" too, but it was expected to pass. The result's annotations do not tell
// the two apart: a test.skip("title", fn) after such a failure has its annotation on the case only.
import { relative } from "node:path";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

export default class SkipReporter implements Reporter {
  /** A line for each case that skipped itself, by the case's id: a retry's result replaces the earlier one. */
  private readonly skips = new Map<string, string>();

  onTestEnd(test: TestCase, result: TestResult) {
    this.skips.delete(test.id);
    if (result.status !== "skipped" || test.expectedStatus !== "skipped") return;
    const file = relative(process.cwd(), test.location.file).replaceAll("\\", "/");
    const reason = test.annotations.find(a => a.type === "skip" || a.type === "fixme")?.description;
    // titlePath(): the root, the project and the file, then the describes and the case's own title
    this.skips.set(test.id, `${file}:${test.location.line} "${test.titlePath().slice(3).join(" > ")}": ` +
      (reason || "the skip gives no reason"));
  }

  async onEnd(result: FullResult): Promise<{ status?: FullResult["status"] } | undefined> {
    if (!process.env.CI || this.skips.size === 0) return;
    console.error([
      `\nThe skip check: ${this.skips.size} case(s) skipped themselves, and a skipped case tests nothing:`,
      ...[...this.skips.values()].map(s => `  ${s}`),
      "Make each case run in CI (give the address or the condition that it waits for), or delete it: CI allows no skip.",
    ].join("\n"));
    return result.status === "passed" ? { status: "failed" } : undefined;
  }
}
