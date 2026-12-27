// The board editor's page in the browser tests, on each site. editor-typed-early.spec.ts, which types before the page's
// code runs, opens it by itself. scripts/editor-typed.test.mjs asks for this helper in each other spec that types in
// the field by its id.
import { expect, type Page } from "./page-log.ts";

/** Opens the board editor at `url`, waits until the page has written its position in the field, and returns the field.
 *  Cyanotype's and Mistak's fields are in the prerendered page, empty, and the page's code writes the position there as
 *  it starts. A fill at that moment leaves its text behind the position. */
export async function openEditorPage(page: Page, url: string) {
  await page.goto(url);
  const field = page.locator("#position-text");
  await expect(field).toBeVisible({ timeout: 120_000 });
  await expect(field).toHaveValue(/\S/, { timeout: 120_000 });
  return field;
}
