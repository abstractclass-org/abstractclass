// The Delete of a game's row in the Review tab's list asks first (packages/site/src/ConfirmDialog.svelte), and the
// question's Delete has the danger fill (`btn-danger`, site.css) on the three sites, in both themes. Mistak's style
// imports no practice style, so this case guards that the utility comes from the site package. Each test keeps one
// reviewed game from the site's review file, with the engine off. A site's case skips, with a message, when its
// preview is not given. Run: npx playwright test tests/delete-danger.spec.ts --project=chromium, with BASE_URL,
// CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { loadReviewFile } from "./review-file.ts";
import { LITE, noReview, openReviewTab, reviewStoredFile } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, openMistakReview, reviewTab } from "./mistak-review.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE } from "../../cyanotype/src/lib/site.ts";
import { CONSENT_KEY, ENGINE_KEY as HEDGE_SCHOOL_ENGINE } from "../src/lib/keys.ts";

/** A site as these tests use it: its name, its keep of one reviewed game, and its Review tab. */
interface Site {
  name: string;
  keep: (page: Page, context: BrowserContext) => Promise<void>;
  tab: (page: Page) => Promise<void>;
}

const SITES: Site[] = [
  {
    name: "Hedge School",
    keep: async page => {
      await keepBefore(page, CONSENT_KEY, { games: "denied" });
      await keepBefore(page, HEDGE_SCHOOL_ENGINE, { on: false, gpu: "off" });
      await page.goto("/review");
      await loadReviewFile(page, "tests/fixtures/hedgefund-review.json");
      await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 300_000 });
    },
    tab: async page => { await page.goto("/review"); },
  },
  {
    name: "Cyanotype",
    keep: async (page, context) => {
      const skip = await noReview(page);
      test.skip(!!skip, skip);
      await declineGames(context);
      await keepBefore(page, CYANOTYPE_ENGINE, { ...LITE, on: false });
      await reviewStoredFile(page);
    },
    tab: page => openReviewTab(page),
  },
  {
    name: "Mistak",
    keep: async page => {
      test.skip(!MISTAK, NO_MISTAK);
      await openMistakReview(page);
    },
    tab: page => reviewTab(page),
  },
];

// The danger fill (--danger, site.css) in each theme, as cyanotype-practice.spec.ts gives it.
const DANGER_FILL = { light: "rgb(212, 58, 58)", dark: "rgb(226, 72, 69)" } as const;

for (const site of SITES) {
  test(`${site.name}: the question's Delete has the danger fill and white text, in both themes`,
       async ({ page, context }) => {
    test.setTimeout(240_000);
    await site.keep(page, context);
    await site.tab(page);
    const row = page.getByRole("region", { name: "Review a game" }).locator("li").first();
    await row.getByRole("button", { name: /^Delete / }).click();
    const action = page.getByRole("alertdialog", { name: "Delete this game?" }).getByRole("button", { name: "Delete" });
    await expect(action).toBeEnabled(); // after the double-click time: the fill is for an enabled button only
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
      await expect(action, theme).toHaveCSS("background-color", DANGER_FILL[theme]);
      await expect(action, theme).toHaveCSS("border-top-color", DANGER_FILL[theme]);
      await expect(action, theme).toHaveCSS("color", "rgb(255, 255, 255)");
    }
  });
}
