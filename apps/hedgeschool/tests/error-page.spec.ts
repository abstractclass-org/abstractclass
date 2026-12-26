// The error page of each site (@abstractclass/site's ErrorPage.svelte and pageError.ts), on Hedge School, on Cyanotype
// (CYANOTYPE_BASE_URL) and on Mistak (MISTAK_BASE_URL). A link to a page whose code does not load is the failure that
// the load notice (tests/load-notice.spec.ts) cannot see: SvelteKit catches the failure of the page's node, and shows
// the site's error page with the notice's words and button. An address that the site does not have shows the site's own
// line. Each page that fails is announced: the cases read what the page's live regions get, and try no screen reader.
// Run: npm run test:layout -- tests/error-page.spec.ts, with CYANOTYPE_BASE_URL for Cyanotype's cases and
// MISTAK_BASE_URL for Mistak's.
import { expect, test, type Page } from "./page-log.ts";
import { stopClock } from "./stop-clock.ts";
import { PAGE_NODES, SITES, blockPostHog, errorPage } from "./three-sites.ts";
import { ALERT_DELAY } from "../../../packages/site/src/alertDelay.ts";
import { LOAD_NOTICE } from "../../../packages/site/src/loadNoticeWords.ts";
import { HOME_ACTION, NOT_FOUND_LINE, STOPPED_LINE } from "../../../packages/site/src/pageError.ts";

/** Keeps in each page, before its scripts, each text that a live region gets (an alert, SvelteKit's announcer), in
 *  order. An alert that comes with its text in it is kept as such: a screen reader may not announce that text. */
const keepSaid = (page: Page) => page.addInitScript(() => {
  const said: string[] = [], texts = new Map<Element, string>();
  Object.assign(window, { said });
  new MutationObserver(() => {
    for (const region of document.querySelectorAll('[role="alert"], #svelte-announcer')) {
      const before = texts.get(region), text = region.textContent!.trim();
      const name = region.id || (before === undefined ? "alert that was not empty first" : "alert");
      if (text !== "" && text !== before) said.push(`${name}: ${text}`);
      texts.set(region, text);
    }
  }).observe(document, { childList: true, characterData: true, subtree: true });
});

/** Answers each request of a route's code with `code`, a module that throws. It loads, so the error page's line is the
 *  one for each other error than a module that did not load. */
const answerPageCode = (page: Page, code: string) =>
  page.route(PAGE_NODES, route => route.fulfill({ contentType: "text/javascript", body: code }));

/** What the live regions got so far. */
const saidNow = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

/** The same, once an alert that waits for its text has it: a timer of the page that starts now, for a longer time, ends
 *  after the alert's. */
async function said(page: Page) {
  await page.evaluate(wait => new Promise(resolve => setTimeout(resolve, wait)), 3 * ALERT_DELAY);
  return saidNow(page);
}

/** The same, of the alerts alone. */
const alerts = async (page: Page) => (await said(page)).filter(text => text.startsWith("alert"));

for (const { name: site, at, skip } of SITES) {
  test.describe(site, () => {
    test.skip(skip !== "", skip);
    test.beforeEach(({ context }) => blockPostHog(context));

    test("a link to a page whose code does not load shows the error page, and its button loads the page",
      async ({ page }) => {
        await keepSaid(page);
        // The About page has started (its code, and the router, have loaded): the link is the router's.
        await page.goto(at("/about"), { waitUntil: "networkidle" });
        const documents: string[] = [];
        page.on("request", r => { if (r.resourceType() === "document") documents.push(r.url()); });
        await page.route(PAGE_NODES, route => route.abort());
        await page.getByRole("banner").getByRole("link", { name: "Notation", exact: true }).click();
        await expect(page).toHaveURL(/\/notation$/);
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(LOAD_NOTICE.text);
        await expect(page).toHaveTitle(new RegExp(`^Page did not load · ${site}$`));
        expect(documents).toEqual([]); // the router opened it, not the browser
        await expect(page.locator("[data-load-notice]")).toHaveCount(0);
        // SvelteKit's announcer tells a screen reader the title, so no alert says the line too.
        await expect(page.locator("#svelte-announcer")).toHaveText(`Page did not load · ${site}`);
        expect(await alerts(page)).toEqual([]);

        await page.unroute(PAGE_NODES);
        await Promise.all([page.waitForEvent("load"),
                           errorPage(page).getByRole("button", { name: LOAD_NOTICE.action }).click()]);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { level: 1, name: /^The notation of / })).toBeVisible();
        await expect(errorPage(page)).toHaveCount(0);
      });

    test("each page that fails is announced once, after a full load that failed too", async ({ page }) => {
      const line = `alert: ${LOAD_NOTICE.text}`, title = `svelte-announcer: Page did not load · ${site}`;
      const open = async (name: string, path: string) => {
        await page.getByRole("banner").getByRole("link", { name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(LOAD_NOTICE.text);
      };
      // The load notice hears of no failure here, so that its box says nothing on a computer that is slow to show the
      // error page. load-notice.spec.ts has the notice's cases.
      await page.addInitScript(() => addEventListener("vite:preloadError", e => e.stopImmediatePropagation()));
      await keepSaid(page);
      await page.route(PAGE_NODES, route => route.abort());
      await page.goto(at("/analysis"));
      await expect(errorPage(page)).toBeVisible();
      await expect.poll(() => said(page)).toEqual([line]);
      // The first link after such a load: SvelteKit's announcer says nothing yet.
      await open("Practice", "/practice");
      await expect.poll(() => said(page)).toEqual([line, line]);
      // The next link: the announcer tells the title, so the alert says nothing.
      await open("Review", "/review");
      await expect(page.locator("#svelte-announcer")).toHaveText(`Page did not load · ${site}`);
      await expect.poll(() => said(page)).toEqual([line, line, title]);
      // The same failure again: the announcer's text stays as it is, which is no change to announce.
      await open("Practice", "/practice");
      await expect.poll(() => said(page)).toEqual([line, line, title, line]);
      await open("Review", "/review");
      await expect.poll(() => said(page)).toEqual([line, line, title, line, line]);
    });

    test("a page that fails just after another one is announced too", async ({ page }) => {
      const title = `svelte-announcer: Page did not load · ${site}`;
      // The page's timers run only when the case moves the clock, so the second page fails before the first one's alert
      // gets its turn. SvelteKit follows a link after a frame of the clock.
      await stopClock(page);
      await keepSaid(page);
      await page.goto(at("/about"), { waitUntil: "networkidle" });
      await page.route(PAGE_NODES, route => route.abort());
      for (const name of ["Practice", "Review"]) {
        await page.getByRole("banner").getByRole("link", { name, exact: true }).click();
        await page.clock.runFor(ALERT_DELAY / 5);
        await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(LOAD_NOTICE.text);
      }
      expect(await saidNow(page)).toEqual([title]);
      await page.clock.runFor(ALERT_DELAY);
      expect(await saidNow(page)).toEqual([title, `alert: ${LOAD_NOTICE.text}`]);
    });

    test("a page that an error of its own stops at a full load is announced once", async ({ page }) => {
      await keepSaid(page);
      await answerPageCode(page, 'throw new Error("the case stops this page");');
      await page.goto(at("/practice"));
      await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(STOPPED_LINE.text);
      await expect(page).toHaveTitle(new RegExp(`^Page error · ${site}$`));
      // SvelteKit's announcer says nothing at a full load.
      await expect.poll(() => said(page)).toEqual([`alert: ${STOPPED_LINE.text}`]);
    });

    test("a page that a link opens and that stops as it renders is announced", async ({ page }) => {
      await keepSaid(page);
      await page.goto(at("/about"), { waitUntil: "networkidle" });
      await answerPageCode(page, 'export const component = () => { throw new Error("the case stops this page"); };');
      await page.getByRole("banner").getByRole("link", { name: "Practice", exact: true }).click();
      await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(STOPPED_LINE.text);
      // The error page comes in after SvelteKit's announcer has told a title, the one of the page before.
      await expect.poll(() => alerts(page)).toEqual([`alert: ${STOPPED_LINE.text}`]);
    });

    test("an address that the site does not have shows the site's line and a link to the home page",
      async ({ page }) => {
        await keepSaid(page);
        // Cloudflare answers with the build's 404.html, which is empty until the scripts put the error page in it.
        // The preview renders the error page into its answer. So the case takes out that page's title and HTML, and
        // the data with which the scripts take it over.
        let body = "";
        await page.route("**/no-such-page", async route => {
          const response = await route.fetch();
          body = (await response.text()).replace(/<title>[^<]*<\/title>/, "")
            .replace(/(<div style="display: contents">)[^]*?(<script>\s*\{\s*__sveltekit_)/, "$1$2")
            .replace(/(kit\.start\(app, element), \{[^]*?\n\s*\}\);/, "$1);");
          await route.fulfill({ response, body });
        });
        await page.goto(at("/no-such-page"), { waitUntil: "networkidle" });
        expect([NOT_FOUND_LINE.text, "<title>", "node_ids"].filter(part => body.includes(part))).toEqual([]);
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(NOT_FOUND_LINE.text);
        await expect(page).toHaveTitle(new RegExp(`^Page not found · ${site}$`));
        const line = `alert: ${NOT_FOUND_LINE.text}`;
        await expect.poll(() => said(page)).toEqual([line]);
        await errorPage(page).getByRole("link", { name: HOME_ACTION }).click();
        await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
        await expect(errorPage(page)).toHaveCount(0);
        expect(await alerts(page)).toEqual([line]); // the page that is there says nothing more
        // On Back SvelteKit shows the error page with no load. Its announcer tells the title, so the alert is silent.
        await page.goBack();
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(NOT_FOUND_LINE.text);
        await expect(page.locator("#svelte-announcer")).toHaveText(`Page not found · ${site}`);
        expect(await alerts(page)).toEqual([line]);
      });
  });
}
