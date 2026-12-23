// Cyanotype when its engine fails in the check of a record or a position alone, as Hedge School does
// (check-failure.spec.ts, abscls-75zv4): a failure refuses nothing. The page gives StampDuty's line for it
// (@abstractclass/site's engineLines.ts), and import_failed counts it as `engine`, not as the rules' refusal
// (`rejected`). On the Analysis board the board kept here opens in its place. The failure is the engine module's
// "error" reply, as a trap of the module gives it (keep-board.ts): to the position's describe, or to the record's
// describe_game. The board's engine is off. The start is StampDuty's own (the lab's games,
// apps/cyanotype/src/lib/board/fixtures.json). The Import's dialog counts no import_failed, for a refusal as for a
// failure. Each of these ways in, the dialog too, sends the engine's error as a `load` report (abscls-6w2qz).
// Practice checks a record brought on its own rules worker: a failure there stops the page with the line for an engine
// that did not start, as any failure of the page's engine does (@abstractclass/practice's PracticePage.mount). The
// cases run on check:all's build of Cyanotype, which has a made-up PostHog key (cyanotype-events.spec.ts). They skip,
// with a message, when the preview has no engine files. Run:
// npx playwright test tests/cyanotype-check-failure.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { enginePosition, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { CYANOTYPE, LITE, noReview, pasteRecord, testRecord } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, failFirstDescribe, failFirstGame, failNextGame, trapped } from "./keep-board.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";

const fixtures = JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: SitePosition }[];
/** A set-up start that a game reaches. */
const MIDDLE = writePosition(fixtures.find(f => f.name === "A middle game")!.position);
/** A record of two turns from the usual start. */
const RECORD = testRecord(2);
/** StampDuty's line for an engine that fails in a check. */
const FAILED = "StampDuty has an error. Load the page again.";
/** The same line for a game or a start that a link brought and that has left the address: the import page
 *  (abscls-r4d11), and the Analysis board (abscls-utjmu). */
const FAILED_LINK = "StampDuty has an error. Open the link again.";
const HERE = "Your own analysis is here instead.";
const TITLE = "Analysis board · Cyanotype";
const at = (path: string) => new URL(path, CYANOTYPE).href;
const address = (parts: Record<string, string>) => at(`/analysis#${new URLSearchParams(parts)}`);

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false }); // the board's engine off
});

/** The parameters of each import_failed that the pages of the tab sent so far. */
const importFailed = async (page: Page) => named(await withBeacons(page, sent), "import_failed");
/** The kind of each error report that the pages of the tab sent so far (@abstractclass/site's checkReport.ts). */
const reports = async (page: Page) => named(await withBeacons(page, sent), "engine_error").map(e => e.error_kind);

test("a link's position that the engine fails to check: StampDuty's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "cannot open this position: RuntimeError: unreachable", counted as rejected
  await failFirstDescribe(page, enginePosition(MIDDLE));
  await page.goto(address({ position: MIDDLE }));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot open this position: ${FAILED_LINK} ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("a link's record that the engine fails to check: StampDuty's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await page.goto(address({ record: RECORD }));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot open this record: ${FAILED_LINK} ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("the Import of a position and of moves that the engine fails to check: StampDuty's line in the Import's frame", async ({ page }) => {
  await failFirstDescribe(page, enginePosition(MIDDLE));
  await page.goto(at("/analysis"));
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  await page.getByRole("menuitem", { name: /Import a position or moves/ }).click();
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" }), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(MIDDLE);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`Cyanotype cannot open this position: ${FAILED}`, { timeout: 120_000 });
  await dialog.getByLabel("Position").fill("");
  await failNextGame(page); // the board has described its own game: the next description is the check's
  await dialog.getByLabel("Moves").fill(RECORD);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`Cyanotype cannot open these moves: ${FAILED}`, { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load", "load"]); // one for each check
  expect(await importFailed(page)).toEqual([]);
});

test("the import page's record that the engine fails to check: StampDuty's line, and import_failed counts engine", async ({ page }) => {
  // Before, the page read "Cyanotype cannot open this game: RuntimeError: unreachable.", counted as rejected
  await failFirstGame(page);
  await page.goto(at(`/import#${new URLSearchParams({ record: RECORD })}`));
  await expect(page.getByRole("alert")).toHaveText(`Cyanotype cannot open this game: ${FAILED_LINK}`,
    { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("the Review tab's paste that the engine fails to check: StampDuty's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await pasteRecord(page, RECORD);
  await expect(page.getByRole("alert")).toHaveText(FAILED, { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("Practice's record brought that the engine fails to check: the page stops as for any failure of its engine", async ({ page }) => {
  // Before, the page took the failure as its refusal: "Practice cannot start from this record: RuntimeError: unreachable."
  await failFirstGame(page);
  await page.goto(at(`/practice#${new URLSearchParams({ record: RECORD })}`));
  await expect(page.getByRole("alert")).toHaveText("StampDuty did not start. Open the link again.", { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["practice"]);
  expect(await importFailed(page)).toEqual([]);
});
