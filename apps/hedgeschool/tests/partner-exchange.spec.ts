// A partner's whole exchange with Cyanotype and Mistak (Hedge School's design 18, and Cyanotype's design 33, "Partner
// sites", items 1 to 7). A partner's game page links to the import page (`record=` and `save=`): the review opens with
// no choice, and the game keeps the partner's save page. Export's "Save to …" opens that page, which gets the review
// file in one message and answers `saved`. The partner's page then sends that file back in a browser with no game, and
// the review opens. Then a review that the partner kept (`from=` and `save=`): it opens from the file's results and
// asks the engine for no search, and the game keeps the save page. The import page takes a kept review too, and one by
// an earlier engine opens there as its review snapshot. A partner that does not answer in a minute gets its line. That
// minute is Playwright's clock.
//
// Neither site has a partner site: the cases run on the partners' test builds (partner-build.ts), and skip where there
// is none. Playwright's routes serve the partner's pages, and each case checks that no request goes to another site.
// The cases of a kept review send the stored one (partner-sites.ts, `file`). Other specs have the rest:
// partner-keep-failure.spec.ts a game that the browser does not keep, and load-failure.spec.ts a partner that answers
// `failed`.
//
// Each case opens a fresh browser context, so its store starts empty. Run: npx playwright test
// tests/partner-exchange.spec.ts --project=chromium, with CYANOTYPE_PARTNER_BASE_URL and MISTAK_PARTNER_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { keptGame } from "./cyanotype-review.ts";
import { countEngineWork, expectNoSearch } from "./engine-work.ts";
import { noPartnerBuild, partnerTag } from "./partner-build.ts";
import { keptReview, openFromPartner, savePageGot, servePartner, serveSavePage } from "./partner-page.ts";
import { CYANOTYPE_SITE, MISTAK_SITE, expectSaveTo } from "./partner-sites.ts";
import { EARLIER_REVIEWED, earlierReview, gameShown, type ReviewFileInput } from "./review-file.ts";

for (const site of [CYANOTYPE_SITE, MISTAK_SITE]) {
  test.describe(site.name, { tag: partnerTag(site.build) }, () => {
    const save = `${site.partner}/save?game=1`;
    const at = (path: string, params: Record<string, string>) =>
      new URL(`${path}#${new URLSearchParams(params)}`, site.build.base).href;
    /** Opens the site's `path` from the partner's page, which sends the review file's text `file`, or nothing. */
    const openKept = (page: Page, path: string, file: string | null) => openFromPartner(page, site.partner, {
      address: at(path, { from: site.partner, save }), messages: site.messages,
      answer: file === null ? null : keptReview(site.messages, file),
    });
    /** The review is open by its game's id with the text `shown`, and the game keeps the partner's save page. The page
     *  loads again at the game's address, so the store is read once the review shows. */
    async function expectKept(page: Page, shown: string | RegExp, timeout = 120_000) {
      await expect(page).toHaveURL(url => url.pathname === "/review" && /^#game=./.test(url.hash), { timeout: 120_000 });
      await expect(page.getByText(shown)).toBeVisible({ timeout });
      const game = await keptGame(page, gameShown(page));
      expect(game.partner).toEqual({ name: site.saveTo, save });
    }

    let outside: string[] = [];
    /** Serves the partner's pages in `context`, and keeps the address of each request to another site (`outside`). */
    async function withPartner(context: BrowserContext) {
      const known = [new URL(site.build.base!).origin, site.partner];
      // PostHog's requests go to the site's own address too (@abstractclass/site/posthog.ts, api_host)
      context.on("request", request => {
        const url = new URL(request.url());
        if (/^https?:$/.test(url.protocol) && !known.includes(url.origin)) outside.push(url.href);
      });
      await servePartner(context, site.partner);
    }
    test.beforeEach(async ({ context }) => {
      outside = [];
      const skip = noPartnerBuild(site.build);
      test.skip(!!skip, skip);
      await withPartner(context);
    });
    test.afterEach(() => { expect(outside, "the requests to other sites").toEqual([]); });

    test("a partner's link: the review with no choice, and Save to the partner sends it a review file that opens",
         async ({ page, context, browser }) => {
      await site.before(context, true);
      await serveSavePage(context, save, site.messages);
      await page.goto(at("/import", { record: site.record, save }));
      await expectKept(page, /^Review done/, 300_000); // the engine reviews the link's game
      const saveTo = await expectSaveTo(page, site);
      const [savePage] = await Promise.all([context.waitForEvent("page"), saveTo.click()]);
      await expect(page.getByText(`Saved to ${site.saveTo}.`)).toBeVisible({ timeout: 60_000 });
      const got = await savePageGot(savePage);
      expect(got).toEqual([{
        type: `${site.messages}:review`, protocol: 1, name: expect.stringMatching(/.\.json$/),
        review: expect.objectContaining({ format: `${site.messages}-review` }),
      }]);
      // The partner sends that file back, in a browser with no game and no results
      const other = await browser.newContext();
      await withPartner(other);
      await site.before(other, true);
      await other.addInitScript(countEngineWork);
      const file = JSON.stringify((got[0] as { review: object }).review);
      const back = await openKept(await other.newPage(), "/review", file);
      await expectKept(back, /^Review done/);
      await expectNoSearch(back);
    });

    test("a review that the partner kept opens from its file's results, with no search", async ({ page, context }) => {
      await site.before(context, true);
      await context.addInitScript(countEngineWork); // the review opens in a new tab
      const review = await openKept(page, "/review", readFileSync(site.file, "utf8"));
      await expectKept(review, /^Review done/);
      await expectNoSearch(review);
    });

    test("a kept review by an earlier engine opens from the import page as its snapshot, with no search",
         async ({ page, context }) => {
      await site.before(context, true);
      await context.addInitScript(countEngineWork);
      const { buffer } = earlierReview(site.file) as Exclude<ReviewFileInput, string>;
      const review = await openKept(page, "/import", buffer.toString());
      await expectKept(review, EARLIER_REVIEWED);
      await expect(review.getByRole("button", { name: "Review again" })).toBeVisible();
      await expectNoSearch(review);
    });

    test("a partner that does not answer: the review waits for a minute, then says so", async ({ page, context }) => {
      await site.before(context, false);
      await context.clock.install();
      const review = await openKept(page, "/review", null);
      await expect(review.getByText(`Waiting for ${site.saveTo} to send the review…`)).toBeVisible({ timeout: 60_000 });
      // The page sets its timer as it shows that line. The clock also runs by itself, so half of the minute is left
      await context.clock.fastForward(30_000);
      await expect(review.getByText(`Waiting for ${site.saveTo} to send the review…`)).toBeVisible();
      await expect(review.getByRole("alert")).toHaveCount(0);
      await context.clock.fastForward(30_000);
      await expect(review.getByRole("alert"))
        .toHaveText(`${site.name} could not load the review: ${site.saveTo} did not send the review.`);
    });
  });
}
