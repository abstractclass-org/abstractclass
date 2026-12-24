// Support Us in the browser tests, on each site (packages/site/src/SupportDialog.svelte): support-open.spec.ts checks
// its openings, and layout.spec.ts its layout.
import { expect, type Page } from "./page-log.ts";

/** Opens Support Us as the window's width gives it, from the header's button or, below 640 pixels, from the site's
 *  menu, and returns its dialog. */
export async function openSupport(page: Page) {
  if (page.viewportSize()!.width >= 640) {
    await page.locator("header").getByRole("button", { name: "Support Us" }).click();
  } else {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Support Us" }).click();
  }
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}
