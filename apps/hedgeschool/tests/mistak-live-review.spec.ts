// Mistak's review with the engine (its design 34, "The review"), as cyanotype-live-review.spec.ts checks Cyanotype's, on
// Mistak's preview (MISTAK_BASE_URL): the stored review's test game (mistak-review.ts), pasted in the Review tab and
// reviewed in the browser on the CPU, with 2 workers, at the stored review's depth (Lite, 512 visits a position), from
// the release's files. The other tests of the review load the stored review, so this is the one test that reviews with
// the engine. The review searches each position of the game at 32 and at 512 visits, so the browser's store must then
// keep the stored review's results of them, byte for byte: the engine's search gives the same result for the same
// position, visits and engine. The stored review also holds a deeper search of the start, where the player looked: the
// position on screen here searches at the review's depth, so the test leaves it out. The case skips, with a message,
// when MISTAK_BASE_URL gives no preview. Run: npx playwright test tests/mistak-live-review.spec.ts --project=chromium,
// with MISTAK_BASE_URL, through scripts/machine run with 2 threads.
import { readFileSync } from "node:fs";
import { expect, test } from "./page-log.ts";
import { SWEEP_VISITS, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { ENGINE_KEY } from "../../mistak/src/lib/site.ts";
import { keptResults } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, TEST_GAME, atMistak, countEngineWork, readMistakReview } from "./mistak-review.ts";

/** The review's depths: the sweep's (@abstractclass/analysis/cache.ts, SWEEP_VISITS) and Lite's, which the stored
 *  review's results of every position have. */
const REVIEW_VISITS = new Set([SWEEP_VISITS, 512]);
/** The longest wait for the review's end. On this machine with 2 workers, the review took about 45 s. */
const LIVE_WAIT = 10 * 60_000;

/** Results in the order of their keys. */
const byKey = (results: [string, unknown][]) => [...results].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

test.use({ viewport: { width: 1376, height: 952 } });

test("the engine reviews the test game in the browser, as it made the stored review", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  test.setTimeout(LIVE_WAIT + 2 * 60_000);
  const stored = readMistakReview();
  const failed: string[] = [];
  page.on("pageerror", e => failed.push(String(e)));
  // The engine on at the stored review's depth, with its network, on the CPU with 2 workers: kept once, so that the
  // test's browser context starts with an empty store
  await countEngineWork(page);
  await page.goto(atMistak("/about"));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [ENGINE_KEY, JSON.stringify({
    on: true, review: "lite", visits: 512, workers: 2, gpu: "off", network: stored.review.network })] as const);
  await page.goto(atMistak("/review"));
  await page.getByLabel("A link to a game, or a game record").fill(readFileSync(TEST_GAME, "utf8"), { timeout: 60_000 });
  const t0 = Date.now();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: LIVE_WAIT });
  console.log(`the live review of the test game: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const work = await page.evaluate(() => (window as unknown as { engineWork?: { searches: number } }).engineWork);
  expect(work?.searches, "the searches that the page asked of the engine").toBeGreaterThan(0);
  const kept = byKey(await keptResults(page, true));
  const expected = byKey(stored.analyses.filter(([key]) => REVIEW_VISITS.has(readAnalysisKey(key).visits)));
  expect(kept.map(([key]) => key), "the keys of the results in the store").toEqual(expected.map(([key]) => key));
  expect(kept, "the results in the store, against the stored review's").toEqual(expected);
  expect(failed, "page errors").toEqual([]);
});
