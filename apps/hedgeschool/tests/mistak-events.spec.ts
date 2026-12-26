// Mistak's events of its review files and its review snapshot, as cyanotype-events.spec.ts checks Cyanotype's, with
// Hedge School's names and parameters (its design 17), on Mistak's preview (MISTAK_BASE_URL): a review file loaded, a
// file that the site cannot read (`file`), a file whose game the rules refuse (`rejected`), the exports of the review
// file and of the annotated record from the review and from the Review tab, and the review snapshot opened and Review
// again. Each runs on check:all's build of Mistak, which has a made-up PostHog key, and no request reaches PostHog
// (posthog.ts). The Review tab loads the page again once it keeps a review file, so its event load_saved goes in a
// beacon (review-events.ts). The stored review opens with the engine off, so nothing searches (mistak-review.ts).
// The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run: npx playwright test
// tests/mistak-events.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { test, expect, type Page } from "./page-log.ts";
import { EDGE_RANGES, range } from "../../../packages/site/src/measure.ts";
import { parseRecord } from "../../mistak/src/lib/game/record.ts";
import { EARLIER_REVIEWED, earlierReview, loadReviewFile } from "./review-file.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, atMistak, openMistakReview, readMistakReview, reviewTab,
         savedExport } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { lookLikeAVisitor, type Sent } from "./posthog.ts";
import { EVENT_WAIT, eventsNamed, expectMeasured, keepEvents, leavePage } from "./review-events.ts";

/** The stored review's game's length, as the events give it. */
const EDGES = range(parseRecord(readMistakReview().record).moves.length, EDGE_RANGES);
/** A record that Mistak reads and its rules refuse: its third move places a flat on a1, where the first placed one. */
const ILLEGAL = '[Size "5"]\n[Komi "2"]\n\n1. a1 e5\n2. a1 *\n';

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await declineMistakGames(context); // the consent card would cover the page (mistak-consent.ts)
  sent = await keepEvents(context);
  await reviewTab(page);
  await expectMeasured(sent);
});

const events = (page: Page, name: string) => eventsNamed(page, sent, name);

/** A review file with the contents `contents`. */
const asFile = (contents: object) =>
  ({ name: "review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(contents)) });

test("a review file's load and its exports, from the review and from the Review tab, are counted", async ({ page }) => {
  test.setTimeout(240_000);
  await openMistakReview(page);
  await expect.poll(() => events(page, "load_saved"), EVENT_WAIT).toEqual([{ load_source: "review_file", edges: EDGES, with_results: true }]);
  const both = [{ export_kind: "review_file" }, { export_kind: "record_file" }];
  await savedExport(page, /^Review file/);
  await savedExport(page, /^Annotated record as a file/);
  await expect.poll(() => events(page, "export"), EVENT_WAIT).toEqual(both);
  await reviewTab(page);
  await savedExport(page, /^Review file/);
  await savedExport(page, /^Annotated record as a file/);
  await expect.poll(() => events(page, "export"), EVENT_WAIT).toEqual([...both, ...both]);
});

test("a review file that cannot load is counted", async ({ page }) => {
  await loadReviewFile(page, asFile({ format: "mistak-review" }));
  await expect(page.getByText(/^Mistak could not load this file/)).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => events(page, "load_failed"), EVENT_WAIT).toEqual([{ load_source: "review_file", load_failure: "file" }]);
  expect(await events(page, "load_saved")).toEqual([]);
});

test("a review file whose game the rules refuse is counted as rejected", async ({ page }) => {
  await loadReviewFile(page, asFile({ ...readMistakReview(), record: ILLEGAL }));
  await expect(page.getByText(/^Mistak could not load this file: Mistak cannot review this game: the rules refuse/))
    .toBeVisible({ timeout: 60_000 });
  await expect.poll(() => events(page, "load_failed"), EVENT_WAIT).toEqual([{ load_source: "review_file", load_failure: "rejected" }]);
  expect(await events(page, "load_saved")).toEqual([]);
});

test("a review snapshot's open and its Review again are counted", async ({ page }) => {
  test.setTimeout(240_000);
  await openMistakReview(page, earlierReview(MISTAK_REVIEW));
  await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => events(page, "review_open"), EVENT_WAIT).toEqual([expect.objectContaining({ done_before: true, edges: EDGES })]);
  await expect.poll(() => events(page, "feature"), EVENT_WAIT).toEqual([{ feature_name: "snapshot opened" }]);
  const opens = await events(page, "review_open");
  await page.getByRole("button", { name: "Review again" }).click();
  // The new review's line, with the engine off: its sweep has started, after the page's check that sends no second
  // review_open (the review snapshot counted the open)
  await expect(page.getByText("Engine off. The review is paused.")).toBeVisible({ timeout: 60_000 });
  // The page's leave sends every event that the client still holds: then a second review_open would be here.
  await leavePage(page, sent, atMistak("/about"));
  expect(await events(page, "feature")).toEqual([{ feature_name: "snapshot opened" }, { feature_name: "review again" }]);
  expect(await events(page, "review_open")).toEqual(opens);
});
