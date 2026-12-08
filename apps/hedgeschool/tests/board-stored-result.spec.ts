// The Analysis board on a position whose result the browser's store holds (Hedge School's design 21, Cyanotype's
// design 33), on both sites: the board shows the stored result, its candidates and their visits, and asks the engine
// for no search, with the engine off as with the engine on. The review page shows its stored results so too. The
// position is the end of an unfinished line, the last position that the board reads from the store
// (GameAnalysis.fromStore, passCount): the analysis counts it only where its position says that the game goes on
// (`over` false). Cyanotype's position once left `over` out there, so with the engine off its board showed "Not
// analyzed yet." on such a position (abscls-8tl1.32, fixed by abscls-2pge). The store's reads of results on the board
// come 2 s late (slowReads), and a recorder watches the board from the page's start: the board never says "Not
// analyzed yet." while it waits for them. With the engine on, the board shows the stored result once, at its own
// visits, and searches nothing. Cyanotype's results are its stored review's (STORED, which holds SPREAD_BOARD's
// position). Hedge School's are tests/fixtures/hedgefund-review.json's, of HedgeFund 0.1 Lite, which the engine's
// settings no longer offer: the test keys them to HedgeFund 0.2 Lite, the settings' default, as
// analysis-file-network.spec.ts keys results to another network (asModel). Their values do not change. The engine
// runs on the CPU. Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine's files. Run: npm
// run test:layout -- tests/board-stored-result.spec.ts --project=chromium, with BASE_URL (and CYANOTYPE_BASE_URL).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { STORES } from "../../../packages/storage/src/db.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { parseRecord as parseCyanotypeRecord } from "../../cyanotype/src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { CYANOTYPE, LITE, SPREAD_BOARD, countEngineWork, expectNoSearch, noReview, putResults, readStored,
         storeReview } from "./cyanotype-review.ts";

/** A stored result as the store holds it: its visits and its candidates, the best first. */
type Stored = { visits: number; candidates: { visits: number }[] };
/** How late the board's reads of the store's results come (in ms), and their store. */
const SLOWLY = { late: 2000, store: STORES.analysis };

const FIXTURE = JSON.parse(readFileSync(new URL("fixtures/hedgefund-review.json", import.meta.url), "utf8")) as
  { record: string; review: { model: string }; analyses: [string, unknown][] };
const LOCK = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; sha256: string }[] };
/** HedgeFund 0.2 Lite, the network that the engine's settings offer first. */
const LITE_02 = LOCK.artifacts.find(a => a.kind === "model" && a.id === "b10c128-s89066368-d17827487")!;
/** Hedge School's stored results, keyed to HedgeFund 0.2 Lite. */
const HS_RESULTS = FIXTURE.analyses.map(([key, value]): [string, unknown] =>
  [key.replace(`|${FIXTURE.review.model}|`, `|${LITE_02.sha256}|`), value]);
/** Hedge School's board: the stored game's first 30 moves, a line whose game goes on. */
const HS_LINE = parseRecord(FIXTURE.record).moves.slice(0, 30);

/** The stored result of the position after `moves`, among `results`. */
function storedAt(results: [string, unknown][], moves: string): Stored {
  const found = results.find(([key]) => readAnalysisKey(key).moves === moves);
  if (!found) throw new Error(`no stored result after ${moves}`);
  return found[1] as Stored;
}

/** Makes the board's reads of the store's results come `late` ms late (a readonly transaction of the store `store` on
 *  /analysis: db.ts resolves its reads at the transaction's complete event), and records whether the board's view says
 *  "Not analyzed yet." at any moment from the page's start. */
function slowReads({ late, store }: { late: number; store: string }) {
  const w = window as unknown as { slowReads: number; saidNotAnalyzed: boolean };
  w.slowReads = 0;
  w.saidNotAnalyzed = false;
  const complete = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
  Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
    configurable: true,
    get() { return complete.get!.call(this); },
    set(this: IDBTransaction, handler: ((e: Event) => void) | null) {
      const slow = handler && location.pathname === "/analysis" && this.mode === "readonly" &&
        this.objectStoreNames.contains(store);
      if (slow) w.slowReads++;
      complete.set!.call(this, slow ? (e: Event) => setTimeout(() => handler(e), late) : handler);
    },
  });
  const check = () => {
    if (document.querySelector("main.review")?.textContent?.includes("Not analyzed yet")) w.saidNotAnalyzed = true;
  };
  new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
}

/** Checks that the board shows the stored result `stored`: the position's search line gives its visits, the
 *  candidates' table has one row for each stored candidate, the best one's visits first, and the board never said
 *  "Not analyzed yet." while the store's reads came late. Then that the page asked the engine for no search. */
async function showsStored(page: Page, stored: Stored) {
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  const line = page.getByRole("progressbar", { name: "This position's search" }).locator("..");
  await expect(line).toContainText(`${stored.visits.toLocaleString("en-US")} visits`, { timeout: 60_000 });
  const rows = page.locator("table").filter({ hasText: "Visits" }).first().locator("tr")
    .filter({ has: page.locator("[data-name]") });
  await expect(rows.first()).toContainText(String(stored.candidates[0].visits));
  await page.waitForTimeout(2000); // a search of the position, or a second result, would come meanwhile
  await expect(rows).toHaveCount(stored.candidates.length);
  await expect(line).toContainText(`${stored.visits.toLocaleString("en-US")} visits`);
  await expect(page.locator("main.review")).not.toContainText("Not analyzed yet");
  const seen = await page.evaluate(() => {
    const w = window as unknown as { slowReads: number; saidNotAnalyzed: boolean };
    return { slowReads: w.slowReads, saidNotAnalyzed: w.saidNotAnalyzed };
  });
  expect(seen.slowReads, "the board's reads of the store that came late").toBeGreaterThan(0);
  expect(seen.saidNotAnalyzed, "the board said \"Not analyzed yet.\" while it read the store").toBe(false);
  await expectNoSearch(page);
}

for (const on of [false, true]) {
  const engine = on ? "on" : "off";

  test(`Cyanotype's board shows a stored result with the engine ${engine}`, async ({ page }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    await storeReview(page, {}, { on });
    await page.addInitScript(slowReads, SLOWLY);
    await page.goto(new URL(SPREAD_BOARD, CYANOTYPE).href);
    const address = new URLSearchParams(SPREAD_BOARD.split("#")[1]);
    const line = parseCyanotypeRecord(address.get("record")!).moves, at = Number(address.get("at"));
    expect(at, "SPREAD_BOARD opens at its line's end").toBe(line.length);
    await showsStored(page, storedAt(readStored().analyses, line.join(" ")));
  });

  test(`Hedge School's board shows a stored result with the engine ${engine}`, async ({ page, baseURL }) => {
    await page.addInitScript(countEngineWork);
    await page.goto(new URL("/about", baseURL).href);
    await page.evaluate(settings => {
      for (const [k, v] of Object.entries(settings)) localStorage.setItem(k, JSON.stringify(v));
    }, { [CONSENT_KEY]: { games: "denied" }, [ENGINE_KEY]: { ...LITE, on, network: LITE_02.id } });
    await putResults(page, HS_RESULTS);
    await page.addInitScript(slowReads, SLOWLY);
    await page.goto(new URL(boardLink("", boardOfLine(HS_LINE), HS_LINE.length), baseURL).href);
    await showsStored(page, storedAt(HS_RESULTS, HS_LINE.join(" ")));
  });
}
