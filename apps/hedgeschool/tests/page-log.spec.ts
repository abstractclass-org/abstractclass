// The page log's own cases (tests/page-log.ts): on each site, with PostHog's client on the page, a promise that fails
// with no catch gives Playwright's page error, also when the page goes at once, and in a page of the case's own context
// and of a context that the case makes. Without the page log's script in the page (reportRejections) these cases see no
// error. No request reaches PostHog.
// On each site too, a page shows whether its server has PostHog's key (posthog.ts, hasKey).
// Then the end of a case's route handlers (endRoutes): one that still reads a response as its case ends does not fail
// the case, no request goes to the server for want of its handler, and the routes of a context that a beforeAll made
// serve each case of the file. These open a file of Hedge School's that is no page of the site, so nothing else runs in
// the browser.
import { endRoutes, expect, test, type BrowserContext } from "./page-log.ts";
import { answerPostHog, showsKey, toPostHog } from "./posthog.ts";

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

  // The site's analytics module holds the attribute of Cloudflare's script, by which hasKey knows the module, and the
  // key. If the attribute got another name, a server with no key would no longer say so in the other specs. If the key
  // moved to another module, every server would count as one with no key.
  test(`${site}: a page shows that its server has PostHog's key`, async ({ context, page }) => {
    test.skip(base === undefined, `${variable} gives no ${site} preview`);
    await answerPostHog(context);
    await page.goto(base ? new URL("/about", base).href : "/about");
    await expect.poll(() => showsKey(page.url()), { timeout: 15_000 }).toBe(true);
  });
}

for (const made of [false, true]) {
  for (const on of ["context", "page"] as const) {
    const where = made ? "a context that the case makes" : "the case's own context";
    test.describe(() => {
      // The case stays open until its handler has ended: a later error would go to the next case, or to none.
      let over: Promise<void> | undefined;
      test.afterAll(() => over);
      test(`a ${on}'s route handler that still reads a response as the case ends, in ${where}`, async (
        { browser, context: own, baseURL }) => {
        const context = made ? await browser.newContext({ baseURL }) : own, page = await context.newPage();
        const held = Promise.withResolvers<void>(), closed = Promise.withResolvers<void>();
        page.once("close", () => closed.resolve());
        await { context, page }[on].route("**/held", async route => {
          const response = await route.fetch({ url: new URL(FILE, baseURL).href });
          const ended = Promise.withResolvers<void>();
          over = ended.promise;
          held.resolve();
          await closed.promise;
          try {
            await response.text();
            throw new Error("the read of a case that has ended");
          } finally {
            setImmediate(ended.resolve); // Playwright has the error by then
          }
        });
        await page.goto(FILE);
        await page.evaluate(() => { void fetch("/held").catch(() => undefined); });
        await held.promise;
      });
    });
  }
}

for (const on of ["context", "page"] as const) {
  test(`the end of a ${on}'s route handlers: a held request stays held, and a new one is aborted`, async (
    { context, page }) => {
    await page.goto(FILE);
    const held = Promise.withResolvers<void>();
    await { context, page }[on].route("**/held", () => {
      held.resolve();
      return new Promise(() => undefined); // no answer
    });
    const first = await page.evaluateHandle(() => ({
      result: fetch("/held").then(r => `HTTP ${r.status}`, () => "aborted"),
    }));
    await held.promise;
    endRoutes(context);
    // A request that Playwright lets go on has the server's answer within milliseconds.
    expect(await first.evaluate(({ result }) =>
      Promise.race([result, new Promise(resolve => setTimeout(resolve, 1_000, "held"))]))).toBe("held");
    expect(await page.evaluate(() => fetch("/new").then(r => `HTTP ${r.status}`, () => "aborted"))).toBe("aborted");
  });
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
