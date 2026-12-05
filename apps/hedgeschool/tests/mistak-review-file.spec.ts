// Mistak's review files, its review snapshot, its variations and its exports (its design 34, "The review", as Hedge
// School's designs 13, 20 and 21), on its preview (MISTAK_BASE_URL), with the stored review of the test game
// (mistak-review.ts), loaded as a review file in the Review tab with the engine off, so that nothing searches.
// - The fixture: the stored review's record is the test game's PTN file, which the site's own tests read.
// - The review file: its variation shows in the move list. A variation that the player plays stays after a new load,
//   and goes into the review file that the review exports. That file opens the review in a new browser, with the
//   variation, and with no search.
// - The review snapshot: a review file of an earlier engine (review-file.ts, earlierReview) opens as it was, from the
//   stored results alone, with the move list of the review, also after the removal of earlier results. A file of an
//   earlier engine, loaded after the site's review of the same game, opens the site's review, with no review snapshot.
// - The exports: on the Analysis board, the link copied and the analysis file saved, which the Review tab opens on the
//   Analysis board, and a review file refused with the board's notice. In the review, the link copied, with the note on
//   its length, which opens the shared review's intro. The annotated record waits for abscls-shfz.18.13.
// The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-review-file.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { EARLIER_MARK, engineFiles } from "../../../packages/analysis/src/cache.ts";
import { shareNote } from "../../../packages/review/src/exports.ts";
import { EARLIER_REVIEWED, earlierReview, fileInput } from "./review-file.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, TEST_GAME, THREE_MOVES, atMistak, choose, expectNoSearch, keepEngineOff,
         moveList, openMistakReview, readMistakReview, savedExport } from "./mistak-review.ts";

/** The moves in the move list, the variations' too (a variation's move has no class `mv`). */
const listed = (page: Page) => page.locator(".movelist [data-path]");
/** The clipboard's text. Windows' clipboard gives each line end back as CR LF. */
const clipboard = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
/** A pattern of the text `text`, as it is. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A file that a test makes, from its text. */
const asFile = (name: string, text: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
/** Mistak's engine files, which the mark of the removal of earlier results names after a removal (cache.ts). */
const ENGINE_FILES =
  engineFiles(JSON.parse(readFileSync(new URL("../../mistak/engine.lock.json", import.meta.url), "utf8")));

/** Runs the removal of earlier results (Hedge School's design 20) in another tab of the browser of `page`: the
 *  removal's mark cleared, as a change of what the games need clears it, then a start of the site, until the mark
 *  names the site's engine files again. A start runs the removal once the page is idle, so a test cannot tell when
 *  the page's own start runs it: before a file's load or after it. */
async function removeEarlierResults(page: Page) {
  const other = await page.context().newPage();
  await other.addInitScript(mark => localStorage.removeItem(mark), EARLIER_MARK);
  await other.goto(atMistak("/about"));
  await expect.poll(() => other.evaluate(mark => localStorage.getItem(mark), EARLIER_MARK), { timeout: 60_000 })
    .toBe(ENGINE_FILES);
  await other.close();
}

test("the stored review's record is the test game's PTN file", () => {
  const ptn = readFileSync(TEST_GAME, "utf8").replace(/\r\n/g, "\n");
  expect(readMistakReview().record, `${MISTAK_REVIEW} and ${TEST_GAME}`).toBe(ptn);
});

test.describe("Mistak's review", () => {
  test.beforeEach(async ({ context }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("a variation played stays, goes into the review file, and the file opens elsewhere with no search", async ({ page, browser }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    // The file's variation: the game's 14th move, Black's, as Cb1, then c4, by the names that the move list gives them,
    // each with its move number. The game's own moves hold neither.
    const variation = (name: RegExp, on = page) => on.locator(".movelist").getByRole("button", { name });
    /** The player's variation below: a flat on e1 as the game's first move, which the game's own moves do not hold. */
    const played = /^1\. e1( |$)/;
    await expect(variation(/^7\.\.\. Cb1$/)).toHaveCount(1);
    await expect(variation(/^8\. c4( |$)/)).toHaveCount(1);
    const fromFile = await listed(page).count();
    // A variation of the player's: at the start, a flat on e1 in place of the game's a1
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.keyboard.press("Home");
    await page.getByRole("gridcell", { name: "e1: empty" }).click();
    await expect(listed(page)).toHaveCount(fromFile + 1);
    await expect(variation(played)).toHaveCount(1);
    await page.reload();
    await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
    await expect(listed(page), "the variation stays after a new load").toHaveCount(fromFile + 1);
    await expectNoSearch(page);
    // The review file: Mistak's format, the game's record and mark, the stored results, and both variations
    const stored = readMistakReview();
    const exported = await savedExport(page, /^Review file/);
    expect(exported.name).toMatch(/^mistak-.*\.json$/);
    const file = JSON.parse(exported.text);
    expect(file.format).toBe("mistak-review");
    expect(file.record).toBe(stored.record);
    expect(file.review).toMatchObject({ search: stored.review.search, network: stored.review.network,
                                         visits: stored.review.visits });
    expect(file.analyses.length).toBe(stored.analyses.length);
    expect(JSON.stringify(file.branches)).not.toBe(JSON.stringify(stored.branches));
    // In a new browser, the file opens its review at once, with the two variations
    const other = await browser.newPage();
    await openMistakReview(other, asFile("review.json", exported.text));
    await expect(listed(other)).toHaveCount(fromFile + 1);
    await expect(variation(played, other), "the player's variation, from the file").toHaveCount(1);
    await expectNoSearch(other);
    await other.close();
  });

  test("a review by an earlier engine opens as it was, with the move list of its review", async ({ page, browser }) => {
    test.setTimeout(240_000);
    const reviewed = await browser.newPage();
    await openMistakReview(reviewed);
    const expected = await moveList(reviewed);
    await reviewed.close();
    await openMistakReview(page, earlierReview(MISTAK_REVIEW));
    await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible();
    expect.soft(await moveList(page), "the snapshot as the file opens it").toEqual(expected);
    await expect(page.getByRole("button", { name: "Review again" })).toBeVisible();
    await expectNoSearch(page);
    // The removal of earlier results keeps the results that the snapshot reads: a new load opens the same snapshot
    await removeEarlierResults(page);
    await page.reload();
    await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 120_000 });
    expect(await moveList(page), "the snapshot after the removal of earlier results").toEqual(expected);
    await expectNoSearch(page);
  });

  test("a review file of an earlier engine, loaded after the site's review of the game, keeps the site's review", async ({ page }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    await openMistakReview(page, earlierReview(MISTAK_REVIEW));
    await expect(page.getByText(/^Review done/)).toBeVisible();
    await expect(page.getByText(EARLIER_REVIEWED)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Review again" })).toHaveCount(0);
    await expectNoSearch(page);
  });

  test("the review's link is copied, with its length in the note, and opens the shared review's intro", async ({ page, browser }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    await choose(page, /^Copy a link to share the review/);
    await expect(page.getByRole("status").filter({ hasText: /^Link copied/ })).toBeVisible();
    const link = await clipboard(page);
    expect(link).toMatch(new RegExp(`^${literal(new URL(MISTAK!).origin)}/review#packed=[\\w-]+`));
    await expect(page.getByText(shareNote(link.length), { exact: true })).toBeVisible();
    // The intro names the players (the tags Player1 and Player2), the game's length and the variation's
    const other = await browser.newPage();
    await keepEngineOff(other);
    await other.goto(link);
    const heading = other.getByRole("heading", { name: "A shared review" });
    await expect(heading).toBeVisible({ timeout: 60_000 });
    await expect(heading.locator("xpath=..").locator("p").first())
      .toHaveText("Alice against Bob, 15 moves, with 2 moves in the sender's variations.");
    await expect(other.getByRole("button", { name: "Review it" })).toBeVisible();
    await other.close();
  });
});

test.describe("Mistak's Analysis board", () => {
  test.beforeEach(async ({ page, context }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await keepEngineOff(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("its link copied and its analysis file saved, which the Review tab opens on the board", async ({ page }) => {
    await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: THREE_MOVES })}`));
    await expect(page.getByRole("button", { name: "Export" }).first()).toBeEnabled({ timeout: 120_000 });
    // The board's game can still be on its way: until then an export makes nothing
    await expect(async () => {
      await choose(page, /^Copy a link to share the analysis/);
      expect(await clipboard(page)).toMatch(new RegExp(`^${literal(new URL(MISTAK!).origin)}/analysis#packed=[\\w-]+`));
    }).toPass({ timeout: 60_000 });
    await expect(page.getByText("Link copied", { exact: true })).toBeVisible();
    const file = await savedExport(page, /^Analysis file/);
    expect(file.name).toMatch(/^mistak-analysis-\d{8}-\d{4}\.json$/);
    expect(JSON.parse(file.text)).toMatchObject({ format: "mistak-analysis", board: { main: expect.any(Array) } });
    expect(JSON.parse(file.text).board.main).toHaveLength(3);
    // The Review tab takes the analysis file, and opens it on the Analysis board
    await page.goto(atMistak("/review"));
    await fileInput(page).and(page.locator("[data-ready]")).setInputFiles(asFile(file.name, file.text));
    await page.waitForURL(/\/analysis#/, { timeout: 60_000 });
    // The board keeps one analysis: the one that this test left there gives way to the file's
    await page.getByRole("dialog").getByRole("button", { name: "Replace it" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(listed(page)).toHaveCount(3, { timeout: 60_000 });
  });

  test("it refuses a review file, and says where it loads", async ({ page }) => {
    await page.goto(atMistak("/analysis"));
    await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
    await (await chooser).setFiles(asFile("review.json", JSON.stringify({ format: "mistak-review" })));
    await expect(page.getByRole("alert"))
      .toHaveText("The Analysis board cannot load this file: this is a review file: load it in the Review tab.");
  });
});
