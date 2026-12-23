// The engine's panel while the network loads (design 06, item 7): the engine header's line says "Loading the engine's
// network…" in the place of the visits, on the review and on the Analysis board, and the visits come back once the
// network is loaded. The test holds the network's files until it has read the header. The layout test's game
// (tests/fixtures/hedgefund-review.json, with its results), with the engine off, so that nothing searches.
// Cyanotype and Mistak show the same line (packages/review), and each has the same case here, on its stored review
// (cyanotype-review.ts, mistak-review.ts), when CYANOTYPE_BASE_URL or MISTAK_BASE_URL gives its preview with the
// engine's files.
import { test, expect } from "./page-log.ts";
import { CYANOTYPE, expectNoSearch, loadStoredFile, noReview } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, atMistak, expectNoSearch as expectNoMistakSearch, openMistakReview }
  from "./mistak-review.ts";
import { loadReviewFile } from "./review-file.ts";
import { NETWORK_WORDS, headerLine, holdNetworks } from "./network-hold.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";

test("the engine header says that the network loads, on the review and on the Analysis board", async ({ page }) => {
  let release = await holdNetworks(page);
  await page.goto("/review");
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ on: false })), ENGINE_KEY);
  // The file's load stores the game with every step's results and names it in the address. The Review tab then reloads
  // to review it (src/routes/review/+page.svelte, otherGame), from the browser's store.
  await loadReviewFile(page, FIXTURE);
  let line = await headerLine(page);
  await expect(line).toContainText(NETWORK_WORDS);
  await expect(line).not.toContainText("visits");
  release();
  await expect(line).toContainText("visits", { timeout: 120_000 });

  // The board is a new document, which fetches the network again (client.ts, checkedFiles).
  release = await holdNetworks(page);
  await page.goto("/analysis");
  line = await headerLine(page);
  await expect(line).toContainText(NETWORK_WORDS);
  release();
  await expect(line).not.toContainText(NETWORK_WORDS, { timeout: 120_000 });
});

/** A network's file on Cyanotype and on Mistak, by a wider pattern than holdNetworks': any address of the engine's
 *  files with "model". */
const NETWORK_FILE = /\/engine\/.*model/;

/** The two sites' cases: why a case cannot run here ("" when it can), how it opens the stored review, the Analysis
 *  board's address, and the site's check that the page asked the engine for no search. */
const SITES = [
  { site: "Cyanotype", skips: noReview, open: loadStoredFile, board: () => new URL("/analysis", CYANOTYPE).href,
    noSearch: expectNoSearch },
  { site: "Mistak", skips: async () => (MISTAK ? "" : NO_MISTAK), open: openMistakReview,
    board: () => atMistak("/analysis"), noSearch: expectNoMistakSearch },
];
for (const { site, skips, open, board, noSearch } of SITES) {
  test(`${site}'s engine header says that the network loads, on the review and on the Analysis board`, async ({ page }) => {
    const skip = await skips(page);
    test.skip(!!skip, skip);
    // The words show for a moment without a hold too. So the case also fails when the page asked for no network, or
    // when the hold let a network's file pass: this route, added before the hold, gets only what the hold does not
    // match.
    const asked: string[] = [], passed: string[] = [];
    page.on("request", r => { if (NETWORK_FILE.test(r.url())) asked.push(r.url()); });
    await page.route(NETWORK_FILE, route => { passed.push(route.request().url()); return route.continue(); });
    const expectHeld = () => {
      expect(asked.splice(0).length, "the network's files that the page asked for").toBeGreaterThan(0);
      expect(passed, "the network's files that the hold let pass").toEqual([]);
    };

    let release = await holdNetworks(page);
    await open(page);
    let line = await headerLine(page);
    await expect(line).toContainText(NETWORK_WORDS);
    await expect(line).not.toContainText("visits");
    release();
    await expect(line).toContainText("visits", { timeout: 120_000 });
    await noSearch(page);
    expectHeld();

    // The board is a new document, which fetches the network again.
    release = await holdNetworks(page);
    await page.goto(board());
    line = await headerLine(page);
    await expect(line).toContainText(NETWORK_WORDS);
    release();
    await expect(line).not.toContainText(NETWORK_WORDS, { timeout: 120_000 });
    await noSearch(page);
    expectHeld();
  });
}
