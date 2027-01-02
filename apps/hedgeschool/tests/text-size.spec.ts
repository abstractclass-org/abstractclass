// A larger text size in the browser's settings: the body's text grows with it (packages/site/src/site.css), as the
// sizes in rem do, and the players' cards above the board hold their numbers, on the three sites. The cards' widths are
// in rem and in the font's digits (packages/review/src/PlayerCard.svelte), and Mistak's rule for a smaller reserve is
// too (its app.css): a body of a fixed size pulled the two apart, and "0 capstones" left its card at 20 pixels
// (abscls-241j5). Each text's width follows the font: on Windows, run the cases with HS_TEST_FONTS too (page-log.ts).
import { expect, test, type Page } from "./page-log.ts";
import { noReview, reviewStoredFile, wholeReview } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { openReviewFile } from "./review-file.ts";

/** The text size in pixels: Chrome's setting "Large". The browser's default is 16. */
const SIZE = 20;
// The browser's own setting, as a player gives it. A media query in rem reads it, and does not read the font size of
// the root, which a style on the page would set.
test.use({
  launchOptions: async ({}, use, { project }) => {
    const own = project.use.launchOptions;
    await use({ ...own, args: [...own?.args ?? [], `--blink-settings=defaultFontSize=${SIZE}`] });
  },
});

/** The body's text size in pixels, and how far each player's card that shows lets its texts run past it. */
const read = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const cards = [...document.querySelectorAll<HTMLElement>("[data-player-card]")]
    .filter(card => card.checkVisibility({ visibilityProperty: true })); // not the unseen copies (PlayerRow.svelte)
  return {
    body: parseFloat(getComputedStyle(document.body).fontSize),
    past: cards.map(card => {
      const own = card.getBoundingClientRect(), range = document.createRange();
      range.selectNodeContents(card.lastElementChild!);
      return Math.max(...[...range.getClientRects()].map(box => Math.max(own.left - box.left, box.right - own.right)));
    }),
  };
});

// Each site's narrowest window: at 320 pixels, two scores of four digits leave the bar no room in DejaVu Sans
const HEDGEFUND = "tests/fixtures/hedgefund-review.json";
for (const [site, from, skip, open, numbers] of [
  ["Hedge School", 360, () => "", (page: Page) => openReviewFile(page, HEDGEFUND, {
    engine: { on: false }, consent: { games: "denied" }, display: { win: "bar" } }), /Score\s*\d,\d{3}.*Area\s*\d{3}/],
  ["Cyanotype", 360, noReview, (page: Page) => reviewStoredFile(page, wholeReview(), { win: "bar" }),
    /\d,\d{3}\s*points.*\d\s*stars/],
  ["Mistak", 320, () => (MISTAK ? "" : NO_MISTAK), (page: Page) => openMistakReview(page), /\d\s*capstones?\s*$/],
] as const) test(`the cards hold their numbers at a text size of ${SIZE} pixels on ${site}`, async ({ page }) => {
  const why = await skip(page);
  test.skip(!!why, why || "");
  await open(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("End"); // the widest numbers: thousands, and "0 capstones"
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards).toHaveText([numbers, numbers], { timeout: 60_000 });
  const found: string[] = [];
  for (const width of [320, 340, 360, 400, 440, 1280].filter(width => width >= from)) {
    await page.setViewportSize({ width, height: 900 });
    const { body, past } = await read(page);
    expect(past, `the cards at ${width} px`).toHaveLength(2);
    if (body !== SIZE * 15 / 16) found.push(`${width} px: the body's text is ${body} pixels`);
    if (Math.max(...past) > 0) found.push(`${width} px: ${past.map(p => p.toFixed(1)).join(" and ")} pixels past the cards`);
  }
  expect(found).toEqual([]);
});
