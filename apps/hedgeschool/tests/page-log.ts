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
// Before Hooks, before the case's page log starts, so the first case's log also has what the beforeAll's pages did, at
// times before 0 s. A beforeEach and an afterEach run while the log is open. The log ends when the case's body and its
// afterEach hooks have ended, before its own context closes. An event after the case's end (an afterAll, the time
// between two cases) goes in no log. When a case fails before its page log starts (a beforeAll that fails), Playwright
// stops the worker in that case's cleanup, and the reader then writes and attaches the case's page-log.txt.
// Playwright's trace keeps the same events, but it also writes each response's body, the engine's files too, for every
// case.
//
// A page error is also a promise that fails with no catch, on a page with PostHog's client too (reportRejections,
// below). A page error fails no case by itself, since a case that blocks a request can cause one by intent. A case that
// allows none listens to `pageerror` and expects no error. For a case that passes, the reporter lists its page errors
// at the run's end.
//
// The route handlers of a case end with it (endRoutes), when its body and its afterEach hooks have ended. A handler
// that still reads a response there fails as its page closes ("Response has been disposed"), and Playwright gives that
// error to the case that is open at that moment (abscls-jxc5.126). An error that a handler throws before that fails the
// case. The case's own context ends in the fixture `context`, just before Playwright closes it. A context that the case
// made ends in the fixture `pageLog`, which also closes it if the case did not. `pageLog` knows such a context by the
// time: it was not there when the fixture started. A context that a beforeAll made was there, so it stays as it is for
// the next case. A context for several cases is therefore made in a beforeAll. The log ends before the routes do: what
// a page does after that is no event of the case. A browser that a case launches itself is not in this.
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { test as base, type BrowserContext, type ConsoleMessage, type Page, type Request, type Response,
  type Route, type TestInfo, type WebError } from "@playwright/test";
import { PAGE_ERROR, PAGE_LOG } from "./page-log-reporter.ts";

export { expect } from "@playwright/test";
export type { BrowserContext, Locator, Page, Request } from "@playwright/test";

/** One event of a page, at its time (Date.now()). `pageError`: the error's own text, when the event is one. */
interface Line { time: number; text: string; pageError?: string }

/** Runs in each page before its scripts: a promise that fails with no catch stays a page error. PostHog's client sets
 *  `window.onunhandledrejection`, and its handler returns false, which cancels the event: the browser then reports no
 *  error, and Playwright's `pageerror` and `weberror` stay silent. Here the handler that a page sets still runs, but
 *  what it returns cancels nothing. The browser reports the error at once, so a page that goes loses none. */
function reportRejections() {
  let handler: typeof window.onunhandledrejection = null;
  Object.defineProperty(window, "onunhandledrejection", {
    configurable: true, enumerable: true, get: () => handler,
    set: value => { handler = typeof value === "function" ? value : null; },
  });
  addEventListener("unhandledrejection", e => { handler?.call(window, e); });
}

/** The log's text: each line with its time since `start`, in seconds. */
const logText = (lines: Line[], start: number, head: string) => head + (lines.length === 0 ? "(nothing)" :
  lines.map(({ time, text }) => `${((time - start) / 1000).toFixed(1)} s  ${text}`).join("\n"));

/** HS_TEST_FONTS: a folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf, to draw the pages in CI's Linux font on another
 *  system, whose own font can be much narrower (Windows' Segoe UI). Each page of the case's context loads them as web
 *  fonts in place of the body's font, with the weights as Linux's fontconfig maps them: the regular up to 549, the
 *  bold from 550. A font that an element sets for itself (Fira Code) stays. A context that a spec makes itself
 *  (browser.newContext) keeps the system's font. The fixture is the case's context, so that it makes no context for a
 *  case that takes none. Unset, nothing changes. */
const TEST_FONTS = process.env.HS_TEST_FONTS;
const testFonts = TEST_FONTS ? ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"]
  .map(file => readFileSync(`${TEST_FONTS}/${file}`).toString("base64")) : null;

/** Ends the route handlers of `context` and of its pages: an error that one throws from now on is caught, and a
 *  request that starts from now on is aborted, so that none goes to a server for want of its handler. Both calls stand
 *  together: Playwright's client changes its list of routes at once, so the browser always has a route. Without the
 *  pages' own route, Playwright lets the requests that a page's handlers hold go on. Nothing waits for the browser's
 *  answer, which a crashed page or one in an endless loop could keep back. */
export function endRoutes(context: BrowserContext) {
  const abort = (route: Route) => route.abort().catch(() => undefined);
  void Promise.allSettled([context, ...context.pages()].flatMap(on =>
    [on.unrouteAll({ behavior: "ignoreErrors" }), on.route("**/*", abort)]));
}

/** The worker's reader: `end` ends a case's log, and `take` ends it and gives its lines. */
interface PageLogReader { end: (info: TestInfo) => void; take: (info: TestInfo) => Line[] }

export const test = base.extend<{ pageLog: void }, { pageLogReader: PageLogReader }>({
  context: async ({ context, pageLogReader }, use, testInfo) => {
    if (testFonts) await context.addInitScript(([regular, bold]) => {
      const add = () => {
        const style = document.createElement("style");
        style.textContent = `@font-face{font-family:"HS test font";src:url(data:font/ttf;base64,${regular});font-weight:100 549}
@font-face{font-family:"HS test font";src:url(data:font/ttf;base64,${bold});font-weight:550 900}
body{font-family:"HS test font" !important}`;
        document.head.append(style);
      };
      if (document.head) add(); else document.addEventListener("DOMContentLoaded", add);
    }, testFonts);
    await use(context);
    pageLogReader.end(testInfo);
    endRoutes(context);
  },
  pageLogReader: [async ({ browser }, use) => {
    // The lines of each case whose log is not written yet, and the cases whose page log has ended
    const open = new Map<TestInfo, Line[]>(), ended = new WeakSet<TestInfo>();
    const log = (text: string, pageError?: string) => {
      let info: TestInfo;
      try { info = base.info(); } catch { return; } // between two cases: no case owns the event
      if (ended.has(info)) return;
      let lines = open.get(info);
      if (!lines) open.set(info, lines = []);
      lines.push({ time: Date.now(), text, pageError });
    };
    // A script that did not load gives a page error with no text: the failed request's line names it.
    const onError = (e: WebError) => {
      const error = e.error().stack || e.error().message || e.error().name;
      log(`page error: ${error}`, error);
    };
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
      // Playwright gives the context here before the case has it, so the script is in place before the first page. It
      // fails only when the context closes first.
      c.addInitScript(reportRejections).catch(() => {});
      c.on("weberror", onError).on("console", onConsole).on("requestfailed", onFailed).on("response", onResponse)
        .on("page", onPage);
      c.pages().forEach(onPage);
    };
    browser.contexts().forEach(readContext);
    browser.on("context", readContext);
    const end = (info: TestInfo) => { ended.add(info); };
    await use({ end, take: info => {
      end(info);
      const lines = open.get(info) ?? [];
      open.delete(info);
      return lines;
    } });
    browser.off("context", readContext);
    // A case that failed before its page log started: a beforeAll's failure. Its lines are the beforeAll's. The
    // attachment lets scripts/site-suite read a machine fault there too.
    for (const [info, lines] of open) {
      if (info.status === info.expectedStatus || lines.length === 0) continue;
      const path = info.outputPath("page-log.txt");
      await writeFile(path, logText(lines, lines[0].time,
        "The case failed before its page log started, in its file's beforeAll. Times from the first line.\n"));
      await info.attach("page-log", { path, contentType: "text/plain" });
    }
  }, { scope: "worker", auto: true }],

  pageLog: [async ({ browser, pageLogReader }, use, testInfo) => {
    testInfo.annotations.push({ type: PAGE_LOG });
    const start = Date.now(), before = new Set(browser.contexts());
    await use();
    const lines = pageLogReader.take(testInfo);
    const made = browser.contexts().filter(c => !before.has(c));
    made.forEach(endRoutes);
    for (const { pageError } of lines) {
      if (pageError === undefined) continue;
      const description = pageError.split("\n", 2).map(line => line.trim()).join("\n");
      testInfo.annotations.push({ type: PAGE_ERROR, description });
    }
    if (testInfo.status !== testInfo.expectedStatus) {
      // A file, not an attachment's body: Playwright writes no body to test-results, and its list cuts it short.
      const path = testInfo.outputPath("page-log.txt");
      const head = lines.some(line => line.time < start)
        ? "Times before 0 s: before the case started, in its file's beforeAll.\n" : "";
      await writeFile(path, logText(lines, start, head));
      await testInfo.attach("page-log", { path, contentType: "text/plain" });
    }
    // Last: a close that fails or does not end must not lose the log.
    await Promise.all(made.map(c => c.close()));
  }, { auto: true }],
});
