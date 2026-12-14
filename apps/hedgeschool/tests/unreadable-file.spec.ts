// A file that the browser cannot read (packages/analysis's files.ts, chosenText), on the three sites: one that was
// deleted or moved after the player chose it. Its read rejects. The Review tab's "Load a review file" and the Analysis
// board's "Load an analysis file…" then show their notice, and the Review tab leaves its loading state. The page's
// script makes the read of a file named UNREADABLE reject, as the browser's read of such a file does: a test cannot
// delete a file between its choice and the page's read. Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no
// preview, and Mistak's when MISTAK_BASE_URL gives none. Run: npx playwright test tests/unreadable-file.spec.ts
// --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { fileInput } from "./review-file.ts";

const UNREADABLE = "unreadable.json";
/** Why the read failed, in the site's words, after the notice's start. */
const WHY = "the browser cannot read it. Load the file again.";

/** Makes the page's read of a file named UNREADABLE reject, with the browser's error for a file that it cannot read. */
const rejectRead = (page: Page) => page.addInitScript(name => {
  const text = File.prototype.text;
  File.prototype.text = function (this: File) {
    return this.name === name ?
      Promise.reject(new DOMException("The requested file could not be read.", "NotReadableError")) : text.call(this);
  };
}, UNREADABLE);

const chooseUnreadable = (page: Page) =>
  fileInput(page).setInputFiles({ name: UNREADABLE, mimeType: "application/json", buffer: Buffer.from("{}") });

const SITES = [
  { name: "Hedge School", origin: () => undefined, skip: "" },
  { name: "Cyanotype", origin: () => CYANOTYPE, skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview" },
  { name: "Mistak", origin: () => MISTAK, skip: MISTAK ? "" : NO_MISTAK },
];

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);
    const at = (path: string) => (site.origin() ? new URL(path, site.origin()).href : path);

    test.beforeEach(({ page }) => rejectRead(page));

    test("the Review tab: a file that the browser cannot read shows the notice, and the tab leaves its loading state",
         async ({ page }) => {
      await page.goto(at("/review"));
      // The page has chosen the tab (ReviewHome.svelte, `data-ready`): its code then reads a chosen file
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await chooseUnreadable(page);
      await expect(page.getByRole("alert")).toHaveText(`${site.name} could not load this file: ${WHY}`, { timeout: 60_000 });
      const load = page.locator("label:has(input[type=file])");
      await expect(load).toHaveText("Load a review file");
      await expect(fileInput(page)).toBeEnabled();
    });

    test("the Analysis board: a file that the browser cannot read shows the notice", async ({ page }) => {
      await page.goto(at("/analysis"));
      await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 180_000 });
      await chooseUnreadable(page);
      await expect(page.getByRole("alert")).toHaveText(`The Analysis board cannot load this file: ${WHY}`,
                                                       { timeout: 60_000 });
      await expect(page.locator("main.review:not([aria-busy])")).toBeVisible();
    });
  });
}
