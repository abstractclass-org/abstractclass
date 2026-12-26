// The error page of each site (@abstractclass/site's ErrorPage.svelte and pageError.ts), on Hedge School, on Cyanotype
// (CYANOTYPE_BASE_URL) and on Mistak (MISTAK_BASE_URL). A link to a page whose code does not load is the failure that
// the load notice (tests/load-notice.spec.ts) cannot see: SvelteKit catches the failure of the page's node, and shows
// the site's error page with the notice's words and button. An address that the site does not have shows the site's own
// line. Run: npm run test:layout -- tests/error-page.spec.ts, with CYANOTYPE_BASE_URL for Cyanotype's cases and
// MISTAK_BASE_URL for Mistak's.
import { expect, test, type Page } from "./page-log.ts";
import { PAGE_NODES, SITES, blockPostHog } from "./three-sites.ts";
import { LOAD_NOTICE } from "../../../packages/site/src/loadNotice.ts";
import { HOME_ACTION, NOT_FOUND_LINE } from "../../../packages/site/src/pageError.ts";

const errorPage = (page: Page) => page.locator("[data-error-page]");

for (const { name: site, at, skip } of SITES) {
  test.describe(site, () => {
    test.skip(skip !== "", skip);
    test.beforeEach(({ context }) => blockPostHog(context));

    test("a link to a page whose code does not load shows the error page, and its button loads the page",
      async ({ page }) => {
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
        await expect(page.getByRole("alert")).toHaveCount(0);

        await page.unroute(PAGE_NODES);
        await Promise.all([page.waitForEvent("load"),
                           errorPage(page).getByRole("button", { name: LOAD_NOTICE.action }).click()]);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { level: 1, name: /^The notation of / })).toBeVisible();
        await expect(errorPage(page)).toHaveCount(0);
      });

    test("an address that the site does not have shows the site's line and a link to the home page",
      async ({ page }) => {
        await page.goto(at("/no-such-page"));
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(NOT_FOUND_LINE.text);
        await expect(page).toHaveTitle(new RegExp(`^Page not found · ${site}$`));
        await errorPage(page).getByRole("link", { name: HOME_ACTION }).click();
        await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
        await expect(errorPage(page)).toHaveCount(0);
      });
  });
}
