// Cyanotype's Analysis board when its engine fails in the check of a set-up start, as Hedge School's does
// (analysis-unreached.spec.ts, its last two cases): a failure is no answer about the start. The board kept here opens,
// as before the check, with no notice, and the failure goes in one error report. A link or an analysis file does not
// open: the notice gives the failure, and load_failed counts it as `engine`, not as the rules' refusal (`rejected`, the
// control: a start that the rules refuse).
// The failure is the engine module's "error" reply to the start's describe, as a trap of the module gives it
// (keep-board.ts, failFirstDescribe).
// The board's engine is off. The start is StampDuty's own (the lab's games, apps/cyanotype/src/lib/board/fixtures.json),
// and its move one of the engine's legal moves there. The cases run on check:all's build of Cyanotype, which has a
// made-up PostHog key (cyanotype-events.spec.ts). They skip, with a message, when the preview has no engine files. Run:
// npx playwright test tests/cyanotype-start-failure.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { boardLink } from "../../cyanotype/src/lib/game/board.ts";
import { enginePosition, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { CYANOTYPE, LITE, noReview } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, failFirstDescribe, keepBoard, loadAnalysisFile, trapped } from "./keep-board.ts";
import { answerPostHog, expectOneBoardReport, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent }
  from "./posthog.ts";

const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; moves: string[]; position: SitePosition; legal: string[] }[];
const middle = fixtures.find(f => f.name === "A middle game")!;
/** A set-up start that a game reaches, and a legal move from it. */
const MIDDLE = writePosition(middle.position), MOVE = middle.legal[0];
/** MIDDLE with a Red cell beside Blue's cell on -1,-2, which is not a wall: a placement would have captured one of the
 *  two, so no game reaches it (cyanotype-practice.spec.ts finds the same position). */
const UNREACHED = writePosition({ ...middle.position, cells: { ...middle.position.cells, "0,-2": [1, "plain"] } });
/** A board of one move from MIDDLE. */
const BOARD = { version: 2 as const, main: [MOVE], nodes: [[MOVE, -1]] as [string, number][], start: MIDDLE };
const HERE = "Your own analysis is here instead.";
/** The page's title: each case runs on Cyanotype's own preview. */
const TITLE = "Analysis board · Cyanotype";

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false }); // the board's engine off
  await failFirstDescribe(page, enginePosition(MIDDLE));
});

/** The parameters of each load_failed that the pages of the tab sent so far. */
const loadFailed = async (page: Page) => named(await withBeacons(page, sent), "load_failed");

test("an engine that fails in the kept board's check says nothing of its start: the kept board opens, with one report",
     async ({ page }) => {
  // Before, the failure read as the engine's answer: a new board opened, and replaced the kept one at its first change
  await keepBoard(page, BOARD, CYANOTYPE);
  await page.goto(new URL("/analysis", CYANOTYPE).href);
  await expect(page).toHaveTitle(TITLE);
  await expect(boardMoves(page)).toHaveCount(1, { timeout: 120_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expectOneBoardReport(page, sent);
});

test("an engine that fails in a link's check: the link does not open, and its notice has the site's line", async ({ page }) => {
  await page.goto(boardLink(CYANOTYPE!, BOARD, 1));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this link: StampDuty has an error. Open the link again. ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  // Counted as the engine's failure, not as a link that does not read or that the rules refuse
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_share_link", load_failure: "engine" }]);
});

test("an engine that fails in an analysis file's check: the file does not open, and its notice has the site's line", async ({ page }) => {
  await page.goto(new URL("/analysis", CYANOTYPE).href);
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 });
  await loadAnalysisFile(page, BOARD, "cyanotype-analysis");
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot load this file: StampDuty has an error. Load the page again. ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_file", load_failure: "engine" }]);
});

test("a link whose start the rules refuse still counts as rejected", async ({ page }) => {
  await page.goto(boardLink(CYANOTYPE!, { ...BOARD, start: UNREACHED }, 1));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toContainText("no game can reach its start", { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  await expect.poll(() => loadFailed(page), { timeout: 30_000 })
    .toEqual([{ load_source: "analysis_share_link", load_failure: "rejected" }]);
});
