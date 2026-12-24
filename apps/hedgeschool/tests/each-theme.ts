import type { Page } from "@playwright/test";

export type Theme = "light" | "dark";

/** Changes the page to the theme `theme`, as the theme menu does (theme.svelte.ts sets the root's data-theme). */
export const setTheme = (page: Page, theme: Theme) =>
  page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);

/** Runs `check` in the light theme and then in the dark, each set on the page as the player's own choice is. */
export async function inEachTheme(page: Page, check: (theme: Theme) => Promise<void>) {
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await check(theme);
  }
}
