// Cyanotype and Mistak as the specs of a partner's exchange need them (partner-exchange.spec.ts and
// partner-keep-failure.spec.ts): each site's partners' test build, its partner, and what its cases send and keep.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { keepAll } from "./keep-before.ts";
import { CYANOTYPE_BUILD, LOCAL_PARTNER, MISTAK_BUILD, type PartnerBuild } from "./partner-build.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { LITE, STORED, testRecord } from "./cyanotype-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK_REVIEW, THREE_MOVES, engineAtReview } from "./mistak-review.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { ENGINE_KEY as MISTAK_ENGINE } from "../../mistak/src/lib/site.ts";

/** What the cases need of a site. */
export interface PartnerCaseSite {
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
  /** Before each page of `context` loads: the visitor has answered the consent notice, and the engine is on or off. On
   *  Cyanotype and Mistak it is at the depth of `file`, so that a review finds the file's results. */
  before: (context: BrowserContext, engine: boolean) => Promise<unknown>;
}

/** A site whose cases run on its partners' test build alone. */
type TestBuildSite = PartnerCaseSite & { build: PartnerBuild };

export const CYANOTYPE_SITE: TestBuildSite = {
  name: "Cyanotype", build: CYANOTYPE_BUILD, messages: "cyanotype",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: STORED, record: testRecord(1),
  before: async (context, engine) => {
    await declineGames(context);
    await keepAll(context, { [CYANOTYPE_ENGINE]: { on: engine, ...LITE } });
  },
};

export const MISTAK_SITE: TestBuildSite = {
  name: "Mistak", build: MISTAK_BUILD, messages: "mistak",
  partner: LOCAL_PARTNER, saveTo: "the local test site", file: MISTAK_REVIEW, record: THREE_MOVES,
  before: async (context, engine) => {
    await declineMistakGames(context);
    await keepAll(context, { [MISTAK_ENGINE]: engineAtReview(engine) });
  },
};

/** The review is done, and its Export menu's first entry is "Save to" the partner. Answers the entry, in the open
 *  menu. */
export async function expectSaveTo(page: Page, { saveTo }: PartnerCaseSite) {
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 }); // Export waits for the review
  await page.getByRole("button", { name: "Export" }).first().click();
  const first = page.getByRole("menuitem").first();
  await expect(first).toHaveText(new RegExp(`^Save to ${saveTo.replaceAll(".", "\\.")}`));
  return first;
}
