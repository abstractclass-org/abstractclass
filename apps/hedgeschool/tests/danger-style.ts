// The look of a button that ends something for good (`btn-danger`, packages/site/src/site.css): the danger fill
// (--danger) with white text, in each theme. Practice's confirm button and a game's Delete question take it.
import { expect, type Locator } from "@playwright/test";

/** The danger fill (--danger, site.css) in each theme: the red of the review's Blunder label. */
export const DANGER_FILL = { light: "rgb(212, 58, 58)", dark: "rgb(226, 72, 69)" } as const;

/** Waits until a button has the danger fill, its border and the white text, in the light theme and then the dark. */
export async function expectDangerStyle(button: Locator) {
  for (const theme of ["light", "dark"] as const) {
    await button.page().evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
    await expect(button, theme).toHaveCSS("background-color", DANGER_FILL[theme]);
    await expect(button, theme).toHaveCSS("border-top-color", DANGER_FILL[theme]);
    await expect(button, theme).toHaveCSS("color", "rgb(255, 255, 255)");
  }
}
