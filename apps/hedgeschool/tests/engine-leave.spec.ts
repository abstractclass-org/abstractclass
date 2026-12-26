// A page that the visitor leaves while its engine's files download (abscls-o7arq): the browser stops the download, and
// the page's catch sees a failed fetch. That is not the engine's failure, so neither the event engine_error nor the
// error report goes (packages/site/src/leaving.ts, design 17's "Error reports"). Its neighbours: a download that fails
// on a page that stays sends both, also after a link that opened no page. On the Analysis board of each site, in
// Chromium and in WebKit (the project webkit in playwright.config.ts): the two browsers stop the download at different
// events. The beacons keep the events that a page sends as it goes (tests/posthog.ts).
import { expect, test, type Page } from "./page-log.ts";
import { engineReports, lookLikeAVisitor, withBeacons, type Sent } from "./posthog.ts";
import { ENGINE_SITES, openEnginePage, UNSTARTED } from "./engine-page.ts";
import { holdRequests, openNoPage } from "./leave.ts";
import { HOLD_MS } from "@abstractclass/site/leaving.ts";

/** The engine's files that the page downloads after its manifest: its module and its networks. */
const ENGINE_FILES = (url: URL) => url.pathname.startsWith("/engine/") && url.pathname !== "/engine/manifest.json";

/** The engine's events and error reports (engineReports), each with its kind: a report of another kind fails a list. */
const reportsWithKind = (sent: Sent[]) => engineReports(sent).map(e => `${e.event} (${String(e.properties.error_kind)})`).sort();

lookLikeAVisitor();

for (const { name, at, skip, engine } of ENGINE_SITES) {
  test.describe(name, () => {
    test.skip(!!skip, skip);
    let sent: Sent[];
    let page: Page;
    test.beforeEach(async ({ context }) => { ({ page, sent } = await openEnginePage(context, name)); });

    test("the Analysis board left while its engine's files download: no engine_error and no error report", async ({ context }) => {
      const { loading: downloading } = await holdRequests(context, ENGINE_FILES);
      await page.goto(at("/analysis"));
      await downloading;
      // PostHog's client has started: an engine_error of the page would go.
      await expect.poll(() => sent.filter(e => e.event === "$pageview").length, { timeout: 15_000 }).toBeGreaterThan(0);
      // The next page answers after 1.5 s, as one from the network does, and as in the measurement. WebKit stops the
      // download at the start of the leave: the page's catch then runs before the next page starts. A local preview
      // that answers at once could start it first, and then not even the old code sent the report.
      await context.route(url => url.pathname === "/privacy", async route => {
        await new Promise(resolve => setTimeout(resolve, 1_500));
        await route.continue();
      });
      await page.goto(at("/privacy"));
      // The Analysis board's page leave has come by the beacons: every event of that page has come.
      const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave" &&
        e.properties.$pathname === "/analysis").length;
      await expect.poll(leaves, { timeout: 15_000 }).toBeGreaterThan(0);
      expect(reportsWithKind(await withBeacons(page, sent))).toEqual([]);
    });

    test("a link that opens no page, then a failed download: the page stays, and both reports go", async ({ context }) => {
      const { loading: downloading, fail } = await holdRequests(context, ENGINE_FILES);
      await page.goto(at("/analysis"));
      await downloading;
      await expect.poll(() => sent.filter(e => e.event === "$pageview").length, { timeout: 15_000 }).toBeGreaterThan(0);
      // WebKit stops the download at the link, and Chromium goes on with it until the route fails it. Either way the
      // failure is real, and it comes less than HOLD_MS after `beforeunload`: the report waits, and then goes.
      await openNoPage(context, page);
      await fail();
      await expect(page.getByText(UNSTARTED(engine), { exact: true }))
        .toBeVisible({ timeout: 30_000 });
      await expect.poll(() => reportsWithKind(sent), { timeout: HOLD_MS + 15_000 })
        .toEqual(["$exception (load)", "engine_error (load)"]);
      expect(new URL(page.url()).pathname).toBe("/analysis");
    });

    test("an engine download that fails on a page that stays: the line, engine_error and the error report", async ({ context }) => {
      await context.route(ENGINE_FILES, route => route.abort("failed"));
      await page.goto(at("/analysis"));
      await expect(page.getByText(UNSTARTED(engine), { exact: true }))
        .toBeVisible({ timeout: 120_000 });
      await expect.poll(() => reportsWithKind(sent), { timeout: 15_000 })
        .toEqual(["$exception (load)", "engine_error (load)"]);
    });
  });
}
