// The players' cards beside the score bar in a window of 320 pixels, the least width that the sites serve: a card's
// numbers stay in the card, and the bar is shorter where they need more than the card's share of the row
// (packages/review/src/PlayerCard.svelte, stripRow). Texts' widths follow the font: run a case that uses it on Windows
// with HS_TEST_FONTS too (page-log.ts). CI's Tests run it in DejaVu Sans on Linux and in Segoe UI on Windows.
import { expect, type Page } from "./page-log.ts";

/** How far each visible card's texts run past its box, in pixels, and the width of the bar between the two. */
export const readCards = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const cards = [...document.querySelectorAll<HTMLElement>("[data-player-card]")]
    .filter(card => card.offsetWidth && getComputedStyle(card).visibility === "visible");
  const row = cards[0]?.closest("[data-strip]")?.querySelector("[aria-label]");
  return {
    bar: row ? row.children[1].getBoundingClientRect().width : 0,
    past: cards.map(card => {
      const own = card.getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(card.lastElementChild!);
      return Math.max(...[...range.getClientRects()].map(box => Math.max(own.left - box.left, box.right - own.right)));
    }),
  };
});

/** Checks the row of the page's two cards at 320 pixels, and at 390, where the numbers fit in both fonts and the bar
 *  has its 6rem. `numbers`: the texts that a card must hold, so that the case has the numbers it is for. */
export async function expectNumbersInCards(page: Page, numbers: RegExp) {
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards).toHaveText([numbers, numbers], { timeout: 120_000 });
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const { bar, past } = await readCards(page);
    expect(past, `the cards at ${width} px`).toHaveLength(2);
    expect(Math.max(...past), `the numbers past their card at ${width} px`).toBeLessThanOrEqual(0);
    if (width === 390) expect(bar, "the bar's width at 390 px").toBeGreaterThanOrEqual(95.9);
    else expect(bar, "the bar's width at 320 px").toBeGreaterThan(32); // well over its least, 1rem
  }
}
