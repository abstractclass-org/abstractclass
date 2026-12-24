// The page log's own cases (tests/page-log.ts): on each site, with PostHog's client on the page, a promise that fails
// with no catch gives Playwright's page error, also when the page goes at once, and in a page of the case's own context
// and of a context that the case makes. PostHog's client sets window.onunhandledrejection and returns false, which
// cancels the browser's report: without the page log's init script these cases see no error. No request reaches PostHog.
import { expect, test } from "./page-log.ts";
import { toPostHog } from "./posthog.ts";

const SITES = [
  { site: "Hedge School", base: process.env.BASE_URL ?? "http://127.0.0.1:4173", variable: "BASE_URL" },
  { site: "Cyanotype", base: process.env.CYANOTYPE_BASE_URL, variable: "CYANOTYPE_BASE_URL" },
  { site: "Mistak", base: process.env.MISTAK_BASE_URL, variable: "MISTAK_BASE_URL" },
];

for (const { site, base, variable } of SITES) {
  for (const own of [true, false]) {
    const where = own ? "the case's own context" : "a context that the case makes";
    test(`${site}: a promise that fails with no catch is a page error, in ${where}`, async ({ browser, context }) => {
      test.skip(!base, `${variable} gives no ${site} preview`);
      const page = own ? await context.newPage() : await browser.newPage();
      const pageErrors: string[] = [], webErrors: string[] = [];
      page.on("pageerror", e => pageErrors.push(e.message));
      page.context().on("weberror", e => webErrors.push(e.error().message));
      await page.context().route(toPostHog, route => route.abort());
      await page.goto(new URL("/about", base).href);
      // PostHog's client has set its handler: the site sets none itself.
      await expect.poll(() => page.evaluate(() => typeof window.onunhandledrejection), { timeout: 15_000 })
        .toBe("function");
      const made = "the page log's case: no catch";
      await page.evaluate(message => { void Promise.reject(new Error(message)); }, made);
      await expect.poll(() => pageErrors).toEqual([made]);
      await page.evaluate(message => {
        void Promise.reject(new Error(message));
        location.assign("/notation");
      }, `${made}, as the page goes`);
      await page.waitForURL("**/notation");
      await expect.poll(() => pageErrors).toEqual([made, `${made}, as the page goes`]);
      expect(webErrors, "what the page log reads").toEqual(pageErrors);
      if (!own) await page.close();
    });
  }
}
