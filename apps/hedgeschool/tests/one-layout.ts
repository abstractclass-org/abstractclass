// One window size gives one layout (packages/review/src/fitStrip.ts), for the review and for Practice:
// review-one-layout.spec.ts and practice-one-layout.spec.ts. The board's width sets how many lines the row above it
// needs. If the row's height sets the board's size in turn, two layouts fit at some heights of the window: two lines over
// a wide board, and more lines over a board narrower by them. A load then gives the first, and a resize from a size with
// more lines gives the second.
import { expect, type Page } from "./page-log.ts";

/** A page with the row above its board: selectors of its <main> once it is ready, and of the board's box in it. */
export interface RowPage { main: string; board: string }
/** The row's box in the page's <main>, whose first element is the row (fitStrip's strip). */
const STRIP = '[class*="@container/"]';

type Layout = { row: number; spare: number; width: number; height: number };
/** The layout once it holds still, in pixels: the height of the row's text, the room over it that the page keeps and the
 *  row does not use, and the board's box. */
export const layout = (page: Page, of: RowPage): Promise<Layout> => page.evaluate(async ({ main, board, strip }) => {
  const root = document.querySelector(main)!;
  const read = () => {
    const box = root.querySelector(strip)!, row = box.firstElementChild!.getBoundingClientRect();
    const place = root.querySelector(board)!.getBoundingClientRect();
    return { row: Math.round(row.height), spare: Math.round(parseFloat(getComputedStyle(box).maxHeight) - row.height),
             width: Math.round(place.width), height: Math.round(place.height) };
  };
  await document.fonts.ready;
  for (let now = "", still = 0; still < 3;) {
    await new Promise(requestAnimationFrame);
    const next = JSON.stringify(read());
    still = next === now ? still + 1 : 0;
    now = next;
  }
  return read();
}, { ...of, strip: STRIP });
export const layoutAt = async (page: Page, of: RowPage, width: number, height: number) => {
  await page.setViewportSize({ width, height });
  return layout(page, of);
};

/** Checks that each of the `heights` of a window `width` pixels wide has one layout: from a higher window, from a lower
 *  one, and after a load and from a narrow and a wide window at the heights where the row's lines change. Two layouts
 *  fit at one height in a band 22 pixels high, a line's height, so steps of 10 pixels meet each band. `ready` waits for
 *  the page after a load. */
export async function expectOneLayout(page: Page, of: RowPage, width: number, heights: number[], ready: () => Promise<void>) {
  const down = new Map<number, Layout>(), up = new Map<number, Layout>();
  for (const height of [...heights].reverse()) down.set(height, await layoutAt(page, of, width, height));
  for (const height of heights) up.set(height, await layoutAt(page, of, width, height));
  // The lowest window of each number of lines: where a board from a higher window kept its fewer lines.
  const steps = heights.filter((height, k) => k && down.get(height)!.row < down.get(heights[k - 1])!.row);
  for (const height of steps.length ? steps : [heights[0]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await ready();
    const loaded = await layout(page, of), at = `${width} x ${height}`;
    expect.soft(down.get(height), `${at} from a higher window, as a load`).toEqual(loaded);
    for (const [way, from] of [["narrow", 390], ["wide", 1920]] as const) {
      await layoutAt(page, of, from, height);
      expect.soft(await layoutAt(page, of, width, height), `${at} from a ${way} window, as a load`).toEqual(loaded);
    }
  }
  expect(up, "each height from a lower window, as from a higher one").toEqual(down);
  // The page does not take back room that its styles give and the row does not use: the styles (--strip) must have the
  // cards' own lines (PlayerCard.svelte).
  expect(Math.max(...[...down.values()].map(l => l.spare)), "the room that the row does not use").toBeLessThanOrEqual(1);
  return steps;
}

/** Checks that the row is fitted again when its text can break at other places, and not for other digits (fitStrip): a
 *  fit computes the styles of the whole page. A text that takes one more line is fitted before the page's observers run:
 *  a new size of the board in an observer's call is an error on the page ("ResizeObserver loop completed with
 *  undelivered notifications"). In one column a row that fills its room is not measured again whatever its text, so the
 *  digits need the wide window too. */
export async function expectFitForShape(page: Page, of: RowPage) {
  for (const [width, height] of [[390, 760], [1300, 760]] as const) {
    await layoutAt(page, of, width, height);
    await fitForShape(page, of, `${width} x ${height}`);
  }
}
async function fitForShape(page: Page, of: RowPage, at: string) {
  const seen = await page.evaluate(async ({ main, strip }) => {
    const root = document.querySelector<HTMLElement>(main)!, row = root.querySelector(strip)!.firstElementChild!;
    const score = row.querySelector("[data-player-card] strong")!, digits = score.firstChild as Text, own = digits.data;
    const errors: string[] = [];
    let writes = 0; // of the <main>'s style, where the fit gives the row its room
    const failed = (e: ErrorEvent) => errors.push(e.message);
    addEventListener("error", failed);
    const styles = new MutationObserver(all => { writes += all.length; });
    styles.observe(root, { attributes: true, attributeFilter: ["style"] });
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
  }, { main: of.main, strip: STRIP });
  expect(seen.longer.height, `${at}: the row with one more line`).toBeGreaterThan(seen.before.height + 10);
  expect(seen.longer.writes, `${at}: writes of the room for one more line`).toBeGreaterThan(0);
  expect.soft(seen.results, `${at}: with other digits`).toEqual({ height: seen.longer.height, writes: 0 });
  expect(seen.after.height, `${at}: without the line again`).toBe(seen.before.height);
  expect.soft(seen.errors, `${at}: the page's errors`).toEqual([]);
}
