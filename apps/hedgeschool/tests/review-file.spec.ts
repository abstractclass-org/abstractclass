// The Review tab's "Load a review file" (ReviewTab.svelte), with the layout test's game
// (tests/fixtures/hedgefund-review.json) and the engine's search off, so that nothing searches:
// - a review file chosen before the page's code runs: the prerendered Review tab shows "Load a review file" before
//   Svelte attaches its handler. When the tab opens, it reads the input's file. The test holds every script of the page
//   until it has set the file, on the preview and on the dev server.
// - the tests' own step that chooses a file (review-file.ts, chooseFile) ends at its bound when the tab never opens.
// - a file's game comes in as a pasted record does (design 13, src/lib/game/import.ts): the engine's rules check its
//   moves (an illegal edge and a cut mark on an edge that cuts nothing are named with their turns), its record gets
//   its cut marks, and a browser that cannot keep games (blocked site data, a full store) says so in the paste's words,
//   then what to do.
// - a file that cannot load counts in the event load_failed (design 17) as a file that the site cannot read (`file`),
//   or as one whose game the rules refuse (`rejected`). The build has a made-up PostHog key, as analytics.spec.ts says.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { fileInput, loadReviewFile, openReviewFile } from "./review-file.ts";
import { holdScripts, openHeldReview } from "./script-hold.ts";
import { keepBefore } from "./keep-before.ts";
import { blockStorage, expectNothingKept, expectTabReview, fillStorage } from "./not-kept.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
const fixture: { record: string } = JSON.parse(readFileSync(FIXTURE, "utf8"));

/** The fixture as a file, with the record `record`. */
const withRecord = (record: string) =>
  ({ name: "changed-review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...fixture, record })) });

/** The browser's store (@abstractclass/storage/db.ts): one store's keys, or one value. */
const stored = (page: Page, store: string, key?: string) => page.evaluate(([name, store, key]) => new Promise(resolve => {
  const open = indexedDB.open(name);
  open.onsuccess = () => {
    const names = open.result.objectStoreNames;
    if (!names.contains(store)) { open.result.close(); resolve(key ? undefined : []); return; }
    const s = open.result.transaction(store).objectStore(store), get = key ? s.get(key) : s.getAllKeys();
    get.onsuccess = () => { open.result.close(); resolve(get.result); };
  };
}), [NAME, store, key] as const);

test.beforeEach(async ({ page }) => {
  await keepBefore(page, ENGINE_KEY, { on: false });
});

test("a review file chosen before the page's code runs loads once the tab opens", async ({ page }) => {
  const hold = await holdScripts(page);
  await openHeldReview(page, hold, "/review");
  const input = fileInput(page);
  await input.setInputFiles(FIXTURE);
  await expect(input).not.toHaveAttribute("data-ready"); // the tab has not opened: its code waits
  hold.release();
  await page.waitForURL(/#game=/, { timeout: 60_000 });
});

test("a file's choice ends at its own bound when the tab never opens", async ({ page }) => {
  await openHeldReview(page, await holdScripts(page), "/review"); // never released: the page's code does not run
  // A bound of 1 s for this case alone. With no bound the step waits on, and the case says so after 20 s
  const step = loadReviewFile(page, FIXTURE, 1000).then(() => "the file was chosen", (error: Error) => error.message);
  const end = await Promise.race([step, page.waitForTimeout(20_000).then(() => "the step still waits")]);
  expect(end).toMatch(/Timeout 1000ms exceeded[^]*data-ready/);
});

test("a review file's game gets the cut marks of the moves that cut, as a pasted record does", async ({ page }) => {
  // Its record has no cut mark. The test reads the store once the review shows (openReviewFile waits for it)
  await openReviewFile(page, FIXTURE);
  const id = new URL(page.url()).hash.slice("#game=".length);
  const kept = (await stored(page, STORES.games, id) as { record: string }).record;
  const cutEdge = /[A-T]\d+-[A-T]\d+x/g;
  expect(kept.match(cutEdge)?.length ?? 0).toBeGreaterThan(0);
  // The marks alone are added
  expect(kept.replace(cutEdge, edge => edge.slice(0, -1))).toBe(fixture.record);
});

test("a review file with an illegal move: the page says why, as for a pasted record, and keeps nothing", async ({ page }) => {
  await page.goto("/review");
  // The fourth edge is the first's again
  await loadReviewFile(page, withRecord("1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *"));
  const why = "Edge 4 (A10-D9), in turn 3, is not legal in its position. Check the record from there.";
  await expect(page.getByRole("alert")).toHaveText(`Hedge School could not load this file: ${why}`, { timeout: 60_000 });
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  // No game, no variations and no results
  await expectNothingKept(page);
});

test("a review file with a cut mark on an edge that cuts nothing: the page names the edge and its turn, keeps nothing",
     async ({ page }) => {
  await page.goto("/review");
  // The fourth edge crosses no enemy edge
  await loadReviewFile(page, withRecord("1. A10-D9 2. N11-Q10 K9-N11 3. D10-G10x *"));
  const why = "Edge 4 (D10-G10x), in turn 3, has the cut mark, but it cuts nothing.";
  await expect(page.getByRole("alert")).toHaveText(`Hedge School could not load this file: ${why}`, { timeout: 60_000 });
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  await expectNothingKept(page);
});

test("a review file in a browser that cannot keep games: its review opens with its labels, which this tab alone holds", async ({ page }) => {
  // Blocked site data: the browser opens no database. The engine's check, in its worker, passes before the store refuses.
  await blockStorage(page);
  await page.goto("/review");
  await loadReviewFile(page, FIXTURE);
  await expectTabReview(page, "blocked");
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
});

test("a review file in a browser whose storage for the site is full: its review opens with its labels, in this tab", async ({ page }) => {
  await page.goto("/review");
  // The site's quota is used up: Chromium itself refuses each write (its transaction aborts with QuotaExceededError).
  await fillStorage(page);
  await loadReviewFile(page, FIXTURE);
  await expectTabReview(page, "full");
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
});

test.describe("a review file that cannot load is counted by why", () => {
  lookLikeAVisitor();
  let sent: Sent[];
  test.beforeEach(async ({ context }) => {
    sent = await answerPostHog(context);
    await keepBeacons(context);
  });
  /** The parameters of each load_failed that the pages of the tab sent so far. */
  const loadFailed = async (page: Page) => named(await withBeacons(page, sent), "load_failed");

  test("a file that the site cannot read counts as `file`", async ({ page }) => {
    await page.goto("/review");
    await loadReviewFile(page, { name: "review.json", mimeType: "application/json",
                                 buffer: Buffer.from('{"format":"hedge-school-review"}') });
    await expect(page.getByRole("alert")).toHaveText(/^Hedge School could not load this file/, { timeout: 60_000 });
    await expect.poll(() => loadFailed(page), { timeout: 30_000 })
      .toEqual([{ load_source: "review_file", load_failure: "file" }]);
  });

  test("a file whose game the rules refuse counts as `rejected`", async ({ page }) => {
    await page.goto("/review");
    await loadReviewFile(page, withRecord("1. A10-D9 2. N11-Q10 K9-N11 3. A10-D9 *")); // the fourth edge is the first's
    await expect(page.getByRole("alert")).toHaveText(/is not legal in its position/, { timeout: 60_000 });
    await expect.poll(() => loadFailed(page), { timeout: 30_000 })
      .toEqual([{ load_source: "review_file", load_failure: "rejected" }]);
  });
});
