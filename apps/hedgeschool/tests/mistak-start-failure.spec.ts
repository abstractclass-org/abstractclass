// Mistak's Analysis board when its engine fails in the check of a set-up start, as Hedge School's does
// (analysis-unreached.spec.ts, its last two cases): a failure is no answer about the start. The board kept here opens,
// as before the check, with no notice, and the failure goes in one error report. A link or an analysis file does not
// open: the notice gives the failure, and load_failed counts it as `engine`, not as the rules' refusal (`rejected`, the
// control: a start that the rules refuse).
// The failure is the engine module's "error" reply to the start's describe, as a trap of the module gives it
// (keep-board.ts, failFirstDescribe).
// The board's engine is off. The cases run on check:all's build of Mistak, which has a made-up PostHog key
// (cyanotype-events.spec.ts). They skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-start-failure.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { boardLink } from "../../mistak/src/lib/game/board.ts";
import { MISTAK, NO_MISTAK, atMistak, keepEngineOff } from "./mistak-review.ts";
import { boardMoves, failFirstDescribe, keepBoard, loadAnalysisFile, trapped } from "./keep-board.ts";
import { answerPostHog, expectOneBoardReport, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent }
  from "./posthog.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

/** A set-up start that a game reaches, on 6x6: each player's flat from the opening, White to move at move 2. */
const REACHED_6 = "x6/x6/x6/x6/x6/2,1,x4 1 2";
/** A set-up start that no game reaches: Black has no piece (mistak-editor.spec.ts). */
const UNREACHED = "x5/x5/x5/x5/1,1,x3 1 2";
/** A board of one move from REACHED_6. */
const BOARD = { version: 2 as const, main: ["c3"], nodes: [["c3", -1]] as [string, number][], start: REACHED_6 };
const HERE = "Your own analysis is here instead.";
/** The page's title: each case runs on Mistak's own preview. */
const TITLE = "Analysis board · Mistak";

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepEngineOff(page);
  await failFirstDescribe(page, REACHED_6);
});

/** The parameters of each load_failed that the pages of the tab sent so far. */
const loadFailed = async (page: Page) => named(await withBeacons(page, sent), "load_failed");

test("an engine that fails in the kept board's check says nothing of its start: the kept board opens, with one report",
     async ({ page }) => {
  // Before, the failure read as the engine's answer: a new board opened, and replaced the kept one at its first change
  await keepBoard(page, BOARD, MISTAK);
  await page.goto(atMistak("/analysis"));
  await expect(page).toHaveTitle(TITLE);
  await expect(boardMoves(page)).toHaveCount(1, { timeout: 120_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expectOneBoardReport(page, sent);
});

test("an engine that fails in a link's check: the link does not open, and its notice has the site's line", async ({ page }) => {
  await page.goto(boardLink(MISTAK!, BOARD, 1));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this link: Takumi has an error. Open the link again. ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  // Counted as the engine's failure, not as a link that does not read or that the rules refuse
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_share_link", load_failure: "engine" }]);
});

test("an engine that fails in an analysis file's check: the file does not open, and its notice has the site's line", async ({ page }) => {
  await page.goto(atMistak("/analysis"));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 });
  await loadAnalysisFile(page, BOARD, "mistak-analysis");
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this file: Takumi has an error. Load the page again. ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_file", load_failure: "engine" }]);
});

test("a link whose start the rules refuse still counts as rejected", async ({ page }) => {
  await page.goto(boardLink(MISTAK!, { ...BOARD, start: UNREACHED }, 1));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toContainText("no game can reach its start", { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_share_link", load_failure: "rejected" }]);
});
