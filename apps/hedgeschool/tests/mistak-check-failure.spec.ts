// Mistak when its engine fails in the check of a record or a position alone, as Hedge School does
// (check-failure.spec.ts, abscls-75zv4): a failure refuses nothing. The page gives Takumi's line for it
// (@abstractclass/site's engineLines.ts), and import_failed counts it as `engine`, not as the rules' refusal
// (`rejected`). On the Analysis board the board kept here opens in its place. The failure is the engine module's
// "error" reply, as a trap of the module gives it (keep-board.ts): to the position's describe, or to the record's
// describe_game. Mistak's own refusals stay refusals, with their words, on the Analysis board and in the Review tab's
// form: a set-up start that no game reaches, a reserve tag that is not the size's, a move that the rules refuse and a
// mark * on a move that flattens no wall. The board's engine is off. The Import's dialog counts no import_failed, for a
// refusal as for a failure. Each of these ways in, the dialog too, sends the engine's error as a `load` report
// (abscls-6w2qz). Practice checks a record or a position brought on its own rules worker: a failure there stops the
// page with the line for an engine that did not start, as any failure of the page's engine does (@abstractclass/
// practice's PracticePage.mount). The cases run on check:all's build of Mistak, which has a made-up PostHog key
// (cyanotype-events.spec.ts). They skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-check-failure.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff, reviewTab } from "./mistak-review.ts";
import { boardMoves, failFirstDescribe, failFirstGame, failNextGame, trapped } from "./keep-board.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

/** A set-up start that a game reaches, on 6x6: each player's flat from the opening, White to move at move 2. */
const REACHED_6 = "x6/x6/x6/x6/x6/2,1,x4 1 2";
/** Takumi's line for an engine that fails in a check. */
const FAILED = "Takumi has an error. Load the page again.";
/** The same line for a game or a start that a link brought and that has left the address: the import page
 *  (abscls-r4d11), and the Analysis board (abscls-utjmu). */
const FAILED_LINK = "Takumi has an error. Open the link again.";
const HERE = "Your own analysis is here instead.";
const TITLE = "Analysis board · Mistak";
const address = (parts: Record<string, string>) => atMistak(`/analysis#${new URLSearchParams(parts)}`);
/** Mistak's own refusals: a record of each kind, and the words of its problem (recordCheck.ts). */
const REFUSALS = [
  { kind: "a set-up start that no game reaches", record: '[TPS "x5/x5/x5/x5/1,1,x3 1 2"]\n\n2. c3 *\n',
    problem: /no game can reach its start\. Black has no piece on the board/ },
  { kind: "a reserve tag that is not the size's", record: THREE_MOVES.replace("\n\n", '\n[Flats "20"]\n\n'),
    problem: /the Flats tag "20" must be \d+, each player's stones on 5 × 5/ },
  { kind: "a move that the rules refuse", record: '[Size "5"]\n\n1. a1 e5\n2. a1 *\n',
    problem: /Move 3 \(a1\), in turn 2, is not legal in its position: a1 is not empty\. Check the record from there\./ },
  { kind: "a mark * on a move that flattens no wall", record: '[Size "5"]\n\n1. e5 a1\n2. b1 c1\n3. b1<* *\n',
    problem: /Move 5 \(b1<\*\), in turn 3, has the mark \*, but the move flattens no wall\./ },
];

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await keepEngineOff(page);
});

/** The parameters of each import_failed that the pages of the tab sent so far. */
const importFailed = async (page: Page) => named(await withBeacons(page, sent), "import_failed");
/** The kind of each error report that the pages of the tab sent so far (@abstractclass/site's checkReport.ts). */
const reports = async (page: Page) => named(await withBeacons(page, sent), "engine_error").map(e => e.error_kind);
/** The Review tab's form, with `record` sent. */
async function reviewPasted(page: Page, record: string) {
  await reviewTab(page);
  await page.getByLabel("A link to a game, or a game record").fill(record);
  await page.getByRole("button", { name: "Review", exact: true }).click();
}

test("a link's position that the engine fails to check: Takumi's line, and import_failed counts engine", async ({ page }) => {
  // Before, the notice read "cannot open this position: RuntimeError: unreachable", counted as rejected
  await failFirstDescribe(page, REACHED_6);
  await page.goto(address({ position: REACHED_6 }));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot open this position: ${FAILED_LINK} ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("a link's record that the engine fails to check: Takumi's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await page.goto(address({ record: THREE_MOVES }));
  await expect(page).toHaveTitle(TITLE);
  await expect(page.getByRole("alert")).toHaveText(
    `The Analysis board cannot open this record: ${FAILED_LINK} ${HERE}`, { timeout: 120_000 });
  await expect(boardMoves(page)).toHaveCount(0);
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("the Import of a position and of moves that the engine fails to check: Takumi's line in the Import's frame", async ({ page }) => {
  await failFirstDescribe(page, REACHED_6);
  await page.goto(atMistak("/analysis"));
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  await page.getByRole("menuitem", { name: /Import a position or moves/ }).click();
  const dialog = page.getByRole("dialog", { name: "Import a position or moves" }), problem = dialog.getByRole("alert");
  await dialog.getByLabel("Position").fill(REACHED_6);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`Mistak cannot open this position: ${FAILED}`, { timeout: 120_000 });
  await dialog.getByLabel("Position").fill("");
  await failNextGame(page); // the board has described its own game: the next description is the check's
  await dialog.getByLabel("Moves").fill(THREE_MOVES);
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(problem).toHaveText(`Mistak cannot open these moves: ${FAILED}`, { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load", "load"]); // one for each check
  expect(await importFailed(page)).toEqual([]);
});

test("the import page's record that the engine fails to check: Takumi's line, and import_failed counts engine", async ({ page }) => {
  // Before, the page read "Mistak cannot open this game: RuntimeError: unreachable.", counted as rejected
  await failFirstGame(page);
  await page.goto(atMistak(`/import#${new URLSearchParams({ record: THREE_MOVES })}`));
  await expect(page.getByRole("alert")).toHaveText(`Mistak cannot open this game: ${FAILED_LINK}`,
    { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "site_link", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

test("the Review tab's record that the engine fails to check: Takumi's line, and import_failed counts engine", async ({ page }) => {
  await failFirstGame(page);
  await reviewPasted(page, THREE_MOVES);
  await expect(page.getByRole("alert")).toHaveText(FAILED, { timeout: 120_000 });
  expect(await trapped(page)).toBe(true);
  await expect.poll(() => importFailed(page), { timeout: 30_000 })
    .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "engine" }]);
  await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["load"]);
});

for (const [what, brought, trap] of [
  ["record", { record: THREE_MOVES }, (page: Page) => failFirstGame(page)],
  ["position", { position: REACHED_6 }, (page: Page) => failFirstDescribe(page, REACHED_6)],
] as const) {
  test(`Practice's ${what} brought that the engine fails to check: the page stops as for any failure of its engine`,
       async ({ page }) => {
    // Before, a position's failure was the page's refusal: "Practice cannot start from this position: ..."
    await trap(page);
    await page.goto(atMistak(`/practice#${new URLSearchParams(brought)}`));
    await expect(page.getByRole("alert")).toHaveText("Takumi did not start. Open the link again.", { timeout: 120_000 });
    expect(await trapped(page)).toBe(true);
    await expect.poll(() => reports(page), { timeout: 30_000 }).toEqual(["practice"]);
    expect(await importFailed(page)).toEqual([]);
  });
}

for (const { kind, record, problem } of REFUSALS) {
  test.describe(`Mistak's refusal of ${kind} stays a refusal`, () => {
    test("on the Analysis board: its words, and import_failed counts rejected", async ({ page }) => {
      await page.goto(address({ record }));
      await expect(page).toHaveTitle(TITLE);
      const notice = page.getByRole("alert");
      await expect(notice).toHaveText(/^The Analysis board cannot open this record: /, { timeout: 120_000 });
      await expect(notice).toHaveText(problem);
      await expect(notice).toHaveText(new RegExp(`${HERE}$`));
      await expect.poll(() => importFailed(page), { timeout: 30_000 })
        .toEqual([{ import_to: "analysis", import_source: "site_link", import_failure: "rejected" }]);
    });

    test("in the Review tab's form: its words, and import_failed counts rejected", async ({ page }) => {
      await reviewPasted(page, record);
      const notice = page.getByRole("alert");
      await expect(notice).toHaveText(/^Mistak cannot review this game: /, { timeout: 120_000 });
      await expect(notice).toHaveText(problem);
      await expect.poll(() => importFailed(page), { timeout: 30_000 })
        .toEqual([{ import_to: "review", import_source: "pasted_record", import_failure: "rejected" }]);
    });
  });
}
