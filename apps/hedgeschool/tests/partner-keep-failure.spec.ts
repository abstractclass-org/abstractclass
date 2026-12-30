// A partner's game that the browser does not keep keeps the partner's save page (Hedge School's design 18): its review
// opens from the tab, and its Export menu offers "Save to …" first, as for a kept game. The two ways in that name a save
// page: a partner's link to the import page (`record=` and `save=`, the import page's keepAndReview or Hedge School's
// reviewImport), and a review that a partner kept (`from=` and `save=`, @abstractclass/import/partners.ts,
// receiveKeptReview). After a fault of the store (not-kept.ts, faultWrites), the tab's memory holds the game, and the
// save page goes there too (@abstractclass/analysis/games.ts, keepThen). After a refusal (blocked site data,
// blockStorage), the keep answers the id of the game that the tab's memory holds and throws nothing, so the save page
// goes there by the usual path. A full store (fillStorage) opens and refuses each write, the save page's own write too
// (@abstractclass/storage/db.ts, dbUpdate), so a kept review has that case as well: here for Cyanotype and Mistak, and
// for Hedge School in keep-failure.spec.ts. Playwright's routes serve the partner's pages: no request goes to the
// partner's site.
//
// Hedge School's partner is enclosuregame.com, and its cases run on every build. Cyanotype and Mistak have no partner
// site: their cases run on the partners' test builds of the two sites (partner-build.ts), and skip where there is none.
// partner-exchange.spec.ts has the exchange of a game that the browser keeps.
//
// Each case opens a fresh browser context, so its store starts empty. The engine is off for a review that a partner
// kept: its file holds the results. A link's game is short, and the engine reviews it on the CPU. Run: npx playwright
// test tests/partner-keep-failure.spec.ts --project=chromium, with CYANOTYPE_PARTNER_BASE_URL and
// MISTAK_PARTNER_BASE_URL for Cyanotype's and Mistak's cases.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { keepAll } from "./keep-before.ts";
import { blockStorage, expectFaultReview, expectTabReview, faultWrites, fillStorage } from "./not-kept.ts";
import { openKeptReview, servePartner } from "./partner-page.ts";
import { noPartnerBuild, partnerTag } from "./partner-build.ts";
import { CYANOTYPE_SITE, MISTAK_SITE, expectSaveTo, type PartnerCaseSite } from "./partner-sites.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

const HEDGE_SCHOOL: PartnerCaseSite = {
  name: "Hedge School", messages: "hedge-school",
  partner: "https://www.enclosuregame.com", saveTo: "enclosuregame.com",
  file: "tests/fixtures/hedgefund-review.json",
  record: '[Event "meaf.us game"]\n[Site "meaf.us"]\n[Blue "Ann"]\n[Red "Bo"]\n[Result "*"]\n\n1. D10-E13 2. Q10-R8 O11-Q10 *\n',
  // The engine's default when on: the browser has no WebGPU here, so it runs on the CPU
  before: (context, engine) => keepAll(context, { [CONSENT_KEY]: { games: "denied" },
                                                  ...(engine ? {} : { [ENGINE_KEY]: { on: false } }) }),
};

/** The ways that the browser does not keep a game which start before the page loads: a fault of the store, and the
 *  browser's refusal. */
const FAILURES = [
  { title: "a fault of the store", fail: faultWrites, review: expectFaultReview },
  { title: "blocked site data", fail: blockStorage, review: (page: Page) => expectTabReview(page, "blocked") },
];

for (const site of [HEDGE_SCHOOL, CYANOTYPE_SITE, MISTAK_SITE]) {
  test.describe(site.name, { tag: partnerTag(site.build) }, () => {
    const at = (path: string, baseURL: string | undefined) => new URL(path, site.build?.base ?? baseURL).href;
    const save = `${site.partner}/save?game=1`;
    /** Opens the review of the site's review file from the partner's page `page`, in a new tab, and answers that tab. */
    const openKept = (page: Page, baseURL: string | undefined) => openKeptReview(page, site.partner, {
      address: at("/review#" + new URLSearchParams({ from: site.partner, save }), baseURL),
      file: readFileSync(site.file, "utf8"), messages: site.messages,
    });

    test.beforeEach(async ({ context }) => {
      const skip = noPartnerBuild(site.build);
      test.skip(!!skip, skip);
      await servePartner(context, site.partner);
    });

    for (const { title, fail, review } of FAILURES) {
      test.describe(title, () => {
        test("a partner's link: the review from the tab, with Save to the partner", async ({ page, context, baseURL }) => {
          await site.before(context, true);
          await fail(context);
          await page.goto(at("/import#" + new URLSearchParams({ record: site.record, save }), baseURL));
          await review(page);
          await expectSaveTo(page, site);
        });

        test("a review that the partner kept: the review from the tab, with Save to the partner",
             async ({ page, context, baseURL }) => {
          await site.before(context, false);
          await fail(context); // the partner's page opens the review in a new tab
          const arrival = await openKept(page, baseURL);
          await review(arrival);
          await expectSaveTo(arrival, site);
        });
      });
    }

    if (site !== HEDGE_SCHOOL) { // keep-failure.spec.ts has Hedge School's
      test("a full store, a review that the partner kept: the review from the tab, with Save to the partner",
           async ({ page, context, baseURL }) => {
        await site.before(context, false);
        await page.goto(at("/review", baseURL)); // the site's database, as a player's browser has it
        await fillStorage(page);
        const arrival = await openKept(page, baseURL);
        await expectTabReview(arrival, "full");
        await expectSaveTo(arrival, site);
      });
    }
  });
}
