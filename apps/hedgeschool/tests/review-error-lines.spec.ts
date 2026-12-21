// The Review tab's two error lines on the three sites: the form's line (a game record that the site cannot read) and
// the file's line (a file that is not a review file). Each line takes the error's colour (`text-error`, --error in
// packages/site/src/site.css), in both themes, and so does the border of Mistak's game record field when the site
// cannot read its record. Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when
// MISTAK_BASE_URL gives none. Run: npx playwright test tests/review-error-lines.spec.ts --project=chromium, with
// BASE_URL, CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { expect, test, type Locator } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";
import { fileInput } from "./review-file.ts";

/** The error's colour (--error, site.css) in each theme. */
const ERROR = { light: "rgb(198, 43, 47)", dark: "rgb(226, 72, 69)" } as const;

/** Waits until a line (or, with `property`, another of its colours) has the error's colour, in the light theme and
 *  then the dark. */
async function expectErrorColour(line: Locator, property = "color") {
  for (const theme of ["light", "dark"] as const) {
    await line.page().evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    await expect(line, theme).toHaveCSS(property, ERROR[theme]);
  }
}

const SITES = [
  { name: "Hedge School", origin: () => undefined, skip: "" },
  { name: "Cyanotype", origin: () => CYANOTYPE, skip: CYANOTYPE ? "" : "CYANOTYPE_BASE_URL gives no Cyanotype preview" },
  { name: "Mistak", origin: () => MISTAK, skip: MISTAK ? "" : NO_MISTAK },
];

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);
    const at = (path: string) => (site.origin() ? new URL(path, site.origin()).href : path);

    test("the Review tab: the form's error line has the error's colour, in both themes", async ({ page }) => {
      await page.goto(at("/review"));
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await page.locator("form textarea").fill("not a game");
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const line = page.locator("form [role=alert]");
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
    });

    test("the Review tab: the file's error line has the error's colour, in both themes", async ({ page }) => {
      await page.goto(at("/review"));
      // The page has chosen the tab (ReviewHome.svelte, `data-ready`): its code then reads a chosen file
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await fileInput(page).setInputFiles({ name: "not-a-review.json", mimeType: "application/json",
                                            buffer: Buffer.from("{}") });
      const line = page.getByRole("alert").filter({ hasText: `${site.name} could not load this file` });
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
    });
  });
}

// Mistak's game record field marks a record that the site cannot read with a border in the error's colour
// (aria-invalid). Hedge School's and Cyanotype's fields have no such border.
test.describe("Mistak's field", () => {
  test.skip(!MISTAK, NO_MISTAK);

  test("the Review tab: the field of a record that the site cannot read has the error's border, in both themes",
       async ({ page }) => {
    await page.goto(new URL("/review", MISTAK).href);
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    const field = page.locator("form textarea");
    await field.fill("not a game");
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expect(field).toHaveAttribute("aria-invalid", "true", { timeout: 60_000 });
    await expectErrorColour(field, "border-top-color");
  });
});
