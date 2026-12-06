// Mistak's threat (its design 34, "The threat"; Hedge School's design 31), on its preview (MISTAK_BASE_URL): the
// switch in the engine header and the key x, the other player's best line in warning triangles on Tak's board, and the
// threat's size in win chance alone. The Analysis board searches a position made by hand, where White's road is one move
// away, with the engine on the CPU. In the first two plies and at the end of a game the engine refuses the position
// after a skipped move: the switch and the note say why, and no search runs. A review snapshot shows the threat that
// its file stores, with no search. Run: npx playwright test tests/mistak-threat.spec.ts --project=chromium, with
// MISTAK_BASE_URL.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENGINE_KEY } from "../../mistak/src/lib/site.ts";
import { keepBefore } from "./keep-before.ts";
import { expect, test, type Page } from "./page-log.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, expectNoSearch, keepEngineOff, openMistakReview,
         withStoredThreat } from "./mistak-review.ts";
import { EARLIER_REVIEWED, earlierReview } from "./review-file.ts";

// Black to move at ply 7, on 5x5: White's flats a2 to d2 are one move from a road at e2 (the engine's test,
// apps/mistak/src/lib/review/threat.engine.test.ts, checks this position in Node). The test network's policy is near
// flat, so the search finds the road at 2048 visits, not at 256. The Analysis board opens a record with moves only: the
// record starts at ply 6, and White's d2 gives the position.
const ROAD_NEXT = '[Size "5"]\n[TPS "x4,2/2,x,2,x2/x5/1,1,1,x2/x5 1 4"]\n\n4. d2 *\n';
// White's road: the record of ROAD_NEXT with Black's move, then White's e2, which ends the game
const ROAD_MADE = '[Size "5"]\n[TPS "x4,2/2,x,2,x2/x5/1,1,1,x2/x5 1 4"]\n\n4. d2 a3\n5. e2 *\n';
const REFUSED_OPENING = "No threat: each of the first two plies places the opponent's flat";

const threatSwitch = (page: Page) => page.getByRole("button", { name: "Show threat", exact: true });
const threatNote = (page: Page) => page.locator('p[role="status"]').filter({ hasText: /threat/i });
const triangles = (page: Page) => page.locator("svg polygon.triangle");

/** Opens the Analysis board with `record`, after `at` moves (its default: past the end, which opens the record's end).
 *  A blank page comes first: a change of the address's hash alone does not load the page again. `replace`: the browser
 *  keeps an analysis already, and the page asks whether the record replaces it. */
async function openAnalysis(page: Page, record: string, at = "999", replace = false) {
  await page.goto("about:blank");
  await page.goto(atMistak(`/analysis#${new URLSearchParams({ record, at })}`));
  if (replace) await page.getByRole("dialog", { name: "Replace your analysis?" }).getByRole("button", { name: "Replace it" })
    .click({ timeout: 120_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
}

test.beforeEach(async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await page.setViewportSize({ width: 1400, height: 900 });
});

test("a road one move away: the threat shows White's road in warning triangles, and its size in win chance alone", async ({ page }) => {
  test.setTimeout(240_000);
  await keepBefore(page, ENGINE_KEY, { on: true, visits: 2048, seconds: 120, gpu: "off", workers: 1 });
  await openAnalysis(page, ROAD_NEXT);
  await expect(threatSwitch(page)).toHaveAttribute("title", "Show threat: the other player's best move if you skip your move");
  await page.locator("body").press("x");
  await expect(threatSwitch(page)).toHaveAttribute("aria-pressed", "true");
  // The size: Black's win chance now less after the skipped move, in win chance alone (no "·" and no points)
  await expect(threatNote(page)).toHaveText(/^Threat to Black: −\d+\.\d%$/, { timeout: 180_000 });
  // The size shows as its two searches come in slices: Black loses much once they have searched deep enough
  await expect.poll(async () => Number((await threatNote(page).textContent())?.match(/(\d+\.\d)%/)?.[1] ?? 0),
                    { message: "Black loses much with a skipped move", timeout: 180_000 }).toBeGreaterThan(20);
  await expect(threatNote(page)).toHaveAttribute("title",
    /^What Black loses with a skipped move: the value now less the value after the skipped move\. White then plays C?e2\b/);
  await expect(page.getByText(/^If Black skips a move:/)).toBeVisible();
  // The line: its numbers in triangles, the first White's, and no disc
  await expect(triangles(page).first()).toBeVisible();
  await expect(page.locator("svg g.number").first()).toHaveClass(/\bby-white\b/);
  await expect(page.locator("svg g.number circle")).toHaveCount(0);
  // The key x again hides the threat: the line's numbers are discs again, or none
  await page.locator("body").press("x");
  await expect(threatSwitch(page)).toHaveAttribute("aria-pressed", "false");
  await expect(triangles(page)).toHaveCount(0);
});

test("the first two plies and the end of a game have no threat: the switch and the note say why, and no search runs", async ({ page }) => {
  test.setTimeout(240_000);
  await keepEngineOff(page);
  await openAnalysis(page, THREE_MOVES, "0");
  const opening = "Show threat: none here. Each of the first two plies places the opponent's flat.";
  for (const at of ["Home", "ArrowRight"]) {
    await page.locator("body").press(at);
    await expect(threatSwitch(page)).toHaveAttribute("title", opening);
  }
  await page.locator("body").press("x");
  await expect(threatNote(page)).toHaveText(REFUSED_OPENING);
  await page.locator("body").press("Home");
  await expect(threatNote(page)).toHaveText(REFUSED_OPENING);
  // After the two plies the threat is there to search (the engine is off here)
  await page.locator("body").press("ArrowRight");
  await page.locator("body").press("ArrowRight");
  await expect(threatSwitch(page)).toHaveAttribute("title", "Show threat: the other player's best move if you skip your move");
  await expect(threatNote(page)).not.toHaveText(/^No threat/);
  // The end of a game: White's road
  await openAnalysis(page, ROAD_MADE, undefined, true);
  await expect(threatSwitch(page)).toHaveAttribute("title", "Show threat: none here. The game is over.");
  await page.locator("body").press("x"); // the page's load turned the threat off
  await expect(threatNote(page)).toHaveText("No threat: the game is over");
  await expect(triangles(page)).toHaveCount(0);
  await expectNoSearch(page);
});

test("a review snapshot shows the threat that its file stores, in triangles, with no search", async ({ page }) => {
  test.setTimeout(240_000);
  // The stored review with a threat after the game's first 4 plies, as a review by an earlier engine
  const file = await withStoredThreat(4, join(tmpdir(), `mistak-threat-${test.info().workerIndex}.json`));
  await openMistakReview(page, earlierReview(file));
  await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible();
  await page.locator("body").press("Home");
  for (let n = 0; n < 4; n++) await page.locator("body").press("ArrowRight");
  await page.locator("body").press("x");
  await expect(threatNote(page)).toHaveText(/^Threat to White: [−+]?\d+\.\d%$/, { timeout: 60_000 });
  await expect(triangles(page).first()).toBeVisible();
  // The next position stores no threat: the snapshot says so, and searches nothing
  await page.locator("body").press("ArrowRight");
  await expect(threatNote(page)).toHaveText("No threat saved: review snapshots do no searches");
  await expect(triangles(page)).toHaveCount(0);
  await expectNoSearch(page);
});
