// The Export of a game's row in the Review tab's list, on the three sites (packages/review/src/GameList.svelte): a
// plain button stands in for the menu until its first use (ExportMenu.svelte, `light`). Its first click, tap, Enter,
// Space or ArrowDown opens the menu at once, the menu's entry works, Escape gives the focus back to the button, and the
// button reads as the menu's closed trigger. Each test keeps one reviewed game from the site's review file, with the
// engine off, so its Export opens. A site's cases skip, with a message, when its preview is not given. Run:
// npx playwright test tests/export-first-use.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type BrowserContext, type Locator, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { loadReviewFile } from "./review-file.ts";
import { LITE, noReview, openReviewTab, reviewStoredFile } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, openMistakReview, reviewTab } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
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
      await declineMistakGames(page.context()); // the consent banner would cover the page (mistak-consent.ts)
      await openMistakReview(page);
    },
    tab: page => reviewTab(page),
  },
];

/** The list's first row. */
const firstRow = (page: Page) => page.getByRole("region", { name: "Review a game" }).locator("li").first();
/** The first row's Export, once the list shows it, ready. It is still the stand-in: a menu's trigger has an id. */
async function standIn(page: Page): Promise<Locator> {
  const button = firstRow(page).getByRole("button", { name: "Export" });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  expect(await button.evaluate(b => b.id), "the stand-in, before its first use").toBe("");
  return button;
}
const menu = (page: Page) => page.getByRole("menu");
/** Saves the menu's review file by `use` of its entry (a click or a tap), and checks the file's name. */
async function saveReviewFile(page: Page, use: (entry: Locator) => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent("download"),
                                    use(page.getByRole("menuitem", { name: /^Review file/ }))]);
  expect(file.suggestedFilename()).toMatch(/\.json$/);
}
/** The button's attributes, by name, but its id. */
const attributes = (button: Locator) => button.evaluate(b =>
  Object.fromEntries(b.getAttributeNames().filter(n => n !== "id").sort().map(n => [n, b.getAttribute(n)])));

for (const site of SITES) {
  test.describe(site.name, () => {
    test.beforeEach(async ({ page, context }) => {
      test.setTimeout(240_000);
      await site.keep(page, context);
      await site.tab(page);
    });

    test("a click opens the menu at the first try, and its entry saves the review file", async ({ page }) => {
      await (await standIn(page)).click();
      await expect(menu(page)).toBeVisible({ timeout: 5_000 });
      await saveReviewFile(page, entry => entry.click());
    });

    test("Enter, Space and ArrowDown after Tab open the menu at once, and Escape gives the focus back",
         async ({ page }) => {
      for (const [k, key] of ["Enter", "Space", "ArrowDown"].entries()) {
        if (k > 0) await site.tab(page); // a new load: the stand-in again
        const button = await standIn(page);
        await firstRow(page).getByRole("link").focus();
        await page.keyboard.press("Tab");
        await expect(button, key).toBeFocused();
        await page.keyboard.press(key);
        await expect(menu(page), key).toBeVisible({ timeout: 5_000 });
        await page.keyboard.press("Escape");
        await expect(menu(page), key).toHaveCount(0);
        await expect(button, key).toBeFocused();
        await expect(button, key).toHaveAttribute("aria-expanded", "false");
      }
      // The menu, once in the page, opens by its key too, and its entry works
      await page.keyboard.press("Enter");
      await saveReviewFile(page, entry => entry.click());
    });

    test("the stand-in reads as the closed trigger: the row's tree and the button's attributes", async ({ page }) => {
      const row = firstRow(page);
      const button = await standIn(page);
      const before = { tree: await row.ariaSnapshot(), attributes: await attributes(button) };
      await button.click();
      await expect(menu(page)).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press("Escape");
      await expect(menu(page)).toHaveCount(0);
      expect(await button.evaluate(b => b.id), "the menu's trigger, after its first use").not.toBe("");
      await page.mouse.move(0, 0);
      // The first use brings one thing more, the toast's status (Toast.svelte): it has no text, so nothing reads it
      const tree = await row.ariaSnapshot(), status = /\n *- status$/m;
      expect(tree).toMatch(status);
      expect({ tree: tree.replace(status, ""), attributes: await attributes(button) }).toEqual(before);
    });

    test.describe("on a touch screen", () => {
      test.use({ hasTouch: true });

      test("a tap opens the menu at the first try, and its entry saves the review file", async ({ page }) => {
        await (await standIn(page)).tap();
        await expect(menu(page)).toBeVisible({ timeout: 5_000 });
        await saveReviewFile(page, entry => entry.tap());
      });
    });
  });
}
