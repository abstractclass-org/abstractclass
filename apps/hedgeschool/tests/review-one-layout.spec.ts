// One window size gives one layout of the review (design 06, item 5; packages/review/src/ReviewView.svelte, --strip and
// fitStrip), on each site. The board's width sets how many lines the row above it needs. If the row's height sets the
// board's size in turn, two layouts fit at some heights of the window: two lines over a wide board, and more lines over
// a board narrower by them. A load then gives the first, and a resize from a size with more lines gives the second.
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

type Layout = { row: number; spare: number; width: number; height: number };
/** The layout once it holds still, in pixels: the height of the row's text, the room over it that the page keeps and the
 *  row does not use, and the board's box. */
const layout = (page: Page): Promise<Layout> => page.evaluate(async () => {
  const review = document.querySelector("main.review:not([aria-busy])")!;
  const read = () => {
    const strip = review.querySelector('.board-col > [class*="@container/"]')!, row = strip.firstElementChild!.getBoundingClientRect();
    const board = review.querySelector(".board-wrap")!.getBoundingClientRect();
    return { row: Math.round(row.height), spare: Math.round(parseFloat(getComputedStyle(strip).maxHeight) - row.height),
             width: Math.round(board.width), height: Math.round(board.height) };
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
// Two layouts fit at one height in a band 22 pixels high, a line's height. So steps of 10 pixels meet each band.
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
    expect(up, "each height from a lower window, as from a higher one").toEqual(down);
    // The page does not take back room that its styles give and the row does not use: the styles (--strip) must have the
    // cards' own lines (PlayerCard.svelte).
    expect(Math.max(...[...down.values()].map(l => l.spare)), "the room that the row does not use").toBeLessThanOrEqual(1);
  });

// The row is fitted again when its text can break at other places, not at each result (fitStrip). A search's results
// change the row's digits up to 10 times a second, and a fit computes the styles of the whole review. A text that takes
// one more line is fitted before the page's observers run: a new size of the board in an observer's call is an error on
// the page ("ResizeObserver loop completed with undelivered notifications").
test("the review's row is fitted again for a text of another shape, and not for other digits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await OPEN["Hedge School"](page, "bar");
  await layout(page);
  const seen = await page.evaluate(async () => {
    const review = document.querySelector<HTMLElement>("main.review")!, row = review.querySelector('[class*="@container/"] > *')!;
    const score = row.querySelector("[data-player-card] strong")!, digits = score.firstChild as Text, own = digits.data;
    const errors: string[] = [];
    let writes = 0; // of the review's style, where the fit gives the row its room
    const failed = (e: ErrorEvent) => errors.push(e.message);
    addEventListener("error", failed);
    const styles = new MutationObserver(all => { writes += all.length; });
    styles.observe(review, { attributes: true, attributeFilter: ["style"] });
    const frames = async () => { for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame); };
    /** The row's height and the style's writes since the last call. */
    const now = async () => {
      await frames();
      const seen = { height: row.getBoundingClientRect().height, writes };
      writes = 0;
      return seen;
    };
    const before = await now(), line = document.createElement("span");
    line.style.display = "block";
    line.textContent = "1";
    score.parentElement!.append(line);
    const longer = await now();
    for (let k = 0; k < 5; k++) { digits.data = own.replace(/\d/g, String(k)); await frames(); }
    const results = await now();
    digits.data = own;
    line.remove();
    const after = await now();
    removeEventListener("error", failed);
    styles.disconnect();
    return { before, longer, results, after, errors };
  });
  expect(seen.longer.height, "the row with one more line").toBeGreaterThan(seen.before.height + 10);
  expect(seen.longer.writes, "writes of the room for one more line").toBeGreaterThan(0);
  expect.soft(seen.results, "with other digits").toEqual({ height: seen.longer.height, writes: 0 });
  expect(seen.after.height, "without the line again").toBe(seen.before.height);
  expect.soft(seen.errors, "the page's errors").toEqual([]);
});
