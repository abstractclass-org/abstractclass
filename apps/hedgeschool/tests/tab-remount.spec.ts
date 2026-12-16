// A tab whose browser keeps no site data (blocked, not-kept.ts) holds its games in the tab's memory
// (@abstractclass/storage/db.ts), so a change of the review's game mounts the page again in place of a load
// (@abstractclass/site/tabPage.svelte.ts, reloadPage). On each site: the review of game A, then game B by its address
// (the `#`, as the Review tab's list and an address pasted bring it). A's engine workers end, as a load of the page
// ended them, and B's review starts with its own. The Review tab with no game between them mounts the page again too.
// The engine's search is off: the rules' worker runs. Run: npx playwright test tests/tab-remount.spec.ts
// --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput } from "./review-file.ts";
import { blockStorage, expectTabReview, expectWorkersEnd } from "./not-kept.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, noReview, openReviewTab, testRecord } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, keepEngineOff, reviewTab } from "./mistak-review.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";

/** Each site: how its case starts, the Review tab, and its two games' records. */
const SITES: { site: string; start(page: Page): Promise<string>; tab(page: Page): Promise<void>; label: string;
               games: [string, string] }[] = [
  {
    site: "Hedge School",
    start: async page => {
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, ENGINE_KEY, { on: false });
      return "";
    },
    tab: async page => {
      await page.goto("/review");
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    },
    label: "A game record",
    games: ["1. A10-D9 *", "1. A10-D9 2. N11-Q10 K9-N11 *"],
  },
  {
    site: "Cyanotype",
    start: async page => {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(page.context());
      await keepBefore(page, CYANOTYPE_ENGINE_KEY, { on: false, ...LITE });
      return "";
    },
    tab: page => openReviewTab(page),
    label: "A game record",
    games: [testRecord(2), testRecord(3)],
  },
  {
    site: "Mistak",
    start: async page => {
      if (!MISTAK) return NO_MISTAK;
      await keepEngineOff(page);
      return "";
    },
    tab: page => reviewTab(page),
    label: "A link to a game, or a game record",
    games: ['[Size "5"]\n\n1. a1 e5 *\n', THREE_MOVES],
  },
];

for (const { site, start, tab, label, games } of SITES) {
  test(`${site}: another game's review in a tab that keeps nothing ends the first review's workers`, async ({ page }) => {
    test.setTimeout(240_000);
    test.skip(site === "Cyanotype" && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    const skip = await start(page);
    test.skip(!!skip, skip);
    await blockStorage(page);
    const paste = async (record: string) => {
      await page.getByLabel(label, { exact: true }).fill(record);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, "blocked");
      await expect.poll(() => page.workers().length, { timeout: 60_000 }).toBeGreaterThan(0);
      return id;
    };
    await tab(page);
    const b = await paste(games[1]);
    // The Review tab, with no game: the page mounts again, and its paste box shows
    await page.evaluate(() => { location.hash = ""; });
    await expect(page.getByLabel(label, { exact: true })).toBeVisible({ timeout: 60_000 });
    const a = await paste(games[0]);
    expect(a).not.toBe(b);
    // Game B by its address: A's workers end, and B's review starts with its own
    await expectWorkersEnd(page, async () => {
      await page.evaluate(id => { location.hash = `#game=${id}`; }, b);
      await expectTabReview(page, "blocked");
      await expect(page).toHaveURL(url => url.hash === `#game=${b}`);
      await expect.poll(() => page.workers().length, { timeout: 60_000 }).toBeGreaterThan(0);
    });
  });
}
