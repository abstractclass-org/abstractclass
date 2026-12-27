// The page log's own cases (tests/page-log.ts): on each site, with PostHog's client on the page, a promise that fails
// with no catch gives Playwright's page error, also when the page goes at once, and in a page of the case's own context
// and of a context that the case makes. Without the page log's script in the page (reportRejections) these cases see no
// error. No request reaches PostHog.
// Then the end of a case's route handlers (endRoutes): one that still reads a response as its case ends does not fail
// the case, and the routes of a context that a beforeAll made serve each case of the file. These open a file of Hedge
// School's that is no page of the site, so nothing else runs in the browser.
import { expect, test, type BrowserContext } from "./page-log.ts";
import { toPostHog } from "./posthog.ts";

/** A file of Hedge School's that runs no script. */
const FILE = "/robots.txt";

const SITES = [
  { site: "Hedge School", base: "", variable: "" }, // the config's baseURL
  { site: "Cyanotype", base: process.env.CYANOTYPE_BASE_URL, variable: "CYANOTYPE_BASE_URL" },
  { site: "Mistak", base: process.env.MISTAK_BASE_URL, variable: "MISTAK_BASE_URL" },
];

for (const { site, base, variable } of SITES) {
  for (const own of [true, false]) {
    const where = own ? "the case's own context" : "a context that the case makes";
    test(`${site}: a promise that fails with no catch is a page error, in ${where}`, async ({ browser, context }) => {
      test.skip(base === undefined, `${variable} gives no ${site} preview`);
      const page = own ? await context.newPage() : await browser.newPage();
      const pageErrors: string[] = [], webErrors: string[] = [];
      page.on("pageerror", e => pageErrors.push(e.message));
      page.context().on("weberror", e => webErrors.push(e.error().message));
      await page.context().route(toPostHog, route => route.abort());
      await page.goto(base ? new URL("/about", base).href : "/about");
      // PostHog's client has set its handler: the site sets none itself.
      await expect.poll(() => page.evaluate(() => typeof window.onunhandledrejection), { timeout: 15_000 })
        .toBe("function");
      const made = "the page log's case: no catch", leaving = `${made}, as the page goes`;
      await page.evaluate(message => { void Promise.reject(new Error(message)); }, made);
      await expect.poll(() => pageErrors).toEqual([made]);
      await page.evaluate(message => {
        void Promise.reject(new Error(message));
        location.assign("/notation");
      }, leaving);
      await page.waitForURL("**/notation");
      await expect.poll(() => pageErrors).toEqual([made, leaving]);
      expect(webErrors, "what the page log reads").toEqual(pageErrors);
      if (!own) await page.close();
    });
  }
}

for (const made of [false, true]) {
  for (const on of ["context", "page"] as const) {
    const where = made ? "a context that the case makes" : "the case's own context";
    test(`a ${on}'s route handler that still reads a response as the case ends, in ${where}`, async (
      { browser, context: own, baseURL }) => {
      const context = made ? await browser.newContext({ baseURL }) : own, page = await context.newPage();
      const closed = new Promise(resolve => page.once("close", resolve));
      let hold!: () => void;
      const held = new Promise<void>(resolve => (hold = resolve));
      await { context, page }[on].route("**/held", async route => {
        const response = await route.fetch({ url: new URL(FILE, baseURL).href });
        hold();
        await closed;
        await response.text(); throw new Error("the read of a case that has ended");
      });
      await page.goto(FILE);
      await page.evaluate(() => { void fetch("/held").catch(() => undefined); });
      await held;
    });
  }
}

test.describe("a context that a beforeAll made", () => {
  let context: BrowserContext;
  test.beforeAll(async ({ browser }, info) => {
    context = await browser.newContext({ baseURL: info.project.use.baseURL });
    await context.route("**/kept", route => route.fulfill({ body: "the route's answer" }));
  });
  test.afterAll(() => context.close());
  for (const turn of ["first", "second"]) {
    test(`keeps its routes for the ${turn} case`, async () => {
      const page = await context.newPage();
      await page.goto(FILE);
      expect(await page.evaluate(async () => (await fetch("/kept")).text())).toBe("the route's answer");
      await page.close();
    });
  }
});
