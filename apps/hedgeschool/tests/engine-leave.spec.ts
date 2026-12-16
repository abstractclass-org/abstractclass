// A page that the visitor leaves while its engine's files download (abscls-o7arq): the browser stops the download, and
// the page's catch sees a failed fetch. That is not the engine's failure, so neither the event engine_error nor the
// error report goes (packages/site/src/leaving.ts, design 17's "Error reports"). Its neighbours: a download that fails
// on a page that stays sends both, also after a link that opened no page. On the Analysis board of each site, in
// Chromium and in WebKit (the project webkit in playwright.config.ts): the two browsers stop the download at different
// events. The beacons keep the events that a page sends as it goes (tests/posthog.ts).
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, withBeacons, type Sent } from "./posthog.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { HOLD_MS } from "@abstractclass/site/leaving.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as MISTAK_ENGINE_KEY } from "../../mistak/src/lib/site.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const MISTAK = process.env.MISTAK_BASE_URL;

const SITES = [
  { site: "Hedge School", base: () => test.info().project.use.baseURL!, engine: "The engine", engineKey: ENGINE_KEY },
  { site: "Cyanotype", base: () => CYANOTYPE!, engine: "StampDuty", engineKey: CYANOTYPE_ENGINE_KEY },
  { site: "Mistak", base: () => MISTAK!, engine: "Takumi", engineKey: MISTAK_ENGINE_KEY },
];

/** The engine's files that the page downloads after its manifest: its module and its networks. */
const ENGINE_FILES = (url: URL) => url.pathname.startsWith("/engine/") && url.pathname !== "/engine/manifest.json";

/** The engine's events and error reports: engine_error, and PostHog's exception. */
const engineReports = (sent: Sent[]) => sent.filter(e => e.event === "engine_error" || e.event === "$exception")
  .map(e => `${e.event} (${String(e.properties.error_kind)})`).sort();

/** Holds each download of the engine's files. `downloading` comes at the first one's start: in an object, since an
 *  async function's promise would wait for it. `fail` fails each held download that the browser has not stopped. */
async function holdEngine(context: BrowserContext): Promise<{ downloading: Promise<void>, fail: () => Promise<void> }> {
  let started!: () => void;
  const downloading = new Promise<void>(resolve => (started = resolve));
  const held: (() => Promise<void>)[] = [];
  // The browser stops the request as the page goes: the route never answers it.
  await context.route(ENGINE_FILES, route => {
    held.push(() => route.abort("failed").catch(() => undefined));
    started();
  });
  return { downloading, fail: async () => { await Promise.all(held.map(abort => abort())); } };
}

lookLikeAVisitor();

for (const { site, base, engine, engineKey } of SITES) {
  test.describe(site, () => {
    test.skip(site === "Cyanotype" && CYANOTYPE === undefined, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    test.skip(site === "Mistak" && MISTAK === undefined, "MISTAK_BASE_URL gives no Mistak preview");
    let sent: Sent[];
    let page: Page;
    test.beforeEach(async ({ context }) => {
      sent = await answerPostHog(context);
      await keepBeacons(context);
      page = await context.newPage();
      await declineGames(context);
      if (site === "Mistak") await declineMistakGames(context);
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, engineKey, { on: true, review: "lite", gpu: "off" });
    });

    test("the Analysis board left while its engine's files download: no engine_error and no error report", async ({ context }) => {
      const { downloading } = await holdEngine(context);
      await page.goto(new URL("/analysis", base()).href);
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
      await page.goto(new URL("/privacy", base()).href);
      // The Analysis board's page leave has come by the beacons: every event of that page has come.
      const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave" &&
        e.properties.$pathname === "/analysis").length;
      await expect.poll(leaves, { timeout: 15_000 }).toBeGreaterThan(0);
      expect(engineReports(await withBeacons(page, sent))).toEqual([]);
    });

    test("a link that opens no page, then a failed download: the page stays, and both reports go", async ({ context }) => {
      const { downloading, fail } = await holdEngine(context);
      let answered!: () => void;
      const noContent = new Promise<void>(resolve => (answered = resolve));
      await context.route(url => url.pathname === "/no-content", async route => {
        await route.fulfill({ status: 204 });
        answered();
      });
      await page.goto(new URL("/analysis", base()).href);
      await downloading;
      await expect.poll(() => sent.filter(e => e.event === "$pageview").length, { timeout: 15_000 }).toBeGreaterThan(0);
      // An answer with no content: `beforeunload` comes before its request, and the page stays. WebKit stops the
      // download there, and Chromium goes on with it until the route fails it. Either way the failure is real, and it
      // comes less than HOLD_MS after `beforeunload`: the report waits, and then goes.
      await page.evaluate(() => { location.href = "/no-content"; });
      await noContent;
      await fail();
      await expect(page.getByText(`${engine} did not start. Load the page again.`, { exact: true }))
        .toBeVisible({ timeout: 30_000 });
      await expect.poll(() => engineReports(sent), { timeout: HOLD_MS + 15_000 })
        .toEqual(["$exception (load)", "engine_error (load)"]);
      expect(new URL(page.url()).pathname).toBe("/analysis");
    });

    test("an engine download that fails on a page that stays: the line, engine_error and the error report", async ({ context }) => {
      await context.route(ENGINE_FILES, route => route.abort("failed"));
      await page.goto(new URL("/analysis", base()).href);
      await expect(page.getByText(`${engine} did not start. Load the page again.`, { exact: true }))
        .toBeVisible({ timeout: 120_000 });
      await expect.poll(() => engineReports(sent), { timeout: 15_000 })
        .toEqual(["$exception (load)", "engine_error (load)"]);
    });
  });
}
