// Mistak's analysis files and their network (its design 34, "The review"; Hedge School's design 21, item 11), as
// analysis-file-network.spec.ts checks them on Hedge School and Cyanotype, on Mistak's preview (MISTAK_BASE_URL). The
// Review tab sends an analysis file to the Analysis board (ReviewHome.svelte), and asks first, as the board does, when
// the file's network is not the site's (ChooseNetwork). Mistak ships one network, as Cyanotype does: so no file holds two
// of its networks, and the cases are a file of its network and a file of a network that it does not have. The files hold
// the stored review's test game (mistak-review.ts) and its results:
// - a file of Mistak's network, from the Review tab: the board shows its results with no search, and keeps the file's
//   network after a reload;
// - a file of a network that Mistak does not have, from the Review tab: Cancel keeps the tab and none of the file's
//   results, and the site's network opens the file's board;
// - the same file on the Analysis board: Cancel keeps the board, and a removal of earlier results in another tab
//   (Hedge School's design 20) takes nothing of the board's;
// - a removal in another tab between a file's load and the board's start takes none of the file's results.
// The engine is off, or on at the stored review's depth on the CPU where a case checks that nothing searches. The
// cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-analysis-file.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { EARLIER_MARK, engineFiles, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { boardOfRecord } from "../../mistak/src/lib/game/board.ts";
import { parseRecord } from "../../mistak/src/lib/game/record.ts";
import { ENGINE_KEY } from "../../mistak/src/lib/site.ts";
import { keptResults, putResults } from "./cyanotype-review.ts";
import { fileInput } from "./review-file.ts";
import { MISTAK, NO_MISTAK, atMistak, countEngineWork, expectNoSearch, keepEngineOff, readMistakReview }
  from "./mistak-review.ts";

const STORED = readMistakReview();
/** Mistak's engine lock: its one network, and its engine files, which the removal's mark names (cache.ts). */
const LOCK = JSON.parse(readFileSync(new URL("../../mistak/engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; sha256: string; displayName?: string }[] };
const NETWORK = LOCK.artifacts.find(a => a.kind === "model")!;
/** The network's name, as the site gives it: its release's name, else its id (engineSettings.ts, networkName). */
const NAME = NETWORK.displayName ?? NETWORK.id;
/** The stored review's search, which every result's key names. */
const SEARCH = readAnalysisKey(STORED.analyses[0][0]).search;
/** A network file that no lock ships: the results' keys of a network that Mistak does not have name it. */
const GONE = "ab".repeat(32);
/** The engine on at the stored review's depth (512 visits a position), on the CPU, with Mistak's network. */
const AT_REVIEW = { on: true, review: "lite", visits: 512, gpu: "off", network: NETWORK.id };

/** The test game's board: its line from its start, at its komi. */
const BOARD = boardOfRecord(parseRecord(STORED.record));

/** An analysis file of Mistak's format, as the board's Load and the Review tab take it: the test game's board, the
 *  results `analyses`, and the engine field `engine` when given (a file written before the field has none). */
function analysisFile(analyses: [string, unknown][], engine?: object) {
  const file = { format: "mistak-analysis", version: ANALYSIS_FILE_VERSION, exported: "", site: "x",
                 ...(engine ? { engine } : {}), board: BOARD, analyses };
  return { name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}
/** The file of Mistak's network: the stored review's results, with no engine field, so that their keys give it. */
const OWN_FILE = analysisFile(STORED.analyses);
/** The file of the network "Takumi 0.0", which Mistak does not have: the stored review's results as its. */
const GONE_FILE = analysisFile(
  STORED.analyses.map(([key, value]): [string, unknown] => [key.replace(`|${NETWORK.sha256}|`, `|${GONE}|`), value]),
  { network: "takumi-gone", networkName: "Takumi 0.0", model: GONE, search: SEARCH });
/** The question for GONE_FILE (@abstractclass/analysis/files.ts, networkQuestion). */
const GONE_TEXT = "The results in this analysis file are from Takumi 0.0, a network that Mistak does not have now. The " +
  "board cannot show these results. Choose a network to search the file's positions again, or cancel to keep your board.";

const goneDialog = (page: Page) => page.getByRole("dialog", { name: "The file's network is not available" });
/** The moves in the board's move list. */
const moves = (page: Page) => page.locator("button.mv[data-path]");
/** The Review tab, once it has opened (ReviewHome.svelte, `data-ready`). */
async function reviewTab(page: Page) {
  await page.goto(atMistak("/review"));
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
}
/** Waits until the Analysis board shows its view, no longer its skeleton. */
const boardShows = (page: Page, timeout = 90_000) =>
  expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout });
/** Checks that the board shows its position's result from the store and asks the engine for no search: the engine has
 *  its network, the position's candidates show, and the count saw no search a moment later. */
async function resultsWithNoSearch(page: Page) {
  await boardShows(page);
  const line = page.getByRole("progressbar", { name: "This position's search" }).locator("..");
  await expect(line).toContainText("visits", { timeout: 180_000 }); // the engine's network is loaded
  await expect(page.locator("table").filter({ hasText: "Visits" }).first().locator("[data-name]").first()).toBeAttached();
  await page.waitForTimeout(2000); // a search of the position would start meanwhile
  await expectNoSearch(page);
}
/** Opens the engine settings: their panel. */
async function settingsPanel(page: Page) {
  const button = page.getByRole("button", { name: "Engine settings" }), panel = page.getByRole("region", { name: "Engine settings" });
  if (!(await panel.isVisible())) await button.click();
  await expect(panel).toBeVisible();
  return panel;
}
/** The panel's note of a board that keeps its own network, `name`. */
const note = (name: string) => `This board came from an analysis file. It keeps its own network, ${name}. At first this is ` +
  "the file's network, so that the file's results show at once. A network chosen here applies to this board only.";
/** Keeps the engine on at the stored review's depth, once, from the About page, so that a board's own network stays
 *  after a reload. Each page that opens next counts what it asks of the engine's workers (expectNoSearch). */
async function engineAtReview(page: Page) {
  await countEngineWork(page);
  await page.goto(atMistak("/about"));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [ENGINE_KEY, JSON.stringify(AT_REVIEW)] as const);
}
/** The results in the browser's store whose keys name a network that Mistak does not have. */
const goneResults = async (page: Page) => (await keptResults(page)).filter(([key]) => key.includes(GONE));

/** Runs the removal of earlier results (Hedge School's design 20) in another tab of the browser of `page`: the
 *  removal's mark cleared, as a change of what the games need clears it, then a start of the site, until the mark
 *  names Mistak's engine files again. Answers the keys of the results in the store after it. */
async function removeInAnotherTab(page: Page): Promise<string[]> {
  const other = await page.context().newPage();
  await other.addInitScript(mark => localStorage.removeItem(mark), EARLIER_MARK);
  await other.goto(atMistak("/about"));
  await expect.poll(() => other.evaluate(mark => localStorage.getItem(mark), EARLIER_MARK), { timeout: 60_000 })
    .toBe(engineFiles(LOCK));
  const kept = (await keptResults(other)).map(([key]) => key);
  await other.close();
  return kept;
}

test.beforeEach(async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await page.setViewportSize({ width: 1376, height: 900 });
});

test("a file of Mistak's network, from the Review tab, shows its results on the board with no search, and a reload keeps the board's network", async ({ page }) => {
  await engineAtReview(page);
  await reviewTab(page);
  await fileInput(page).setInputFiles(OWN_FILE);
  await page.waitForURL(/\/analysis#/, { timeout: 60_000 });
  await resultsWithNoSearch(page);
  await expect(moves(page)).toHaveCount(BOARD.main.length);
  await expect(await settingsPanel(page)).toContainText(note(NAME));
  await page.reload();
  await resultsWithNoSearch(page);
  await expect(await settingsPanel(page)).toContainText(note(NAME));
});

test("a file of a network that Mistak does not have, from the Review tab, asks first: Cancel keeps the tab and none of its results", async ({ page }) => {
  await keepEngineOff(page);
  await reviewTab(page);
  await fileInput(page).setInputFiles(GONE_FILE);
  const dialog = goneDialog(page);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await expect(dialog).toContainText(GONE_TEXT);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await goneResults(page)).toEqual([]);
  // The file again, and the site's network: the board opens the file's lines with it
  await fileInput(page).setInputFiles(GONE_FILE);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await dialog.getByRole("button", { name: `Use ${NAME}`, exact: true }).click();
  await page.waitForURL(/\/analysis#/, { timeout: 60_000 });
  await expect(moves(page)).toHaveCount(BOARD.main.length, { timeout: 90_000 });
  await expect(await settingsPanel(page)).toContainText(note(NAME));
});

test("on the Analysis board, a file of a network that Mistak does not have asks first, Cancel keeps the board, and a removal in another tab takes nothing of the board's", async ({ page }) => {
  await keepEngineOff(page);
  // A board of the test game's first three moves, and its results in the store: the stored review's
  const three = BOARD.main.slice(0, 3);
  await page.goto(atMistak("/analysis#" + new URLSearchParams({ record: '[Size "5"]\n[Komi "2"]\n\n1. a1 e5\n2. c3 *\n' })));
  await expect(moves(page)).toHaveCount(three.length, { timeout: 180_000 });
  await putResults(page, STORED.analyses);
  await fileInput(page).setInputFiles(GONE_FILE);
  const dialog = goneDialog(page);
  await expect(dialog).toBeVisible({ timeout: 60_000 });
  await expect(dialog).toContainText(GONE_TEXT);
  await expect(dialog.getByRole("button", { name: `Use ${NAME}`, exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(moves(page)).toHaveCount(three.length);
  expect(await goneResults(page)).toEqual([]);
  // A removal in another tab takes nothing of the board's: its results stay, and the board opens again as it was
  const kept = await removeInAnotherTab(page);
  expect(kept).toEqual(expect.arrayContaining(STORED.analyses.map(([key]) => key)));
  expect(kept.filter(key => key.includes(GONE))).toEqual([]);
  await page.reload();
  await expect(moves(page)).toHaveCount(three.length, { timeout: 180_000 });
});

test("a removal of earlier results in another tab, between a file's load and the board's start, takes none of the file's results", async ({ page }) => {
  await engineAtReview(page);
  await page.goto(atMistak("/analysis"));
  await boardShows(page, 180_000); // the page's first load in the browser
  // An earlier engine's results that no game reads: the removal takes them
  const earlier = STORED.analyses.slice(0, 10).map(([key, value]): [string, unknown] =>
    [key.replace(`|${SEARCH}|`, "|0e000001|"), value]);
  await putResults(page, earlier);
  // The page's next load, after the file's results are in the store, waits while the removal runs in another tab
  let release!: () => void;
  const released = new Promise<void>(r => { release = r; });
  const held = new Promise<void>(waits => void page.route(url => url.pathname === "/analysis",
    async route => { waits(); await released; await route.continue(); }, { times: 1 }));
  await fileInput(page).setInputFiles(OWN_FILE);
  await held;
  const kept = await removeInAnotherTab(page);
  expect(kept).toEqual(expect.arrayContaining(STORED.analyses.map(([key]) => key)));
  expect(kept.filter(key => earlier.some(([k]) => k === key))).toEqual([]);
  // The board starts: the file's results, with no search, and the file's network
  const load = page.waitForEvent("load", { timeout: 60_000 });
  release();
  await load;
  await resultsWithNoSearch(page);
  await expect(await settingsPanel(page)).toContainText(note(NAME));
});
