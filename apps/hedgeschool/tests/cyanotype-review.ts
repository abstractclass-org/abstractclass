// Cyanotype's review (its design 33) for the browser tests, on its preview (CYANOTYPE_BASE_URL): the review's test game
// (apps/cyanotype/src/lib/review/fixtures/stampduty.txt, StampDuty against itself) up to the end of turn TURNS, at
// Lite (512 visits a move): with the release engine-91ab0b7d, its first note is a Mistake at turn 12. The tests load
// the stored review of the game (STORED, cyanotype-fixture.ts), the results of a real review in the browser, and search
// nothing: the layout test's review loads it as a review file in the Review tab (reviewStoredFile), the others put its
// results in the browser's store (storeReview). A review of the whole game with the engine takes 10 to 20 minutes on
// the CI runners. So only one test reviews with the engine, on the CPU: the game's first LIVE_TURNS turns. The Tests
// workflow builds Cyanotype with the engine's files (design 33, "The engine's files"). A test skips, with a message,
// when the preview has none, and fails in CI.
import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { modelOf, moduleOf, type Manifest } from "../../../packages/engine/src/client.ts";
import { analysisKey, readAnalysisKey, readable } from "../../../packages/analysis/src/cache.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { reviewLink } from "../../cyanotype/src/lib/game/share.ts";
import { DISPLAY_KEY, ENGINE_KEY, LAST_REVIEW_KEY } from "../../cyanotype/src/lib/site.ts";
import { OTHER_STORED, STORED, TEST_GAME, TURNS, WHOLE_STORED, readStored, testRecord } from "./cyanotype-fixture.ts";
import { countEngineWork, engineWork, expectNoSearch } from "./engine-work.ts";
import { loadReviewFile, type ReviewFileInput } from "./review-file.ts";

// The stored reviews and the games' records: in a module with no Playwright import, for Cyanotype's label snapshot.
export { OTHER_STORED, STORED, TEST_GAME, TURNS, WHOLE_STORED, readStored, testRecord };
// The count of what the pages of keepSettings ask of the engine's workers.
export { countEngineWork, engineWork, expectNoSearch };

export const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
export const MOVES = 1 + 2 * (TURNS - 1); // the first turn has one move, each other turn two
/** The turns that the engine reviews live (reviewFirstTurns), and how long the test waits for the review's
 *  end. Turns 1 to 3 have 5 positions before a move, and the review searches the position after them too (the end of
 *  an unfinished game: analysis.svelte.ts, passCount), each at 32 and at 512 visits. On the owner's machine with 2
 *  threads, the review of the 5 positions before a move took 90 to 118 s, 11 to 15 percent of the whole game's 13.1
 *  minutes. The whole game took 9.6 to 20.0 minutes on the Linux runners, and probably about 22 in one run, so turns 1
 *  to 3 take about 3 minutes on a slow runner. The wait is more than three times that. */
export const LIVE_TURNS = 3, LIVE_WAIT = 10 * 60_000;
/** The key of the review's display settings in local storage (the site's DISPLAY_KEY). */
export const DISPLAY = DISPLAY_KEY;
/** The engine's settings of the review, other than `on`: Lite, and 512 visits for the position on screen, on the CPU
 *  (the GPU off, whatever the browser offers). */
export const LITE = { review: "lite", visits: 512, gpu: "off" } as const;
/** The site's database and its store of analyses. */
const STORE = [NAME, STORES.analysis] as const;
/** A record that the engine refuses: the test game's first three turns, with an x on 2@1,-5, which captures nothing. */
export const REFUSED = '[Blue "Ann"]\n[Red "Bo"]\n\n1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:0,2>2:0,3 3. 1:0,2>2:2,2 2@1,-5x *\n';
/** A record with a move that the rules refuse: its third moves a cell from 1:-1,1 again, which the first move emptied. */
export const ILLEGAL = '[Blue "Ann"]\n[Red "Bo"]\n\n1. 1:-1,1>2:0,-1 2. 1:-1,1>2:-2,1 1:-1,1>2:0,3 *\n';
/** The site's words for ILLEGAL's refused move: its number from 1, its turn, the move, and what to do. */
export const ILLEGAL_MOVE = "Move 3 (1:-1,1>2:0,3), in turn 2, is not legal in its position. Check the record from "
                            + "there.";

/** The import page's address that a tool opens on strategyjam.org, with the test game unless `record` gives another:
 *  `at` is the position that the game's page showed, when it says. */
export function toolLink(more: { tool?: string; v?: string; at?: number; record?: string } = {}): string {
  const { tool = "bookmarklet", v = String(BOOKMARK_VERSION), at, record = testRecord() } = more;
  return new URL("/import#" + new URLSearchParams({ tool, v, site: "strategyjam.org", ...(at === undefined ? {} : { at: String(at) }), record }),
                 CYANOTYPE).href;
}

/** Another site's link to the import page, with these parameters after the `#`: `record`, `save`, `from`. */
export const siteLink = (params: Record<string, string>) =>
  new URL(`/import#${new URLSearchParams(params)}`, CYANOTYPE).href;

/** Waits until the import page has kept the test game and its review has opened by the game's id, and answers the id.
 *  The review's address comes first. Then the page loads, reads that game and keeps its id as the last review. */
export async function reviewOpened(page: Page): Promise<string> {
  await page.waitForURL(url => url.pathname === "/review" && url.hash.startsWith(`#game=review-${MOVES}-`),
                        { timeout: 120_000 });
  const id = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("game")!;
  await page.waitForFunction(([key, game]) => localStorage.getItem(key) === game, [LAST_REVIEW_KEY, id] as const,
                             { timeout: 60_000, polling: 100 });
  return id;
}

/** The Analysis board on a position of more views: the practice bot's test position
 *  (apps/cyanotype/src/lib/practice/bot.engine.test.ts), Blue to move, whose legal placements need two views of the
 *  engine. */
export const SPREAD_BOARD = "/analysis#record=" + encodeURIComponent("1. 1@-13,-1 2. 1:0,0>2:-2,1 2@1,-3 3. 1@-16,-1 1@-19,-1 " +
  "4. 1:0,1>2:2,-1 2@-1,-4 5. 1@-22,-1 1@-25,-1 6. 2@-5,-4 2@-7,0 7. 1@-28,-1 1@-31,-1 8. 2@-3,0 2@-8,-5 9. 1@-34,-1 " +
  "1@-37,-1 10. 2@-12,-5 2@-12,2 11. 1@-40,-1 1@-43,-1 12. 2@-15,1 2@-19,2 13. 1@-46,-1 1@-49,-1 14. 1@-13,-2 2@-23,2 " +
  "15. 1@-52,-1 1@-55,-1 16. 2@-27,2 2@-30,1 17. 1@-58,-1 1@-61,-1 18. 1:-2,2>2:0,2 2@-35,2 19. 1@-64,-1 *") + "&at=36";

/** The address of a shared review of the test game (`#packed=`), as Share gives it. It holds no engine results, and it
 *  names a network and an engine that the site lacks, so the review uses the browser's. */
export const sharedReview = () =>
  reviewLink("", parseRecord(testRecord()), [], { module: "00000000", model: "00000000", visits: 512 });

/** Why the tests cannot run here, or "" when they can: no preview, or a preview with no engine files. In CI, a preview
 *  with no engine files is an error, not a reason to skip: the Tests workflow builds Cyanotype with them. */
export async function noReview(page: Page): Promise<string> {
  if (!CYANOTYPE) return "CYANOTYPE_BASE_URL gives no Cyanotype preview";
  const manifest = await page.request.get(new URL("/engine/manifest.json", CYANOTYPE).href).then(r => r.json()).catch(() => null);
  if (manifest?.artifacts?.some((a: { kind: string }) => a.kind === "model")) return "";
  const why = "Cyanotype's preview has no engine files: run `npm run engine` in apps/cyanotype before its build";
  if (process.env.CI) throw new Error(why);
  return why;
}

/** Keeps the engine's settings `engine` and the display settings `display` in the page's local storage, on /about.
 *  Each page that opens next in `counted` counts what it asks of the engine's workers (engineWork): `page`, or its
 *  browser context, for a page that opens in a new tab. */
export async function keepSettings(page: Page, engine: object, display: object,
                                   counted: Page | BrowserContext = page) {
  await counted.addInitScript(countEngineWork);
  await page.goto(new URL("/about", CYANOTYPE).href);
  await page.evaluate(([e, d, settings, shown]) => {
    localStorage.setItem(e, JSON.stringify(settings));
    localStorage.setItem(d, JSON.stringify(shown));
  }, [ENGINE_KEY, DISPLAY_KEY, engine, display] as const);
}

/** Reviews the test game up to the end of turn `turns` (TURNS by default, Infinity: the whole game) in `page` from
 *  stored results (storeReview: STORED's, or `results`), with the display settings `display` and the engine off, or on
 *  at Lite with `on`, and waits for the review's end. */
export async function reviewTestGame(page: Page, display: object = {},
                                     { on = false, turns = TURNS, results }:
                                       { on?: boolean; turns?: number; results?: StoredResults } = {}) {
  await storeReview(page, display, { on, results });
  await openReview(page, turns, 120_000);
}

/** Reviews the test game in `page` from a review file (`file`, the stored review by default), which the Review tab's
 *  "Load a review file" loads (ReviewTab.svelte), with the engine off and the display settings `display`, and waits
 *  for the review's end. The page keeps the game with its mark, its network and its depth (game/reviewFile.ts), and
 *  puts the file's results in the browser's store. Then it names the game in its address, and reviews it from the
 *  store. */
export async function reviewStoredFile(page: Page, file: ReviewFileInput = STORED, display: object = {}) {
  await loadStoredFile(page, file, display);
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
}

/** The review file of the whole test game, whose scores reach the thousands (STORED ends at turn 20): its record, with
 *  WHOLE_STORED's results. */
export const wholeReview = (): ReviewFileInput => ({ name: "whole-review.json", mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(STORED, "utf8")), record: testRecord(Infinity),
                                       analyses: readStored(WHOLE_STORED).analyses })) });

/** Loads the review file `file` (the stored review by default) in the Review tab of `page`, with the engine off and
 *  the display settings `display` (chooseReviewFile). */
export async function loadStoredFile(page: Page, file: ReviewFileInput = STORED, display: object = {}) {
  await checkStored(page);
  await keepSettings(page, { on: false, ...LITE }, display);
  await chooseReviewFile(page, file);
}

/** Chooses the review file `file` in the Review tab of `page`, with the settings that the page keeps already, once the
 *  tab has opened (loadReviewFile), and waits until the page names its game in the address. */
export async function chooseReviewFile(page: Page, file: ReviewFileInput) {
  await page.goto(new URL("/review", CYANOTYPE).href);
  await loadReviewFile(page, file);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
}

/** Reviews the test game's first LIVE_TURNS turns in `page` with the engine on at Lite, from no stored result, and
 *  waits for the review's end. */
export async function reviewFirstTurns(page: Page) {
  await keepSettings(page, { on: true, ...LITE }, {});
  await openReview(page, LIVE_TURNS, LIVE_WAIT);
}

/** Opens the review of the test game up to the end of turn `turns`, and waits `timeout` ms for "Review done": the
 *  Review tab's paste keeps the game, then its review opens. */
async function openReview(page: Page, turns: number, timeout: number) {
  await pasteRecord(page, testRecord(turns));
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout });
}

/** The Review tab, once its games are read: its footer shows then. `timeout`: the longest wait of each step, else
 *  Playwright's own, and 60 s for the tab's heading. */
export async function openReviewTab(page: Page, timeout?: number) {
  await page.goto(new URL("/review", CYANOTYPE).href, { timeout });
  await expect(page.getByRole("heading", { name: "Review your Blueprints game" }))
    .toBeVisible({ timeout: timeout ?? 60_000 });
  await expect(page.locator("footer")).toBeVisible({ timeout });
}

/** Chooses the entry `entry` of the page's first Export menu (the review's, or the first game's in the Review tab), and
 *  answers the text of the file that it saves. */
export async function exportedFile(page: Page, entry: RegExp): Promise<string> {
  await page.getByRole("button", { name: "Export" }).first().click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: entry }).click()]);
  return readFileSync((await file.path())!, "utf8");
}

/** Pastes `record` in the Review tab and clicks Review: the import checks the record, and keeps it or says why not.
 *  `timeout` as openReviewTab's. The scripts that review a game on Cyanotype (scripts/cyanotype-*.mjs) bring it in
 *  here too. */
export async function pasteRecord(page: Page, record: string, timeout?: number) {
  await openReviewTab(page, timeout);
  await page.getByLabel("A game record").fill(record, { timeout });
  await page.getByRole("button", { name: "Review", exact: true }).click({ timeout });
}

/** A game in the site's store, by its id. */
export const keptGame = (page: Page, id: string) => page.evaluate(([name, store, key]) =>
  new Promise<Record<string, unknown>>(resolve => {
    const open = indexedDB.open(name);
    open.onsuccess = () => {
      const get = open.result.transaction(store, "readonly").objectStore(store).get(key);
      get.onsuccess = () => { open.result.close(); resolve(get.result); };
    };
  }), [NAME, STORES.games, id] as const);

/** The stored review's results for the test game's first `turns` turns, in the order of their keys: each position
 *  before a move and the position after the last, at each depth of the review. The review of an unfinished game
 *  searches its end (analysis.svelte.ts, passCount). */
export function storedResults(turns: number): [string, unknown][] {
  const played = parseRecord(testRecord(turns)).moves;
  return readStored().analyses.filter(([key]) => {
    const moves = readAnalysisKey(key).moves.split(" ").filter(Boolean);
    return moves.length <= played.length && moves.every((m, i) => m === played[i]);
  }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** The entries of the browser's store of analyses on the page's site, in the order of their keys: each key, with its
 *  result when `values`. */
export function keptResults(page: Page, values = false): Promise<[string, unknown][]> {
  return page.evaluate(([[name, store], values]) => new Promise<[string, unknown][]>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const s = open.result.transaction(store, "readonly").objectStore(store);
      const keys = s.getAllKeys(), all = values ? s.getAll() : null;
      s.transaction.oncomplete = () => {
        open.result.close();
        resolve(keys.result.map((k, i) => [String(k), all?.result[i]]));
      };
      s.transaction.onerror = () => reject(s.transaction.error);
    };
  }), [STORE, values] as const);
}

/** Stored results, each key with its result, as putResults takes them. */
type StoredResults = Parameters<typeof putResults>[1];

/** Puts the stored review's results (STORED) in the browser's store of analyses, with the display settings `display`,
 *  and the engine off, or on at Lite with `on` (checkStored first). The test's browser context is new, so the site has
 *  no database yet. This makes the database with the site's stores, so the site's upgrade adds none (db.ts adds only
 *  the stores that are missing). A page that opens next takes the results as its own. With the engine on, a search of
 *  a position takes its stored result (analysis.svelte.ts, search), and asks nothing of the engine. Then
 *  expectNoSearch checks that the page asked the engine for no search. `results`: the stored results that the store
 *  takes in their place (all of STORED's by default), such as another stored review's (OTHER_STORED). */
export async function storeReview(page: Page, display: object = {},
                                  { on = false, results = readStored().analyses }:
                                    { on?: boolean; results?: StoredResults } = {}) {
  await checkStored(page);
  await keepSettings(page, { on, ...LITE }, display);
  await putResults(page, results);
}

/** Whether checkStored has passed: the preview and STORED do not change while the tests run, so it fetches the manifest
 *  and reads the keys once. A check that fails runs again in the next case, as each case fails on its own. */
let storedChecked = false;

/** Fails when the preview's engine is not the one that made the stored review's results (STORED), or when the site no
 *  longer reads their keys (cache.ts, analysisKey and READ_SHAPES). */
async function checkStored(page: Page) {
  if (storedChecked) return;
  const fixture = readStored(), analyses = fixture.analyses;
  const manifest: Manifest = await page.request.get(new URL("/engine/manifest.json", CYANOTYPE).href)
    .then(r => r.json());
  const rerun = "run scripts/cyanotype-review-fixture.mjs again (its header says how)";
  if (modelOf(manifest, fixture.network)?.sha256 !== fixture.model || moduleOf(manifest)?.search !== fixture.search)
    throw new Error(`${STORED} holds the results of the search ${fixture.search} with the network ` +
      `${fixture.network}, and Cyanotype's preview serves another engine: ${rerun}`);
  const unread = analyses.filter(([key]) => {
    const k = readAnalysisKey(key);
    return !readable(k.shape) || analysisKey(k.search, k.model, k.moves.split(" "), k.visits, k.shape) !== key;
  });
  if (unread.length)
    throw new Error(`${STORED} has ${unread.length} results whose keys the site no longer reads: ${rerun}`);
  storedChecked = true;
}

/** Puts the results `entries` (each key with its result) in the browser's store of analyses on the page's site, and
 *  makes the database with the site's stores when the site has none yet. A page that opens next reads them. */
export function putResults(page: Page, entries: readonly (readonly [string, unknown])[]) {
  return page.evaluate(([[name, store], stores, entries]) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onupgradeneeded = () => { for (const s of stores) open.result.createObjectStore(s); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, "readwrite");
      for (const [key, value] of entries) tx.objectStore(store).put(value, key);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = tx.onabort = () => reject(tx.error);
    };
  }), [STORE, Object.values(STORES), entries] as const);
}
