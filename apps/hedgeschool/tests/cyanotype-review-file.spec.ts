// Cyanotype's review file, as a pasted record (its design 33, as Hedge School's design 13 and review-file.spec.ts), on
// its preview (CYANOTYPE_BASE_URL), with the stored review (cyanotype-fixture.ts, STORED) loaded in the Review tab and
// the engine off, so that nothing searches. A file's game comes in as a pasted record does (game/import.ts): the
// engine's rules check its moves, its record gets the capture marks of the moves that capture, and a browser that
// cannot keep games (blocked site data, a full store) says so in the paste's words, then what to do (not-kept.ts).
// Cyanotype offers one network, so the case of a game whose settings come from its review's mark (Hedge School's
// own-settings.spec.ts) waits until it offers a second. The cases skip, with a message, when the preview has no
// engine files. Run: npx playwright test tests/cyanotype-review-file.spec.ts --project=chromium, with
// CYANOTYPE_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, STORED, chooseReviewFile, keepSettings, keptGame, noReview } from "./cyanotype-review.ts";
import { loadReviewFile } from "./review-file.ts";
import { blockStorage, expectNotKept, expectNothingKept, fillStorage } from "./not-kept.ts";

const stored: { record: string } = JSON.parse(readFileSync(STORED, "utf8"));
/** The stored review as a file, with the record `record`. */
const withRecord = (record: string) =>
  ({ name: "changed-review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...stored, record })) });
/** A capture mark at a move's end (game/notation.ts): `x`, or `x+N` for a capture that scores N points. */
const CAPTURE_MARK = /x(\+\d+)?(?=\s|$)/g;
/** Cyanotype's words before the reason of a review file that it did not load (@abstractclass/analysis/files.ts). */
const NOT_LOADED = "Cyanotype could not load this file: ";

test.beforeEach(async ({ page, context }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await declineGames(context);
});

test("a review file's game gets the capture marks of the moves that capture, as a pasted record does", async ({ page }) => {
  // The file's record with no capture mark: the marks are in its moves alone, after the tags
  const [tags, moves] = stored.record.split("\n\n");
  const unmarked = `${tags}\n\n${moves.replace(CAPTURE_MARK, "")}`;
  expect(unmarked).not.toBe(stored.record);
  await keepSettings(page, { on: false, ...LITE }, {});
  await chooseReviewFile(page, withRecord(unmarked));
  const id = new URL(page.url()).hash.slice("#game=".length);
  // The page loads again to review the game: the test reads the store once the review shows
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  // The marks alone are added: the record is the stored review's again
  expect((await keptGame(page, id)).record).toBe(stored.record);
});

test("a review file with an illegal move: the page says why, as for a pasted record, and keeps nothing", async ({ page }) => {
  await keepSettings(page, { on: false, ...LITE }, {});
  await page.goto(new URL("/review", CYANOTYPE).href);
  // The third move moves a cell from 1:-1,1 again, which the first move emptied
  await loadReviewFile(page, withRecord('[Blue "Ann"]\n[Red "Bo"]\n\n1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:-1,1>2:0,3 *\n'));
  // The page's words, then the engine's refusal, which names the move. The engine's own words are not checked: they
  // count the moves from 0 and end in an unfinished reason (abscls-8tl1.122's finding)
  const refusal = `${NOT_LOADED}Cyanotype cannot review this game: `;
  await expect(page.getByRole("alert")).toHaveText(new RegExp(`^${refusal}.*1:-1,1>2:0,3`), { timeout: 60_000 });
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  await expectNothingKept(page);
});

test("a review file in a browser that cannot keep games: the page says so in the paste's words, and what to do", async ({ page }) => {
  await blockStorage(page);
  await keepSettings(page, { on: false, ...LITE }, {});
  await page.goto(new URL("/review", CYANOTYPE).href);
  await loadReviewFile(page, STORED);
  await expectNotKept(page, "blocked", NOT_LOADED);
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
});

test("a review file in a browser whose storage for the site is full: the page says so, and what to do", async ({ page }) => {
  await keepSettings(page, { on: false, ...LITE }, {});
  await page.goto(new URL("/review", CYANOTYPE).href);
  await fillStorage(page);
  await loadReviewFile(page, STORED);
  await expectNotKept(page, "full", NOT_LOADED);
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
});
