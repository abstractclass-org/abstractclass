// The lead in the shared view (packages/review/src/ReviewView.svelte) on the three sites: where the game's engine
// gives one, and where it gives none (game.ts, `noLead`). Hedge School's and Cyanotype's give a lead: the engine
// header's row ("Expected final margin … · lead …"), the candidates' Lead column and the Report's "Avg lead loss" show
// it, with the engine off and on, at first paint too. The flag is a property of the game, not of the engine's reply, so
// these places do not wait for the engine. Tak's network trains no lead (Mistak's design 34, "The lead"; the engines'
// games/tak/docs/design/12-browser-module.md): the reply's scoreLead is an output that no loss trains. Mistak shows no
// lead anywhere: the engine header's rows (the position's and the threat's) give the margin alone, the table has no
// Lead column, the Report's row is "Avg margin loss", and the move list's tooltips say "Margin:" (the review's losses
// beside the win chance are in the margin there).
//
// The states: Hedge School's review from its review file (tests/fixtures/hedgefund-review.json), then from the store
// (the page loaded again, with no file and no engine), and its Analysis board with the engine on, on the CPU, at a
// position with no stored result, so that the header shows the engine's reply. One case is not about the lead: the
// player's card on that board, with the engine off, at a score that it writes as 1. Cyanotype's review from its stored
// results with the engine off. Mistak's stored review (tests/fixtures/mistak-review.json) with the engine off, its
// threat as a review snapshot that stores it (mistak-threat.spec.ts), and its Analysis board with the stored results
// (board-stored-result.spec.ts). Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine's
// files, and Mistak's when MISTAK_BASE_URL gives its preview.
//
// Run, with BASE_URL (and CYANOTYPE_BASE_URL, MISTAK_BASE_URL):
//   npm run test:layout -- tests/lead-shown.spec.ts --project=chromium
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { boardLink as mistakBoardLink, boardOfRecord } from "../../mistak/src/lib/game/board.ts";
import { parseRecord as parseMistakRecord } from "../../mistak/src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { keepBefore } from "./keep-before.ts";
import { candidateRows, headers, toMove } from "./move-header.ts";
import { EARLIER_REVIEWED, earlierReview, openReviewFile } from "./review-file.ts";
import { FIXTURE } from "./win-review.ts";
import { LITE, noReview, reviewTestGame } from "./cyanotype-review.ts";
import {
  MISTAK, NO_MISTAK, atMistak, checkStored, engineAtReview, keepEngineAt, openMistakReview, readMistakReview,
  withStoredThreat,
} from "./mistak-review.ts";
import { putResults } from "./site-store.ts";

test.describe.configure({ timeout: 240_000 });

/** A side's number, as the page writes it: "0", or the side ahead and its number ("Blue +12", "White +1"). */
const SIDE = String.raw`(?:0|\S+ \+[\d.,]+k?)`;
/** The engine header's row of the position, with its lead, as Hedge School and Cyanotype show it. */
const WITH_LEAD = new RegExp(String.raw`^Expected final margin ${SIDE} ± \d+(?: \S+)? · lead ${SIDE}(?: \S+)?$`);
/** Mistak's rows: the margin alone, in flats, for the position and with the threat on. */
const MARGIN_ONLY = new RegExp(String.raw`^Expected final margin ${SIDE} ± \d+ flats$`);
const THREAT_MARGIN_ONLY = new RegExp(String.raw`^If (?:White|Black) skips a move: margin ${SIDE} ± \d+ flats$`);

/** The engine header's row: the paragraph of the position's values or of the threat's. */
const engineRow = (page: Page) => page.locator("p").filter({ hasText: /^\s*(Expected final margin|If \S+ \S+ a move:)/ });
/** The cells of the candidates' table's first row. */
const firstRow = (page: Page) => candidateRows(page).first().locator("td");
/** The Report's table: the one with the row Accuracy. */
const report = (page: Page) => page.locator("table").filter({ has: page.getByRole("cell", { name: "Accuracy", exact: true }) });

/** Checks that the page shows the lead: the engine header's row, the table's Lead column (its header, and a lead in
 *  the first row's cell), and the Report's "Avg lead loss" where `withReport`. */
async function showsLead(page: Page, withReport = true) {
  await expect(engineRow(page)).toHaveText(WITH_LEAD, { timeout: 120_000 });
  const heads = await headers(page), at = heads.indexOf("Lead");
  expect(heads, "the table's headers").toContain("Lead");
  await expect(firstRow(page)).toHaveCount(heads.length);
  await expect(firstRow(page).nth(at)).toHaveText(new RegExp(`^${SIDE}$`));
  if (withReport) await expect(report(page).getByRole("cell", { name: "Avg lead loss", exact: true })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
});

test("Hedge School's review shows the lead with the engine off: from its review file, then from the store", async ({ page }) => {
  await openReviewFile(page, FIXTURE, { engine: { on: false }, consent: { games: "denied" } });
  await toMove(page, 10);
  await showsLead(page);
  // The page again, with no file and no engine: the review from the store
  await page.reload();
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  await toMove(page, 10);
  await showsLead(page);
});

test("Hedge School's Analysis board shows the lead of the engine's reply, with the engine on", async ({ page, baseURL }) => {
  const lock = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
    { artifacts: { id: string; kind: string; displayName?: string }[] };
  const lite = lock.artifacts.find(a => a.kind === "model" && a.displayName === "HedgeFund 0.2 Lite")!;
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: true, network: lite.id });
  // A line of the layout game, which no store holds in this browser: the engine searches its end
  const line = parseRecord(JSON.parse(readFileSync(FIXTURE, "utf8")).record).moves.slice(0, 4);
  await page.goto(new URL(boardLink("", boardOfLine(line), line.length), baseURL).href);
  await showsLead(page, false);
});

test("Hedge School's player card names its two numbers before them, with no unit: \"Score 1 · Area 1\"", async ({ page, baseURL }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false });
  const line = ["D10-E11", "Q10-Q11", "Q11-Q12", "E11-D11", "D11-D10"]; // Blue encloses a triangle: a score of 0.5, written as 1
  await page.goto(new URL(boardLink("", boardOfLine(line), line.length), baseURL).href);
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards.first()).toHaveText(/^\s*Blue\s*Score 1\s*·\s*Area 1\s*$/, { timeout: 120_000 });
  await expect(cards.last()).toHaveText(/^\s*Red\s*Score 0\s*·\s*Area 0\s*$/);
});

test("Cyanotype's review shows the lead with the engine off: the header, the Lead column and the Report", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await reviewTestGame(page);
  await toMove(page, 6);
  await showsLead(page);
});

test.describe("Mistak", () => {
  test.beforeEach(() => test.skip(!MISTAK, NO_MISTAK));

  test("its review shows no lead: the engine header, the candidates' table, the Report and the move list", async ({ page }) => {
    await openMistakReview(page);
    await toMove(page, 6);
    // Each check is soft: each one reports a lead that comes back
    await expect.soft(engineRow(page)).toHaveText(MARGIN_ONLY);
    const heads = await headers(page);
    expect.soft(heads.filter(h => /lead/i.test(h)), "the table's headers with a lead").toEqual([]);
    expect.soft(heads, "the table's headers").toContain("Visits");
    await expect.soft(firstRow(page)).toHaveCount(heads.length);
    await expect.soft(report(page).getByRole("cell", { name: "Avg margin loss", exact: true })).toBeVisible();
    await expect.soft(report(page)).not.toContainText(/lead/i);
    const tips = await page.locator("button[data-path]").evaluateAll(buttons => buttons.map(b => b.getAttribute("title") ?? ""));
    expect.soft(tips.filter(t => /\bLead\b/i.test(t)), "the move list's tooltips with a lead").toEqual([]);
    expect.soft(tips.some(t => /(^| · )Margin: /.test(t)), "a tooltip with the margin").toBe(true);
  });

  test("its threat's row shows no lead", async ({ page }) => {
    await openMistakReview(page, earlierReview(await withStoredThreat(4)));
    await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible();
    await toMove(page, 4);
    await page.locator("body").press("x");
    await expect(engineRow(page)).toHaveText(THREAT_MARGIN_ONLY, { timeout: 60_000 });
  });

  test("its Analysis board shows no lead, from the stored results", async ({ page }) => {
    await checkStored(page);
    const stored = readMistakReview(), game = parseMistakRecord(stored.record);
    await keepEngineAt(page, engineAtReview(false));
    await page.goto(atMistak("/about"));
    await putResults(page, stored.analyses);
    await page.goto(atMistak(mistakBoardLink("", boardOfRecord(game), game.moves.length)));
    await expect(engineRow(page)).toHaveText(MARGIN_ONLY, { timeout: 120_000 });
    expect(await headers(page), "the table's headers").not.toContain("Lead");
  });
});
