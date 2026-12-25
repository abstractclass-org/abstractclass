// A partner's game that the browser does not keep keeps the partner's save page (Hedge School's design 18): its review
// opens from the tab, and its Export menu offers "Save to …" first, as for a kept game. The two ways in that name a save
// page: a partner's link to the import page (`record=` and `save=`, the import page's keepAndReview or Hedge School's
// reviewImport), and a review that a partner kept (`from=` and `save=`, @abstractclass/import/partners.ts,
// receiveKeptReview). After a fault of the store (not-kept.ts, faultWrites), the tab's memory holds the game, and the
// save page goes there too (@abstractclass/analysis/games.ts, keepThen). After a refusal (blocked site data,
// blockStorage), the keep answers the id of the game that the tab's memory holds and throws nothing, so the save page
// goes there by the usual path. Playwright's routes serve the partner's pages: no request goes to the partner's site.
//
// Hedge School's partner is enclosuregame.com, and its cases run on every build. Cyanotype and Mistak have no partner
// site: their cases run on the partners' test builds of the two sites (partner-build.ts), and skip where there is none.
//
// Each case opens a fresh browser context, so its store starts empty. The engine is off for a review that a partner
// kept: its file holds the results. A link's game is short, and the engine reviews it on the CPU. Run: npx playwright
// test tests/partner-keep-failure.spec.ts --project=chromium, with CYANOTYPE_PARTNER_BASE_URL and
// MISTAK_PARTNER_BASE_URL for Cyanotype's and Mistak's cases.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { keepAll } from "./keep-before.ts";
import { blockStorage, expectFaultReview, expectTabReview, faultWrites } from "./not-kept.ts";
import { openKeptReview, servePartner } from "./partner-page.ts";
import { CYANOTYPE_BUILD, LOCAL_PARTNER, MISTAK_BUILD, noPartnerBuild, partnerTag,
         type PartnerBuild } from "./partner-build.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { LITE, STORED, testRecord } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK_REVIEW, THREE_MOVES } from "./mistak-review.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

/** What the cases need of a site. */
interface Site {
  name: string;
  /** The partners' test build that the cases need: none for Hedge School's, on the suite's baseURL. */
  build?: PartnerBuild;
  /** The start of the site's messages' names (partners.ts, PartnerSite's `messages`). */
  messages: string;
  /** The partner's origin, and its name in "Save to …". */
  partner: string;
  saveTo: string;
  /** A review file of the site's, with the engine's results. */
  file: string;
  /** A short game record for the link. */
  record: string;
  /** Before each page of `context` loads: the visitor has answered the consent notice, and the engine is on or off. */
  before: (context: BrowserContext, engine: boolean) => Promise<unknown>;
}

const HEDGE_SCHOOL: Site = {
  name: "Hedge School", messages: "hedge-school",
  partner: "https://www.enclosuregame.com", saveTo: "enclosuregame.com",
  file: "tests/fixtures/hedgefund-review.json",
  record: '[Event "meaf.us game"]\n[Site "meaf.us"]\n[Blue "Ann"]\n[Red "Bo"]\n[Result "*"]\n\n1. D10-E13 2. Q10-R8 O11-Q10 *\n',
  // The engine's default when on: the browser has no WebGPU here, so it runs on the CPU
  before: (context, engine) => keepAll(context, { [CONSENT_KEY]: { games: "denied" },
                                                  ...(engine ? {} : { [ENGINE_KEY]: { on: false } }) }),
};

const CYANOTYPE_SITE: Site = {
  name: "Cyanotype", build: CYANOTYPE_BUILD, messages: "cyanotype",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: STORED, record: testRecord(1),
  before: async (context, engine) => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: { on: engine, ...LITE } });
  },
};

const MISTAK_SITE: Site = {
  name: "Mistak", build: MISTAK_BUILD, messages: "mistak",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: MISTAK_REVIEW, record: THREE_MOVES,
  before: async (context, engine) => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: { on: engine, gpu: "off" } });
  },
};

/** The two ways that the browser does not keep a game: a fault of the store, and the browser's refusal. */
const FAILURES = [
  { title: "a fault of the store", fail: faultWrites, review: expectFaultReview },
  { title: "blocked site data", fail: blockStorage, review: (page: Page) => expectTabReview(page, "blocked") },
];

/** The review is done, and its Export menu's first entry is "Save to" the partner. */
async function expectSaveTo(page: Page, site: Site) {
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 }); // Export waits for the review
  await page.getByRole("button", { name: "Export" }).first().click();
  await expect(page.getByRole("menuitem").first()).toHaveText(new RegExp(`^Save to ${site.saveTo.replaceAll(".", "\\.")}`));
}

for (const site of [HEDGE_SCHOOL, CYANOTYPE_SITE, MISTAK_SITE]) {
  test.describe(site.name, { tag: partnerTag(site.build) }, () => {
    const at = (path: string, baseURL: string | undefined) => new URL(path, site.build?.base ?? baseURL).href;
    const save = `${site.partner}/save?game=1`;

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
          const arrival = await openKeptReview(page, site.partner, {
            address: at("/review#" + new URLSearchParams({ from: site.partner, save }), baseURL),
            file: readFileSync(site.file, "utf8"), messages: site.messages,
          });
          await review(arrival);
          await expectSaveTo(arrival, site);
        });
      });
    }
  });
}
