// The engine settings' panel (packages/review/src/ReviewView.svelte), which the gear in the engine header's line opens
// and closes: one way to it for the specs of every site.
import { expect, type Page } from "./page-log.ts";

const gear = (page: Page) => page.getByRole("button", { name: "Engine settings" });
const region = (page: Page) => page.getByRole("region", { name: "Engine settings" });

/** Presses the gear, waiting for it at most `timeout` (with none, as long as the test may run), and gives the panel,
 *  which must show then. The press closes a panel that is open already, so this also checks that it was closed. */
export async function openSettings(page: Page, timeout?: number) {
  await gear(page).click({ timeout });
  await expect(region(page)).toBeVisible();
  return region(page);
}

/** Gives the panel, open: it presses the gear only when the panel is closed. It waits for the gear first, as a page
 *  that still loads shows neither. */
export async function settingsPanel(page: Page) {
  await gear(page).waitFor();
  return (await region(page).isVisible()) ? region(page) : openSettings(page);
}

/** Closes the open panel with the gear, so that the move list shows again. */
export async function closeSettings(page: Page) {
  await gear(page).click();
  await expect(region(page)).toHaveCount(0);
}
