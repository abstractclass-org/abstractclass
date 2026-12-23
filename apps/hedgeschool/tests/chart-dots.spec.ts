// The labels' dots on the charts where they overlap (design 06, item 3): the worse label's dot is on top, on the
// Advantage chart and the Difficulty chart, and the pointer's own dot is over them all. By edge, at a window of 360
// pixels, the labelled edges next to each other are 2.6 pixels apart, less than a dot's 7. The charts are one part that
// the sites share, so the cases run on Hedge School and on Cyanotype (CYANOTYPE_BASE_URL, which skips with a message
// when its preview has none of the engine's files). The engine is off. The order of every label, and the dots' order in
// the page, are chartDots.test.ts's (packages/review).
// Run: npx playwright test tests/chart-dots.spec.ts, with BASE_URL and CYANOTYPE_BASE_URL.
import { LABELS, type Label } from "../../../packages/analysis/src/labels.ts";
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { WHOLE_STORED, noReview, readStored, reviewTestGame } from "./cyanotype-review.ts";
import { openReviewFile } from "./review-file.ts";

const HEDGE_SCHOOL = {
  name: "Hedge School",
  skipped: async (_: Page) => "",
  open: (page: Page) => openReviewFile(page, "tests/fixtures/hedgefund-review.json",
    { engine: { on: false }, display: { judge: "edge" }, consent: { games: "denied" } }),
};
const CYANOTYPE = {
  name: "Cyanotype",
  skipped: noReview,
  async open(page: Page) {
    await declineGames(page.context());
    // The whole game: its first turns alone, the tests' usual review, have no two dots of different labels that overlap.
    await reviewTestGame(page, { judge: "edge" },
                         { on: false, turns: Infinity, results: readStored(WHOLE_STORED).analyses });
  },
};

/** The pairs of dots of different labels that overlap on a chart, each with the label that the browser paints on top
 *  at the middle between the two. The dots take no pointer, so a style gives them one for the look (elementsFromPoint
 *  lists the elements from the top down). A third dot over that place does not count: only the pair's order does. */
const pairs = (page: Page, chart: string) => page.getByRole("figure", { name: `${chart} chart` }).evaluate(figure => {
  const style = document.head.appendChild(document.createElement("style"));
  style.textContent = '[role="figure"] span[style*="var(--"] { pointer-events: auto !important }';
  const dots = [...figure.querySelectorAll<HTMLElement>('span[style*="var(--"]')].map(el => {
    const r = el.getBoundingClientRect();
    return { el, x: r.x + r.width / 2, y: r.y + r.height / 2, size: r.width, label: /var\(--(\w+)\)/.exec(el.style.background)![1] };
  });
  const found = dots.flatMap((a, i) => dots.slice(i + 1).flatMap(b => {
    // Well inside both circles, so that the hit is not at an edge.
    if (a.label === b.label || Math.hypot(a.x - b.x, a.y - b.y) > 0.8 * a.size) return [];
    const top = document.elementsFromPoint((a.x + b.x) / 2, (a.y + b.y) / 2).find(el => el === a.el || el === b.el);
    return [{ labels: [a.label, b.label], top: top === a.el ? a.label : top === b.el ? b.label : "none" }];
  }));
  style.remove();
  return found;
});

/** Whether the Advantage chart's own dot at the pointer is over the dot of the worst label there, with the mouse at that
 *  label's position: the two have the same centre. */
async function pointerDotOnTop(page: Page): Promise<boolean> {
  const figure = page.getByRole("figure", { name: "Advantage chart" });
  const box = (await figure.boundingBox())!;
  const left = await figure.evaluate((el, labels) => {
    const dots = [...el.querySelectorAll<HTMLElement>('span[style*="var(--"]')];
    const rank = (dot: HTMLElement) => labels.indexOf(/var\(--(\w+)\)/.exec(dot.style.background)![1]);
    return parseFloat(dots.reduce((a, b) => (rank(b) > rank(a) ? b : a)).style.left);
  }, LABELS as string[]);
  await page.mouse.move(box.x + (box.width * left) / 100, box.y + box.height / 2);
  const dot = figure.locator("span.bg-ink");
  await expect(dot).toBeVisible();
  return dot.evaluate(el => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = '[role="figure"] span { pointer-events: auto !important }';
    const r = el.getBoundingClientRect();
    const spans = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).filter(e => e.tagName === "SPAN");
    style.remove();
    return spans.length > 1 && spans[0] === el;
  });
}

for (const site of [HEDGE_SCHOOL, CYANOTYPE]) {
  test(`${site.name}: where dots overlap on a chart, the worse label's is on top`, async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const why = await site.skipped(page);
    test.skip(!!why, why);
    await page.setViewportSize({ width: 360, height: 800 });
    await site.open(page);
    for (const name of ["Advantage", "Difficulty"]) {
      await page.getByRole("group", { name: "Chart" }).getByRole("button", { name }).click();
      await page.getByRole("figure", { name: `${name} chart` }).scrollIntoViewIfNeeded();
      const found = await pairs(page, name);
      expect(found.length, `the ${name} chart's overlapping pairs`).toBeGreaterThan(0);
      const rank = (label: string) => LABELS.indexOf(label as Label);
      expect(found.filter(({ labels, top }) => rank(top) !== Math.max(...labels.map(rank))),
             `the ${name} chart's pairs with the better label on top`).toEqual([]);
      if (name === "Advantage") expect(await pointerDotOnTop(page), "the pointer's dot over the label's").toBe(true);
    }
  });
}
