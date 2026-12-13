// Hedge School when its engine fails in the check of a record or a position alone (abscls-75zv4): only the engine's
// answer refuses (@abstractclass/engine's startCheck.ts, answered). A failure refuses nothing: the page gives the
// site's line for it ("The engine has an error. Load the page again.", @abstractclass/site's engineLines.ts), and
// import_failed counts it as `engine`, not as the rules' refusal (`rejected`). On the Analysis board the board kept
// here opens in its place. The failure is the engine module's "error" reply, as a trap of the module gives it
// (keep-board.ts): to the position's describe, or to the record's describe_game. The board's engine is off: the check
// runs in a rules worker of its own (check.ts). Hedge School's import page takes a record only: a position alone comes
// by the Analysis board's link or its Import. The Import's dialog counts no event, for a refusal as for a failure. Run:
// npm run test:layout -- tests/check-failure.spec.ts --project=chromium, with BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { keepBefore } from "./keep-before.ts";
import { boardMoves, failFirstDescribe, failFirstGame, failNextGame, trapped } from "./keep-board.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { fileInput } from "./review-file.ts";

/** A set-up start that a game reaches: one edge played (analysis-unreached.spec.ts). */
const POSITION = "A10-D10,D10-E13* Q10-T10 r2 0/0 1";
/** A record from the usual start (corner-card.spec.ts). */
const RECORD = "1. D10-G10 2. N11-Q10 L10-N11 *";
/** The site's line for an engine that fails in a check. */
const FAILED = "The engine has an error. Load the page again.";
const HERE = "Your own analysis is here instead.";
const address = (parts: Record<string, string>) => `/analysis#${new URLSearchParams(parts)}`;

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
});

/** The parameters of each import_failed that the pages of the tab sent so far. */
const importFailed = async (page: Page) => named(await withBeacons(page, sent), "import_failed");

test("a link's position that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "cannot read the position: RuntimeError: unreachable", counted as rejected
  await failFirstDescribe(page, POSITION);
  await page.goto(address({ position: POSITION }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this position: ${FAILED} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
});

test("a link's record that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "The engine refused the game: RuntimeError: unreachable", counted as rejected
  await failFirstGame(page);
  await page.goto(address({ record: RECORD }));
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot import this record: ${FAILED} ${HERE}`, { timeout: 60_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
});

test("the Import of a position and of moves that the engine fails to check: the failure's line", async ({ page }) => {
  await failFirstDescribe(page, POSITION);
  await page.goto("/analysis");
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 60_000 });
  await page.getByRole("menuitem", { name: /^Import/ }).click();
  const dialog = page.getByRole("dialog"), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(POSITION);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(FAILED, { timeout: 60_000 });
  await dialog.getByLabel("Position").fill("");
  await failNextGame(page); // the board has described its own game: the next description is the check's
  await dialog.getByLabel("Moves").fill(RECORD);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled({ timeout: 60_000 }); // checked again
  await expect(problem).toHaveText(FAILED);
  expect(await trapped(page)).toBe(true);
  expect(await importFailed(page)).toEqual([]);
});

test("the import page's record that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  // Before: "Hedge School could not import the game: The engine refused the game: RuntimeError: unreachable"
  await failFirstGame(page);
  await page.goto(`/import#${new URLSearchParams({ record: RECORD })}`);
  await expect(page.getByRole("alert")).toHaveText(`Hedge School could not import the game: ${FAILED}`,
                                                   { timeout: 60_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "site_link", import_failure: "engine" }]);
});

test("the Review tab's paste that the engine fails to check: the failure's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await page.goto("/review");
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  await page.getByLabel("A game record").fill(RECORD);
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(FAILED, { timeout: 60_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "engine" }]);
});
