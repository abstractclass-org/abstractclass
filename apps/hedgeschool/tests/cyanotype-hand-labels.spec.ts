// The marks of a turn's two edits in the hand, on Cyanotype's review (its design 33): two edits of a turn can have one
// address, each in the frames right after it. The review must go on there, and each edit's label, ring and old place
// must be where its cell is in the hand shown (position.ts, turnInHands). The game is
// review/fixtures/stampduty-twin-turn.txt with its stored results, judged by turn: each of its turn 2's edits makes its
// cell blueprint 2's anchor cell. The engine is off, so nothing searches.
// Run: npx playwright test tests/cyanotype-hand-labels.spec.ts, with CYANOTYPE_BASE_URL.
import type { Page } from "@playwright/test";
import { expect, test } from "./page-log.ts";
import { noReview, pasteRecord, readStored, storeReview, testRecord } from "./cyanotype-review.ts";
import { toMove } from "./move-header.ts";

const GAME = "stampduty-twin-turn.txt", MOVES = 13;

/** The hexes that the hands' marks are on, as the notation names them, read from the page: each mark's centre from its
 *  blueprint's anchor cell (the first in reading order), whose hex is 0,0. A label is at the upper right of its cell
 *  (Hand.svelte). A label or a ring on a hex with no cell ends with "no cell". A panel's box is its group's, as in
 *  cyanotype-line-image.spec.ts (numbersIn). */
const handMarks = (page: Page) => page.evaluate(() => {
  const mid = (e: Element) => {
    const b = e.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const named = (selector: string, dx: number, dy: number, onCell: boolean) =>
    [...document.querySelectorAll("svg.hand")].flatMap(hand => [...hand.querySelectorAll(selector)].map(mark => {
      const at = mid(mark);
      for (const [n, panel] of [...hand.querySelectorAll(":scope > svg")].entries()) {
        const group = panel.querySelector<SVGGElement>(":scope > g")!;
        const unit = group.getScreenCTM()!.a, box = group.getBoundingClientRect();
        const x = at.x - dx * unit, y = at.y - dy * unit;
        if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
        const cells = [...panel.querySelectorAll("g.cell")].map(mid);
        const first = cells.reduce((a, b) =>
          (b.y < a.y - unit / 2 || (Math.abs(b.y - a.y) < unit / 2 && b.x < a.x) ? b : a));
        const r = Math.round((y - first.y) / unit / 1.5);
        const q = Math.round((x - first.x) / unit / Math.sqrt(3) - r / 2);
        const cell = cells.some(c => Math.hypot(c.x - x, c.y - y) < unit / 4);
        return `${n + 1}:${q},${r}${onCell && !cell ? " no cell" : ""}`;
      }
      return "no blueprint";
    }));
  return { labels: named(".label-badge", 0.8, -0.75, true), rings: named(".new-place", 0, 0, true),
           old: named(".old-place", 0, 0, false) };
});

test("each position of a review shows, with the marks of a turn's edits on their own cells", async ({ page }) => {
  test.setTimeout(180_000);
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setViewportSize({ width: 1376, height: 952 });
  const { analyses: results } = readStored("tests/fixtures/cyanotype-twin-turn-review.json");
  await storeReview(page, { judge: "turn" }, { results });
  await pasteRecord(page, testRecord(Infinity, GAME));
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  const shows = async (k: number) => {
    await expect(page.locator("section.side"), `the position after move ${k}`)
      .toContainText(k < MOVES ? `Move ${k + 1} of ${MOVES}` : "The record ends here");
    await expect(page.getByText("An error stopped this page.")).toHaveCount(0);
  };
  // Turn 2 is moves 2 and 3, 1:0,1>2:-1,0 and 1:-1,2>2:3,-1. The second edit puts its cell before the first one's.
  // Judged by turn, the edits have their labels once the turn is complete.
  const FIRST = { labels: [], rings: ["2:0,0"], old: ["1:0,1"] };
  const BOTH = { labels: ["2:-3,1", "2:0,0"], rings: ["2:-3,1", "2:0,0"], old: ["1:0,1", "1:-1,2"] };
  await toMove(page, 0);
  for (let k = 1; k <= MOVES; k++) {
    await page.keyboard.press("ArrowRight");
    await shows(k);
    if (k === 2) await expect.poll(() => handMarks(page), "after turn 2's first edit").toEqual(FIRST);
    if (k === 3) await expect.poll(() => handMarks(page), "after turn 2").toEqual(BOTH);
  }
  // Back through the turn
  await toMove(page, 4);
  await page.keyboard.press("ArrowLeft");
  await shows(3);
  await expect.poll(() => handMarks(page), "after turn 2, on the way back").toEqual(BOTH);
  await page.keyboard.press("ArrowLeft");
  await shows(2);
  await expect.poll(() => handMarks(page), "after turn 2's first edit, on the way back").toEqual(FIRST);
  expect(errors).toEqual([]);
});
