// The card of learning from mistakes (docs/design/35-learning-from-mistakes.md) in the browser tests: its parts, its
// states, and a try played on Hedge School's board. The game, its made-up results and the tries are learn-data.ts's.
import { expect, type Page } from "@playwright/test";

export * from "./learn-data.ts";

export const board = (page: Page) => page.locator("svg[aria-label='Enclosure board']");
export const card = (page: Page) => page.locator("[data-learn]");
/** The card's text, and one of its buttons by its whole name. */
export const text = (page: Page) => card(page).getByRole("status");
export const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
/** The line that says where the review's board is, beside its step buttons. */
export const status = (page: Page) => page.locator(".step-dock p").first();
/** The state of the card (learn.ts, LearnStep), once it is `step`. */
export const cardIs = (page: Page, step: string, timeout = 10_000) => expect(card(page)).toHaveAttribute("data-learn", step, { timeout });
/** Opens the mode from the Report on a side's mistakes. */
export async function openLearn(page: Page, side = "Blue") {
  const button = page.getByRole("button", { name: `Learn from ${side}'s mistakes` });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await button.click();
}
/** Plays edges on the board as a player does: a click on each end. */
export async function playEdges(page: Page, edges: string[]) {
  for (const edge of edges) {
    const before = await page.locator("[data-learn] [role=status]").textContent();
    for (const point of edge.split("-")) await board(page).locator(`circle.hit[aria-label='${point}']`).click(); // once the rules have come
    await expect(page.locator("[data-learn] [role=status]")).not.toHaveText(before ?? "");
  }
}
