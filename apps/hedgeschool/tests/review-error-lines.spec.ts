// The Review tab's two error lines on the three sites: the form's line (a game record that the site cannot read) and
// the file's line (a file that is not a review file). Each line takes the error's colour (`text-error`, --error in
// packages/site/src/site.css), in both themes, and so does the border of the game record field (aria-invalid). The
// field's description starts with the form's line. The line and the border go when the player types. The same
// text again gives a new line, and so does a second text in the board editor's field that fails for the same reason. The
// Import dialog's line is in import-dialog-problem.spec.ts. Cyanotype's cases skip when
// CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none. Run:
// npx playwright test tests/review-error-lines.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test } from "./page-log.ts";
import { expectErrorColour } from "./error-colour.ts";
import { openEditorPage } from "./editor-page.ts";
import { markOld, newLine } from "./new-line.ts";
import { fileInput, loadReviewFile } from "./review-file.ts";
import { SITES } from "./three-sites.ts";

for (const site of SITES) {
  test.describe(site.name, () => {
    test.skip(!!site.skip, site.skip);

    test("the Review tab: the form's error line and the field's border are red until the player types", async ({ page }) => {
      await page.goto(site.at("/review"));
      // The page has chosen the tab (ReviewTab.svelte, `data-ready`): Svelte has then attached the form's handler
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      const field = page.locator("form textarea");
      await field.fill("not a game");
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const line = page.locator("form [role=alert]");
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await expectErrorColour(field, "border-top-color");
      const problem = (await line.textContent())!, hint = (await page.locator("#game-hint").textContent())!;
      await expect(field).toHaveAccessibleDescription(`${problem} ${hint}`); // why a screen reader says "invalid"
      await field.press("End");
      await expect(line).toBeVisible(); // a key that changes no text leaves the line
      await field.press("x");
      await expect(line).toHaveCount(0);
      await expect(field).toHaveAttribute("aria-invalid", "false");
      await expect(field).toHaveAccessibleDescription(hint);
      await expect(field).toHaveValue("not a gamex");
    });

    test("the Review tab: the same problem twice gives a new line, which a screen reader says again", async ({ page }) => {
      await page.goto(site.at("/review"));
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await page.locator("form textarea").fill("not a game");
      const review = page.getByRole("button", { name: "Review", exact: true }), line = page.locator("form [role=alert]");
      await review.click();
      await expect(line).toBeVisible({ timeout: 60_000 });
      const problem = (await line.textContent())!;
      await markOld(line);
      await review.click();
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
      await expect(review).toBeFocused();
    });

    test("the board editor: a second text that fails for the same reason gives a new line", async ({ page }) => {
      const field = await openEditorPage(page, site.at("/editor")), line = page.locator("p[role=alert]");
      const read = async (text: string) => { await field.fill(text); await field.press("Enter"); };
      await read("not a position");
      await expect(line).toBeVisible();
      const problem = (await line.textContent())!;
      await markOld(line);
      await read("nor a position");
      await expect(newLine(line)).toHaveText(problem);
      await expect(line).toHaveCount(1);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue("nor a position");
    });

    test("the Review tab: the file's error line has the error's colour, in both themes", async ({ page }) => {
      await page.goto(site.at("/review"));
      await loadReviewFile(page, { name: "not-a-review.json", mimeType: "application/json",
                                   buffer: Buffer.from("{}") });
      const line = page.getByRole("alert").filter({ hasText: `${site.name} could not load this file` });
      await expect(line).toBeVisible({ timeout: 60_000 });
      await expectErrorColour(line);
    });
  });
}
