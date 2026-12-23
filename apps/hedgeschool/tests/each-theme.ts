import type { Page } from "@playwright/test";

/** Runs `check` in the light theme and then in the dark, each set on the page as the player's own choice is. */
export async function inEachTheme(page: Page, check: (theme: "light" | "dark") => Promise<void>) {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    await check(theme);
  }
}
