// Playwright's test with the page log: each page error, console error, failed request, HTTP error and page crash in
// the browser's contexts while the case runs, with the time since the case started. A case that fails gets the log as
// the file page-log.txt in its folder of test-results, which keeps it after the run, so that a failure that happens
// only under load keeps its evidence (abscls-z0jz). A case that passes writes nothing. A spec file takes it in place of
// @playwright/test's own: `import { expect, test } from "./page-log.ts"`. `npm run check:all` refuses a spec that does
// not, and a helper module that takes Playwright's own test (scripts/spec-page-log.mjs). At run time, the reporter
// tests/page-log-reporter.ts fails the run when a case ran without the page log.
//
// The worker's reader (pageLogReader) reads each context of the browser from the worker's start: the case's own, a
// context that the case makes (browser.newContext, browser.newPage) and a context that a beforeAll made. It gives each
// event to the case that runs when the event comes (test.info()). The beforeAll of a file runs in the first case's
// Before Hooks, so the first case's log also has what the beforeAll's pages did, at times before 0 s. An event after
// the case's end (its context's close, an afterAll) goes in no log. When a case fails before its page log starts (a
// beforeAll that fails), the reader writes the case's lines when the worker ends: page-log.txt is then in the case's
// folder, with no attachment. Playwright's trace keeps the same events, but it also writes each response's body, the
// engine's files too, for every case.
import { writeFile } from "node:fs/promises";
import { test as base, type BrowserContext, type ConsoleMessage, type Page, type Request, type Response,
  type TestInfo, type WebError } from "@playwright/test";

export { expect } from "@playwright/test";
export type { BrowserContext, Locator, Page, Request } from "@playwright/test";

/** The annotation that the page log gives each case that it reads: the reporter's check. */
export const PAGE_LOG = "page-log";

/** One event of a page, at its time (Date.now()). */
interface Line { time: number; text: string }

/** The lines of the cases that the worker runs: each case takes its own at its end. */
interface Reader { take(info: TestInfo): Line[] }

/** The log's text: each line with its time since `start`, in seconds. */
const logText = (lines: Line[], start: number, head = "") => head + (lines.length === 0 ? "(nothing)" :
  lines.map(({ time, text }) => `${((time - start) / 1000).toFixed(1)} s  ${text}`).join("\n"));

export const test = base.extend<{ pageLog: void }, { pageLogReader: Reader }>({
  pageLogReader: [async ({ browser }, use) => {
    // The lines of each case whose log is not written yet, and the cases whose page log has ended
    const open = new Map<TestInfo, Line[]>(), ended = new WeakSet<TestInfo>();
    const log = (text: string) => {
      let info: TestInfo;
      try { info = base.info(); } catch { return; } // between two cases: no case owns the event
      if (ended.has(info)) return;
      let lines = open.get(info);
      if (!lines) open.set(info, lines = []);
      lines.push({ time: Date.now(), text });
    };
    // A script that did not load gives a page error with no text: the failed request's line names it.
    const onError = (e: WebError) => log(`page error: ${e.error().stack || e.error().message || e.error().name}`);
    const onConsole = (m: ConsoleMessage) => {
      if (m.type() === "error") log(`console error: ${m.text()} (${m.location().url})`);
    };
    const onFailed = (r: Request) => log(`request failed: ${r.method()} ${r.url()}: ${r.failure()?.errorText}`);
    const onResponse = (r: Response) => {
      if (r.status() >= 400) log(`HTTP ${r.status()}: ${r.request().method()} ${r.url()}`);
    };
    const onCrash = () => log("the page crashed");
    const onPage = (page: Page) => page.on("crash", onCrash);
    const readContext = (c: BrowserContext) => {
      c.on("weberror", onError).on("console", onConsole).on("requestfailed", onFailed).on("response", onResponse)
        .on("page", onPage);
      c.pages().forEach(onPage);
    };
    browser.contexts().forEach(readContext);
    browser.on("context", readContext);
    await use({
      take(info) {
        ended.add(info);
        const lines = open.get(info) ?? [];
        open.delete(info);
        return lines;
      },
    });
    browser.off("context", readContext);
    // A case that failed before its page log started: a beforeAll's failure. Its lines are the beforeAll's.
    for (const [info, lines] of open) {
      if (info.status === info.expectedStatus || lines.length === 0) continue;
      await writeFile(info.outputPath("page-log.txt"), logText(lines, lines[0].time,
        "The case failed before its page log started, in its file's beforeAll. Times from the first line.\n"));
    }
  }, { scope: "worker", auto: true }],

  pageLog: [async ({ pageLogReader }, use, testInfo) => {
    testInfo.annotations.push({ type: PAGE_LOG });
    const start = Date.now();
    await use();
    const lines = pageLogReader.take(testInfo);
    if (testInfo.status !== testInfo.expectedStatus) {
      // A file, not an attachment's body: Playwright writes no body to test-results, and its list cuts it short.
      const path = testInfo.outputPath("page-log.txt");
      const before = lines.some(line => line.time < start)
        ? "Times before 0 s: before the case started, in its file's beforeAll or a beforeEach.\n" : "";
      await writeFile(path, logText(lines, start, before));
      await testInfo.attach("page-log", { path, contentType: "text/plain" });
    }
  }, { auto: true }],
});
