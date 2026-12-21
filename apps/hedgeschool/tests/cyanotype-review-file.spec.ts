// Cyanotype's review file, as a pasted record (its design 33, as Hedge School's design 13 and review-file.spec.ts), on
// its preview (CYANOTYPE_BASE_URL), with the stored review (cyanotype-fixture.ts, STORED) loaded in the Review tab and
// the engine off, so that nothing searches. A file's game comes in as a pasted record does (game/import.ts): the
// engine's rules check its moves, its record gets the capture marks of the moves that capture, and a browser that
// cannot keep games (blocked site data, a full store) says so in the paste's words, then what to do (not-kept.ts).
// A fault of the store (not-kept.ts, faultWrites) keeps the file's game in the tab's memory, as on Hedge School
// (keep-failure.spec.ts): the page reports the fault as it always did (load_failed, once, and no store_refused), then
// the review opens with the fault's line (expectFaultReview). That case runs on check:all's build of Cyanotype, which
// has a made-up PostHog key (posthog.ts). Cyanotype offers one network, so the case of a game whose settings come from
// its review's mark (Hedge School's own-settings.spec.ts) waits until it offers a second. The cases skip, with a
// message, when the preview has no engine files. Run: npx playwright test tests/cyanotype-review-file.spec.ts
// --project=chromium, with CYANOTYPE_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { CYANOTYPE, ILLEGAL, ILLEGAL_MOVE, LITE, STORED, chooseReviewFile, keptGame, noReview } from "./cyanotype-review.ts";
import { loadReviewFile } from "./review-file.ts";
import { blockStorage, expectFaultReview, expectNothingKept, expectTabReview, faultWrites, fillStorage }
  from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons } from "./posthog.ts";
import { ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";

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
  await keepBefore(page, ENGINE_KEY, { on: false, ...LITE });
});

test("a review file's game gets the capture marks of the moves that capture, as a pasted record does", async ({ page }) => {
  // The file's record with no capture mark: the marks are in its moves alone, after the tags
  const [tags, moves] = stored.record.split("\n\n");
  const unmarked = `${tags}\n\n${moves.replace(CAPTURE_MARK, "")}`;
  expect(unmarked).not.toBe(stored.record);
  await chooseReviewFile(page, withRecord(unmarked));
  const id = new URL(page.url()).hash.slice("#game=".length);
  // The page loads again to review the game: the test reads the store once the review shows
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  // The marks alone are added: the record is the stored review's again
  expect((await keptGame(page, id)).record).toBe(stored.record);
});

test("a review file with an illegal move: the page says why, as for a pasted record, and keeps nothing", async ({ page }) => {
  await page.goto(new URL("/review", CYANOTYPE).href);
  // The third move moves a cell from 1:-1,1 again, which the first move emptied: the site's words name it
  await loadReviewFile(page, withRecord(ILLEGAL));
  await expect(page.getByRole("alert")).toHaveText(`${NOT_LOADED}Cyanotype cannot review this game: ${ILLEGAL_MOVE}`,
                                                   { timeout: 60_000 });
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  await expectNothingKept(page);
});

test("a review file in a browser that cannot keep games: its review opens with its labels, which this tab alone holds", async ({ page }) => {
  await blockStorage(page);
  await page.goto(new URL("/review", CYANOTYPE).href);
  await loadReviewFile(page, STORED);
  await expectTabReview(page, "blocked");
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
});

test("a review file in a browser whose storage for the site is full: its review opens with its labels, in this tab", async ({ page }) => {
  await page.goto(new URL("/review", CYANOTYPE).href);
  await fillStorage(page);
  await loadReviewFile(page, STORED);
  await expectTabReview(page, "full");
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
});

test.describe("a fault of the store", () => {
  lookLikeAVisitor();
  test("the Review tab's review file: the fault as before, then the review with the fault's line",
       async ({ page, context }) => {
    const sent = await answerPostHog(context);
    await keepBeacons(context);
    await faultWrites(page);
    await page.goto(new URL("/review", CYANOTYPE).href);
    await loadReviewFile(page, STORED);
    await expectFaultReview(page);
    // The way in's report, as before the tab's memory (cyanotype-keep-failure.spec.ts, expectReported): load_failed
    // once, with the fault, no load_saved, and no store_refused, which counts the browser's refusals alone
    await expect.poll(async () => named(await withBeacons(page, sent), "load_failed").map(e => e.load_failure),
                      { timeout: 30_000 }).toEqual(["rejected"]);
    const all = await withBeacons(page, sent);
    expect(all.filter(e => ["import_game", "load_saved", "store_refused"].includes(e.event))).toEqual([]);
  });
});
