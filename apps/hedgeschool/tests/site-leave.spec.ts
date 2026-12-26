// A page that the visitor leaves while something of the site's loads (abscls-m8de1): the browser stops the request, and
// that is no failure of the site, so no error report goes (packages/site/src/leaving.ts, design 17's "Error reports").
// Three requests: the delete of the practice games (the site catches its failure, siteError), the code of a page that a
// link opens (SvelteKit catches it, pageError), and the home page's replay (nothing catches it: PostHog's own report of
// an unhandled rejection, posthog.ts). Without the rule, the delete's report goes in Chromium and in WebKit, and the
// other two in WebKit alone: Chromium gives a page no error for a module that its leave stops. So these two cases fail
// the request themselves between the start of the leave and the next page, when WebKit stops it: then each case can fail
// in Chromium too. The neighbours: a request that fails on a page that stays sends one report, also after a link that
// opened no page. engine-leave.spec.ts checks the engine's downloads in the same way. In Chromium and in WebKit (the
// project webkit in playwright.config.ts).
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import type { Route } from "@playwright/test";
import { lookLikeAVisitor, toPostHog, withBeacons, type Sent } from "./posthog.ts";
import { keepEvents } from "./review-events.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { PAGE_NODES, SITES } from "./three-sites.ts";
import { BROWSER_NUMBER_KEY, CONSENT_KEY } from "../src/lib/keys.ts";
import { BROWSER_NUMBER_KEY as CYANOTYPE_NUMBER_KEY } from "../../cyanotype/src/lib/site.ts";
import { BROWSER_NUMBER_KEY as MISTAK_NUMBER_KEY } from "../../mistak/src/lib/site.ts";
import { HOLD_MS } from "@abstractclass/site/leaving.ts";

/** Each site's key of the random number that its practice games go with: with one, the Privacy page offers the delete. */
const NUMBER_KEYS = { "Hedge School": BROWSER_NUMBER_KEY, "Cyanotype": CYANOTYPE_NUMBER_KEY, "Mistak": MISTAK_NUMBER_KEY };

/** The error reports, each as its kind: "uncaught" for PostHog's own, which has no `error_kind`. */
const kinds = (sent: Sent[]) =>
  sent.filter(e => e.event === "$exception").map(e => String(e.properties.error_kind ?? "uncaught"));

/** Holds the requests that `picks` names. `loading` comes at the first one's start: in an object, since an async
 *  function's promise would wait for it. `fail` fails each held request that the browser has not stopped. */
async function hold(context: BrowserContext, picks: (route: Route) => boolean | Promise<boolean>) {
  let started!: () => void;
  const loading = new Promise<void>(resolve => (started = resolve));
  const held: Route[] = [];
  await context.route(url => !toPostHog(url), async route => {
    if (!await picks(route)) return route.fallback();
    held.push(route);
    started();
  });
  return { loading, fail: () => Promise.all(held.map(route => route.abort("failed").catch(() => undefined))) };
}

const isDelete = (route: Route) => route.request().method() === "DELETE";
/** A page's code, in a build and on the development server. */
const isPageCode = (route: Route) =>
  [PAGE_NODES, /\/client\/nodes\/(?![01]\.)/].some(code => code.test(new URL(route.request().url()).pathname));
/** The replay's scenes, whose module's name says nothing in a build: known by the script that made them, as in
 *  load-notice.spec.ts. */
async function isReplay(route: Route) {
  if (!/\/chunks\/|replay\.json/.test(route.request().url())) return false;
  return (await (await route.fetch()).text()).includes("scripts/home-replay.mjs");
}

lookLikeAVisitor();

for (const { name, at, skip } of SITES) {
  test.describe(name, () => {
    test.skip(!!skip, skip);
    let sent: Sent[];
    let page: Page;
    test.beforeEach(async ({ context }) => {
      sent = await keepEvents(context);
      page = await context.newPage();
      await declineGames(context);
      if (name === "Mistak") await declineMistakGames(context);
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await page.addInitScript(([key, id]) => localStorage.setItem(key, id),
        [NUMBER_KEYS[name], "0123456789abcdef"] as const);
    });

    /** PostHog's client has started: a report of the page would go. */
    const measures = () =>
      expect.poll(() => sent.filter(e => e.event === "$pageview").length, { timeout: 30_000 }).toBeGreaterThan(0);

    /** Opens the Privacy page and confirms the delete of the practice games. */
    async function startDelete() {
      await page.goto(at("/privacy"));
      await page.getByRole("button", { name: "Delete my practice games" }).click({ timeout: 30_000 });
      await page.getByRole("button", { name: "Delete", exact: true }).click();
    }

    /** Leaves for the About page, and answers the error reports of the page left. The next page answers after 1.5 s, as
     *  one from the network does (engine-leave.spec.ts says why). `atStart` runs as its request starts, when the page
     *  left has had its `beforeunload` and no `pagehide`. */
    async function reportsOfLeave(context: BrowserContext, atStart = async (): Promise<unknown> => undefined) {
      await measures();
      await context.route(url => url.pathname === "/about", async route => {
        await atStart();
        await new Promise(resolve => setTimeout(resolve, 1_500));
        await route.continue();
      });
      await page.goto(at("/about"));
      // The page leave has come by the beacons: every event of that page has come.
      const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave").length;
      await expect.poll(leaves, { timeout: 15_000 }).toBeGreaterThan(0);
      return kinds(await withBeacons(page, sent));
    }

    /** Follows a link that opens no page (an answer with no content), and then fails the held requests. WebKit stops
     *  them at the link, and Chromium goes on with them until the route fails them. Ends after the hold and the 3
     *  seconds in which PostHog's client sends its events: a report that went both at once and after the hold shows. */
    async function stayAndFail(context: BrowserContext, fail: () => Promise<unknown>) {
      await measures();
      let answered!: () => void;
      const noContent = new Promise<void>(resolve => (answered = resolve));
      await context.route(url => url.pathname === "/no-content", async route => {
        await route.fulfill({ status: 204 });
        answered();
      });
      await page.evaluate(() => { location.href = "/no-content"; });
      await noContent;
      await fail();
      await page.waitForTimeout(HOLD_MS + 5_000);
    }

    test("the Privacy page left while the site deletes the practice games: no error report", async ({ context }) => {
      const { loading } = await hold(context, isDelete);
      await startDelete();
      await loading;
      expect(await reportsOfLeave(context)).toEqual([]);
    });

    test("a page left while a link's page loads: no error report", async ({ context }) => {
      await page.goto(at("/privacy"));
      await measures();
      const { loading, fail } = await hold(context, isPageCode);
      await page.locator("header a[href='/analysis']").first().click();
      await loading;
      expect(await reportsOfLeave(context, fail)).toEqual([]);
    });

    test("a link that opens no page, then a delete that fails: the page stays, and its report goes", async ({ context }) => {
      const { loading, fail } = await hold(context, isDelete);
      await startDelete();
      await loading;
      await stayAndFail(context, fail);
      await expect.poll(() => kinds(sent), { timeout: 15_000 }).toEqual(["delete"]);
      expect(new URL(page.url()).pathname).toBe("/privacy");
    });

    // Mistak's home page has no replay.
    if (name !== "Mistak") {
      test("the home page left while its replay loads: no error report", async ({ context }) => {
        const { loading, fail } = await hold(context, isReplay);
        await page.goto(at("/"));
        await loading;
        expect(await reportsOfLeave(context, fail)).toEqual([]);
      });

      test("a link that opens no page, then a replay that fails: the page stays, and its report goes", async ({ context }) => {
        const { loading, fail } = await hold(context, isReplay);
        await page.goto(at("/"));
        await loading;
        await stayAndFail(context, fail);
        await expect.poll(() => kinds(sent), { timeout: 15_000 }).toEqual(["uncaught"]);
        expect(new URL(page.url()).pathname).toBe("/");
      });

      test("a replay that fails on a page that stays: one error report, at once", async ({ context }) => {
        const { loading, fail } = await hold(context, isReplay);
        await page.goto(at("/"));
        await loading;
        await measures();
        await fail();
        // Less than the hold: PostHog's client sends its events after up to 3 seconds.
        await expect.poll(() => kinds(sent), { timeout: HOLD_MS - 1_000 }).toEqual(["uncaught"]);
      });
    }
  });
}
