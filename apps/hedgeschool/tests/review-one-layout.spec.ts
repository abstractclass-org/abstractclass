// One window size gives one layout of the review (design 06, item 5; packages/review/src/ReviewView.svelte, --strip and
// fitStrip), on each site. The height of the row above the board sets the board's size, and the board's width sets how
// many lines the row needs. So at some heights of the window both fit: two lines over a wide board, and more lines over
// a board narrower by them. A load gave the first, and a resize from a size with more lines gave the second.
import { expect, test } from "./page-log.ts";
import type { Page } from "@playwright/test";
import { STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { openReviewFile } from "./review-file.ts";
import { DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";

type Win = "bar" | "gauge";
/** Opens the site's stored review with the win chance as `win` and the engine off. Answers why it cannot, or "". */
const OPEN: Record<string, (page: Page, win: Win) => Promise<string>> = {
  "Hedge School": async (page, win) => {
    await openReviewFile(page, "tests/fixtures/hedgefund-review.json",
                         { engine: { on: false, gpu: "off" }, consent: { games: "denied" }, display: { win } });
    return "";
  },
  Cyanotype: async (page, win) => {
    const skip = await noReview(page);
    if (!skip) await reviewStoredFile(page, STORED, { win });
    return skip;
  },
  Mistak: async (page, win) => {
    if (!MISTAK) return NO_MISTAK;
    await keepBefore(page, MISTAK_DISPLAY_KEY, { win });
    await openMistakReview(page);
    return "";
  },
};

type Layout = { row: number; width: number; height: number };
/** The layout once it holds still: the height of the row's text, and the board's box, in pixels. */
const layout = (page: Page): Promise<Layout> => page.evaluate(async () => {
  const review = document.querySelector("main.review:not([aria-busy])")!;
  const read = () => {
    const row = review.querySelector('.board-col > [class*="@container/"] > *')!.getBoundingClientRect();
    const board = review.querySelector(".board-wrap")!.getBoundingClientRect();
    return { row: Math.round(row.height), width: Math.round(board.width), height: Math.round(board.height) };
  };
  await document.fonts.ready;
  for (let now = "", still = 0; still < 3;) {
    await new Promise(requestAnimationFrame);
    const next = JSON.stringify(read());
    still = next === now ? still + 1 : 0;
    now = next;
  }
  return read();
});
const layoutAt = async (page: Page, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  return layout(page);
};

const WIDTH = 1300; // three columns, where each site's board takes its size from the window's height
// The two layouts of one height lay in bands 22 pixels high, a line's height. So steps of 10 pixels meet each band.
const HEIGHTS = Array.from({ length: 41 }, (_, k) => 460 + 10 * k);
for (const [site, open] of Object.entries(OPEN)) for (const win of ["bar", "gauge"] as const)
  test(`${site}'s review has one layout at one window size, with the ${win}`, async ({ page }) => {
    const skip = await open(page, win);
    test.skip(!!skip, skip);
    const down = new Map<number, Layout>(), up = new Map<number, Layout>();
    for (const height of [...HEIGHTS].reverse()) down.set(height, await layoutAt(page, WIDTH, height));
    for (const height of HEIGHTS) up.set(height, await layoutAt(page, WIDTH, height));
    // The lowest window of each number of lines: where a board from a higher window kept its fewer lines.
    const steps = HEIGHTS.filter((height, k) => k && down.get(height)!.row < down.get(HEIGHTS[k - 1])!.row);
    for (const height of steps.length ? steps : [HEIGHTS[0]]) {
      await page.setViewportSize({ width: WIDTH, height });
      await page.reload();
      await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
      const loaded = await layout(page), at = `${WIDTH} x ${height}`;
      expect.soft(down.get(height), `${at} from a higher window, as a load`).toEqual(loaded);
      for (const [way, width] of [["narrow", 390], ["wide", 1920]] as const) {
        await layoutAt(page, width, height);
        expect.soft(await layoutAt(page, WIDTH, height), `${at} from a ${way} window, as a load`).toEqual(loaded);
      }
    }
    expect(Object.fromEntries(up), "each height from a lower window, as from a higher one").toEqual(Object.fromEntries(
      HEIGHTS.map(height => [height, down.get(height)])));
  });
