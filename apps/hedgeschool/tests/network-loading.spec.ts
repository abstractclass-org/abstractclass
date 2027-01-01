// The engine's panel while the network loads (design 06, item 7): the engine header's line says "Loading the engine's
// network…" in the place of the visits, on the review and on the Analysis board, and the visits come back once the
// network is loaded. The test holds the network's files until it has read the header. The layout test's game
// (tests/fixtures/hedgefund-review.json, with its results), with the engine off, so that nothing searches.
// Cyanotype and Mistak show the same line (packages/review), and each has the same case here, on its stored review
// (cyanotype-review.ts, mistak-review.ts), when CYANOTYPE_BASE_URL or MISTAK_BASE_URL gives its preview with the
// engine's files. One case has the engine on, on the CPU: a move that may be Great, with kept results, says
// "Evaluating…" while the network loads, and gets its label once the search that a Great needs ends (design 10, item 7).
import { readFileSync } from "node:fs";
import { test, expect } from "./page-log.ts";
import { CYANOTYPE, LITE, expectNoSearch, loadStoredFile, noReview } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, atMistak, expectNoSearch as expectNoMistakSearch, openMistakReview }
  from "./mistak-review.ts";
import { loadReviewFile } from "./review-file.ts";
import { NETWORK_WORDS, headerLine, holdNetworks } from "./network-hold.ts";
import { keepAll } from "./keep-before.ts";
import { asModel, network } from "./networks.ts";
import { readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { CONSENT_KEY, DISPLAY_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { putResults } from "./site-store.ts";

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

test("a move that may be Great waits for its search while the network loads", async ({ page }) => {
  // The fixture's game up to N12-Q11. The next move, N11-Q11, is the engine's first choice there, and much better than
  // the second, Q11-T10. The store has the results of these positions, but not the position after Q11-T10, which
  // confirms the Great. The values are HedgeFund 0.1 Lite's, kept as the results of the network that the page loads.
  const line = ("A10-D9 N11-Q10 K9-N11 D9-G10 D10-G9 H6-K9 H12-K9 G10-H13 G9-G10 H6-L9 L9-N12 G10-J13 H13-L14 "
                + "N12-Q11").split(" ");
  const great = [...line, "N11-Q11"].join(" "), reply = `${great} H12-L14`, second = [...line, "Q11-T10"].join(" ");
  const lite = network("HedgeFund 0.2 Lite");
  const { analyses } = JSON.parse(readFileSync(FIXTURE, "utf8")) as { analyses: [string, unknown][] };
  const results = asModel(analyses, lite.sha256).filter(([key]) => readAnalysisKey(key).moves !== second);
  expect(results.length, "the fixture has the result that the test leaves out").toBeLessThan(analyses.length);
  // The main line goes on with another move, so N11-Q11 and its reply are a variation, and both are evaluated
  const board = boardOfLine([...line, "E4-H6"]);
  board.nodes.push([great, 1, 1], [reply, 0, 1]);

  await keepAll(page, {
    [CONSENT_KEY]: { games: "denied" },
    [ENGINE_KEY]: { ...LITE, on: true, network: lite.id },
    [DISPLAY_KEY]: { judge: "edge", branchForm: "text", areaMap: { review: false, board: false } },
  });
  await page.goto("/about");
  await putResults(page, results);
  const release = await holdNetworks(page);
  await page.goto(boardLink("", board, line.length));
  await expect(await headerLine(page)).toContainText(NETWORK_WORDS);
  const move = (path: string) => page.locator(`button.mv[data-path="${path}"]`);
  // The reply has its label, so the page has read the kept results: N11-Q11 waits for its search, not for them
  await expect(move(reply)).toHaveAttribute("title", /Best|Excellent|Good/, { timeout: 60_000 });
  await expect(move(great)).toHaveAttribute("title", /Evaluating…/);
  await expect(await headerLine(page), "the network still loads").toContainText(NETWORK_WORDS);
  release();
  await expect(move(great)).toHaveAttribute("title", /Great/, { timeout: 180_000 });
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
