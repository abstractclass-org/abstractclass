// The quality labels of a turn's two edits in the hand, on Cyanotype's review (its design 33): two edits of a turn can
// have one address, each in the frames right after it, and the review must go on there (Hand.svelte, the list of the
// labels). The game is review/fixtures/stampduty-twin-turn.txt with its stored results, judged by turn: each of its
// turn 2's edits makes its cell blueprint 2's anchor cell. The engine is off, so nothing searches.
// Run: npx playwright test tests/cyanotype-hand-labels.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test } from "./page-log.ts";
import { noReview, pasteRecord, readStored, storeReview, testRecord } from "./cyanotype-review.ts";
import { toMove } from "./move-header.ts";

const GAME = "stampduty-twin-turn.txt", MOVES = 13;

test("each position of a review shows, also where a turn's two edits have one address in the hand", async ({ page }) => {
  test.setTimeout(180_000);
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.setViewportSize({ width: 1376, height: 952 });
  await storeReview(page, { judge: "turn" }, { results: readStored("tests/fixtures/cyanotype-twin-turn-review.json").analyses });
  await pasteRecord(page, testRecord(Infinity, GAME));
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  await toMove(page, 0);
  for (let k = 1; k < MOVES; k++) {
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("section.side"), `the position after move ${k}`).toContainText(`Move ${k + 1} of ${MOVES}`);
    await expect(page.getByText("An error stopped this page.")).toHaveCount(0);
    // After turn 2, both edits have their labels
    if (k === 3) await expect(page.locator("svg.hand .label-badge")).toHaveCount(2);
  }
  expect(errors).toEqual([]);
});
