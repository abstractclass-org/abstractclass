// The Analysis board on a position whose result the browser's store holds (Hedge School's design 21, Cyanotype's
// design 33, Mistak's design 34), on the three sites. The board shows the stored result: its candidates and their
// visits. It asks the engine for no search. This holds with the engine off and with the engine on, as on the review
// page.
//
// The position is the end of an unfinished line. That is the last position that the board reads from the store
// (GameAnalysis.fromStore, passCount). The analysis counts it only where its position says that the game goes on
// (`over` false). Cyanotype's position once left `over` out there. So with the engine off, its board showed "Not
// analyzed yet." on such a position (abscls-8tl1.32, fixed by abscls-2pge). Mistak's position gives `over` at every
// position (apps/mistak/src/lib/review/tak.ts, positionOf): its cases fail when it gives `over` only where the game
// ends (abscls-8tl1.128).
//
// The board's reads of results from the store come 2 s late (slowReads). A recorder watches the board from the
// page's start: the board must never say "Not analyzed yet." while it waits for them. With the engine on, the board
// must show the stored result once, at its own visits, and search nothing.
//
// Cyanotype's results are its stored review's (STORED, which holds SPREAD_BOARD's position). Hedge School's are
// tests/fixtures/hedgefund-review.json's, of HedgeFund 0.1 Lite. The engine's settings no longer offer that network,
// so the test keys the results to HedgeFund 0.2 Lite, the settings' default. analysis-file-network.spec.ts keys
// results to another network so too (asModel). The values do not change. Mistak's are its stored review's
// (tests/fixtures/mistak-review.json). Its board opens at the end of the review's test game, a position where the game
// goes on. The store holds that position's result at two depths: the case takes the one at the review's visits, which
// the engine's settings name. The engine runs on the CPU. Cyanotype's cases run when CYANOTYPE_BASE_URL gives its
// preview with the engine's files, and Mistak's when MISTAK_BASE_URL gives its preview.
//
// An analysis file loaded in the Review tab opens the board with no new load of the page. The board must then show the
// file's results at the positions that the tab has looked at before (cache.ts, cachePutFile). The case runs on Hedge
// School alone, as the sites share the tab and the cache.
//
// Run, with BASE_URL (and CYANOTYPE_BASE_URL, MISTAK_BASE_URL):
//   npm run test:layout -- tests/board-stored-result.spec.ts --project=chromium
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { analysisKey, keyMoves, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { STORES } from "../../../packages/storage/src/db.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { parseRecord as parseCyanotypeRecord } from "../../cyanotype/src/lib/game/record.ts";
import { boardLink as mistakBoardLink, boardOfRecord } from "../../mistak/src/lib/game/board.ts";
import { parseRecord as parseMistakRecord, startOf } from "../../mistak/src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { CYANOTYPE, LITE, SPREAD_BOARD, countEngineWork, expectNoSearch, noReview, putResults, readStored,
         storeReview } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { MISTAK, NO_MISTAK, atMistak, checkStored, engineAtReview, keepEngineAt, readMistakReview }
  from "./mistak-review.ts";
import { fileInput } from "./review-file.ts";

/** A stored result as the store holds it: its visits and its candidates, the best first. */
type Stored = { visits: number; candidates: { visits: number }[] };
/** What slowReads records in the page (as `seen`): how many of the board's reads of the store it made late, and
 *  whether the board's view said "Not analyzed yet." at any moment from the page's start. */
type Seen = { lateReads: number; saidNotAnalyzed: boolean };
/** How late the board's reads of the store's results come (in ms), and their store. */
const SLOW_READS = { late: 2000, store: STORES.analysis };

const FIXTURE = JSON.parse(readFileSync(new URL("fixtures/hedgefund-review.json", import.meta.url), "utf8")) as
  { record: string; review: { model: string }; analyses: [string, unknown][] };
const LOCK = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; displayName?: string; sha256: string }[] };
/** HedgeFund 0.2 Lite, the network that the engine's settings offer first. */
const LITE_02 = LOCK.artifacts.find(a => a.kind === "model" && a.displayName === "HedgeFund 0.2 Lite")!;
/** Hedge School's stored results, keyed to HedgeFund 0.2 Lite. */
const HS_RESULTS = FIXTURE.analyses.map(([key, value]): [string, unknown] =>
  [key.replace(`|${FIXTURE.review.model}|`, `|${LITE_02.sha256}|`), value]);
/** Hedge School's board: the stored game's first 30 moves, a line whose game goes on. */
const HS_LINE = parseRecord(FIXTURE.record).moves.slice(0, 30);
/** Cyanotype's board (SPREAD_BOARD): its address, and its line. */
const SPREAD = new URLSearchParams(SPREAD_BOARD.split("#")[1]);
const SPREAD_LINE = parseCyanotypeRecord(SPREAD.get("record")!).moves;
/** Mistak's stored review, and its test game: a line from the 5x5 board's start, at its komi, whose game goes on. */
const MISTAK_STORED = readMistakReview();
const MISTAK_GAME = parseMistakRecord(MISTAK_STORED.record);

/** The stored result of the position after `moves` (its key's moves), among `results`, at `visits` when given. */
function storedAt(results: [string, unknown][], moves: string, visits?: number): Stored {
  const found = results.find(([key]) => {
    const k = readAnalysisKey(key);
    return k.moves === moves && (visits === undefined || k.visits === visits);
  });
  if (!found) throw new Error(`no stored result after ${moves}${visits === undefined ? "" : ` at ${visits} visits`}`);
  return found[1] as Stored;
}

/** Makes the board's reads of the store's results come `late` ms late (a readonly transaction of the store `store` on
 *  /analysis: db.ts resolves its reads at the transaction's complete event), and records what it sees (Seen). */
function slowReads({ late, store }: { late: number; store: string }) {
  const seen: Seen = { lateReads: 0, saidNotAnalyzed: false };
  (window as unknown as { seen: Seen }).seen = seen;
  const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
  Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
    configurable: true,
    get() { return complete.get!.call(this); },
    set(this: IDBTransaction, handler: ((e: Event) => void) | null) {
      const slow = handler && location.pathname === "/analysis" && this.mode === "readonly" &&
        this.objectStoreNames.contains(store);
      if (slow) seen.lateReads++;
      complete.set!.call(this, slow ? (e: Event) => setTimeout(() => handler(e), late) : handler);
    },
  });
  const recorder = new MutationObserver(() => {
    if (!document.querySelector("main.review")?.textContent?.includes("Not analyzed yet")) return;
    seen.saidNotAnalyzed = true;
    recorder.disconnect();
  });
  recorder.observe(document, { childList: true, subtree: true, characterData: true });
}

/** Checks that the board shows the stored result `stored`: the position's search line gives its visits, the
 *  candidates' table has one row for each stored candidate, the best one's visits first, and the board never said
 *  "Not analyzed yet." while the store's reads came late. Then that the page asked the engine for no search. */
async function showsStored(page: Page, stored: Stored) {
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  const line = page.getByRole("progressbar", { name: "This position's search" }).locator("..");
  const visits = `${stored.visits.toLocaleString("en-US")} visits`;
  await expect(line).toContainText(visits, { timeout: 60_000 });
  const rows = page.locator("table").filter({ hasText: "Visits" }).first().locator("tr")
    .filter({ has: page.locator("[data-name]") });
  await expect(rows.first()).toContainText(String(stored.candidates[0].visits));
  await page.waitForTimeout(2000); // a search of the position, or a second result, would come meanwhile
  await expect(rows).toHaveCount(stored.candidates.length);
  await expect(line).toContainText(visits);
  const seen = await page.evaluate(() => (window as unknown as { seen: Seen }).seen);
  expect(seen.lateReads, "the board's reads of the store that came late").toBeGreaterThan(0);
  expect(seen.saidNotAnalyzed, "the board said \"Not analyzed yet.\" while it read the store").toBe(false);
  await expectNoSearch(page);
}

for (const on of [false, true]) {
  const engine = on ? "on" : "off";

  test(`Cyanotype's board shows a stored result with the engine ${engine}`, async ({ page }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    expect(Number(SPREAD.get("at")), "SPREAD_BOARD opens at its line's end").toBe(SPREAD_LINE.length);
    await storeReview(page, {}, { on });
    await page.addInitScript(slowReads, SLOW_READS);
    await page.goto(new URL(SPREAD_BOARD, CYANOTYPE).href);
    await showsStored(page, storedAt(readStored().analyses, SPREAD_LINE.join(" ")));
  });

  test(`Hedge School's board shows a stored result with the engine ${engine}`, async ({ page, baseURL }) => {
    await page.addInitScript(countEngineWork);
    await keepBefore(page, CONSENT_KEY, { games: "denied" });
    await keepBefore(page, ENGINE_KEY, { ...LITE, on, network: LITE_02.id });
    await page.goto(new URL("/about", baseURL).href);
    await putResults(page, HS_RESULTS);
    await page.addInitScript(slowReads, SLOW_READS);
    await page.goto(new URL(boardLink("", boardOfLine(HS_LINE), HS_LINE.length), baseURL).href);
    await showsStored(page, storedAt(HS_RESULTS, HS_LINE.join(" ")));
  });

  test(`Mistak's board shows a stored result with the engine ${engine}`, async ({ page }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await checkStored(page);
    const { review } = MISTAK_STORED, line = MISTAK_GAME.moves;
    await keepEngineAt(page, engineAtReview(on));
    await page.goto(atMistak("/about"));
    await putResults(page, MISTAK_STORED.analyses);
    await page.addInitScript(slowReads, SLOW_READS);
    await page.goto(atMistak(mistakBoardLink("", boardOfRecord(MISTAK_GAME), line.length)));
    const moves = keyMoves(startOf(MISTAK_GAME.tags), line, MISTAK_GAME.komi).join(" ");
    await showsStored(page, storedAt(MISTAK_STORED.analyses, moves, review.visits));
  });
}

test("a file loaded in the Review tab shows its results at the positions that the tab has looked at", async ({ page }) => {
  const last = HS_LINE.join(" "), before = HS_LINE.slice(0, -1).join(" ");
  /** The stored result after `moves`, as one of `visits` visits: its key, and its value. */
  const at = (moves: string, visits: number): [string, unknown] => {
    const [key, value] = HS_RESULTS.find(([k]) => readAnalysisKey(k).moves === moves)!;
    const { search, model } = readAnalysisKey(key);
    return [analysisKey(search, model, [moves], visits), { ...(value as Stored), visits }];
  };
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { ...LITE, on: false, network: LITE_02.id });
  await page.goto("/about");
  await putResults(page, [at(before, 256)]);

  // The board reads its line from the store: no result at its last position, and 256 visits at the one before
  const line = page.getByRole("progressbar", { name: "This position's search" }).locator("..");
  await page.goto(boardLink("", boardOfLine(HS_LINE), HS_LINE.length));
  await expect(page.getByText("Not analyzed yet.")).toBeVisible({ timeout: 120_000 });
  await page.keyboard.press("ArrowLeft");
  await expect(line).toContainText("256 visits");
  await page.evaluate(() => { (window as unknown as { sameTab: boolean }).sameTab = true; });

  await page.getByRole("link", { name: "Review", exact: true }).first().click();
  const file = { format: "hedge-school-analysis", version: ANALYSIS_FILE_VERSION, exported: "", site: "x",
                 board: boardOfLine(HS_LINE), analyses: [at(last, 512), at(before, 1024)] };
  await fileInput(page).and(page.locator("[data-ready]")).setInputFiles(
    { name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await page.getByRole("button", { name: "Replace it" }).click({ timeout: 120_000 }); // the tab's board is kept
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  await page.keyboard.press("End"); // the file's board opens at its start
  await expect(line).toContainText("512 visits");
  await page.keyboard.press("ArrowLeft");
  await expect(line).toContainText("1,024 visits");
  // The page did not load again meanwhile: a new load reads the store anew, and checks nothing here
  expect(await page.evaluate(() => (window as unknown as { sameTab?: boolean }).sameTab)).toBe(true);
});
