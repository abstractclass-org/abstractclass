// A partner's game that the browser does not keep keeps the partner's save page (Hedge School's design 18): its review
// opens from the tab, and its Export menu offers "Save to …" first, as for a kept game. The two ways in that name a save
// page: a partner's link to the import page (`record=` and `save=`, the import page's keepAndReview or Hedge School's
// reviewImport), and a review that a partner kept (`from=` and `save=`, @abstractclass/import/partners.ts,
// receiveKeptReview). After a fault of the store (not-kept.ts, faultWrites), the tab's memory holds the game, and the
// save page goes there too (@abstractclass/analysis/games.ts, keepThen). After a refusal (blocked site data,
// blockStorage) the tab's memory holds the game, as it did before the fault's case. Playwright's routes serve the
// partner's pages: no request goes to the partner's site.
//
// Hedge School's partner is enclosuregame.com. Cyanotype and Mistak have no partner site: only their partners' test
// build (VITE_PARTNER_TEST=1) takes a partner's pages, those of the local test site on localhost. Their cases are in
// this file only when the test runs with VITE_PARTNER_TEST=1, on such builds of the two sites: the suite's builds take
// no partner, so the cases are not there to skip. Hedge School's run on every build.
//
// Each case opens a fresh browser context, so its store starts empty. The engine is off for a review that a partner
// kept: its file holds the results. A link's game is short, and the engine reviews it on the CPU. Run: npx playwright
// test tests/partner-keep-failure.spec.ts --project=chromium, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL, and with
// VITE_PARTNER_TEST=1 on the partners' test builds for Cyanotype's and Mistak's cases.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { blockStorage, expectFaultReview, expectTabReview, faultWrites } from "./not-kept.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, STORED, noReview, testRecord } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, THREE_MOVES } from "./mistak-review.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

/** What the cases need of a site. */
interface Site {
  name: string;
  /** The preview's address, or null for Hedge School's (the suite's baseURL). */
  base: string | null | undefined;
  /** Why the cases cannot run here, or "". */
  skip: (page: Page) => Promise<string>;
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

/** Keeps `values` in each page's local storage before the page's code runs. */
const keepAll = (context: BrowserContext, values: Record<string, object>) => context.addInitScript(entries => {
  try {
    for (const [k, v] of entries) localStorage.setItem(k, v);
  } catch { /* about:blank has no storage */ }
}, Object.entries(values).map(([k, v]) => [k, JSON.stringify(v)]));

const LOCAL_PARTNER = "http://localhost"; // the partners' test site: Playwright's routes answer it

const HEDGE_SCHOOL: Site = {
  name: "Hedge School", base: null, skip: async () => "", messages: "hedge-school",
  partner: "https://www.enclosuregame.com", saveTo: "enclosuregame.com",
  file: "tests/fixtures/hedgefund-review.json",
  record: '[Event "meaf.us game"]\n[Site "meaf.us"]\n[Blue "Ann"]\n[Red "Bo"]\n[Result "*"]\n\n1. D10-E13 2. Q10-R8 O11-Q10 *\n',
  // The engine's default when on: the browser has no WebGPU here, so it runs on the CPU
  before: (context, engine) => keepAll(context, { [CONSENT_KEY]: { games: "denied" },
                                                  ...(engine ? {} : { [ENGINE_KEY]: { on: false } }) }),
};

const CYANOTYPE_SITE: Site = {
  name: "Cyanotype", base: CYANOTYPE, skip: noReview, messages: "cyanotype",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: STORED, record: testRecord(2),
  before: async (context, engine) => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: { on: engine, ...LITE } });
  },
};

const MISTAK_SITE: Site = {
  name: "Mistak", base: MISTAK, skip: async () => (MISTAK ? "" : NO_MISTAK), messages: "mistak",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: MISTAK_REVIEW, record: THREE_MOVES,
  before: async (context, engine) => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: { on: engine, gpu: "off" } });
  },
};

const SITES = process.env.VITE_PARTNER_TEST === "1" ? [HEDGE_SCHOOL, CYANOTYPE_SITE, MISTAK_SITE] : [HEDGE_SCHOOL];

/** The two ways that the browser does not keep a game: a fault of the store, and the browser's refusal. */
const FAILURES = {
  fault: { title: "a fault of the store", fail: faultWrites, review: (page: Page) => expectFaultReview(page) },
  blocked: { title: "blocked site data", fail: blockStorage, review: (page: Page) => expectTabReview(page, "blocked") },
} as const;

/** The review is done, and its Export menu's first entry is "Save to" the partner. */
async function expectSaveTo(page: Page, site: Site) {
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 }); // Export waits for the review
  await page.getByRole("button", { name: "Export" }).first().click();
  await expect(page.getByRole("menuitem").first()).toHaveText(new RegExp(`^Save to ${site.saveTo.replaceAll(".", "\\.")}`));
}

for (const site of SITES) {
  test.describe(site.name, () => {
    const at = (path: string, baseURL: string | undefined) => new URL(path, site.base ?? baseURL).href;
    const save = `${site.partner}/save?game=1`;

    test.beforeEach(async ({ page, context }) => {
      const skip = await site.skip(page);
      test.skip(!!skip, skip);
      // The partner's pages
      await context.route(`${site.partner}/**`, route =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The partner's page</title>" }));
    });

    for (const { title, fail, review } of Object.values(FAILURES)) {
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
          await page.goto(`${site.partner}/kept`);
          const address = at("/review#" + new URLSearchParams({ from: site.partner, save }), baseURL);
          // The partner's page (Hedge School's design 18): it opens the review with window.open, and sends the review
          // file when the review asks for it.
          const [arrival] = await Promise.all([
            context.waitForEvent("page"),
            page.evaluate(([file, address, messages]) => {
              addEventListener("message", event => {
                if (event.data?.type === `${messages}:ready`) {
                  (event.source as Window).postMessage({ type: `${messages}:review`, protocol: 1, review: file },
                                                       event.origin);
                }
              });
              open(address);
            }, [readFileSync(site.file, "utf8"), address, site.messages] as const),
          ]);
          await review(arrival);
          await expectSaveTo(arrival, site);
        });
      });
    }
  });
}
