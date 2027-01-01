// The Analysis board kept in this browser, the board's New menu, an analysis file on the board's page, and an engine
// that fails in a start's check, for the browser tests of what does or does not open there, on each site.
import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { BOARD_ID, type KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { asFile, chooseFile, fileInput } from "./review-file.ts";

/** The widths of a desktop and of a phone, the board's two layouts. */
export const WIDTHS = [{ width: 1376, height: 900 }, { width: 390, height: 844 }];

/** Keeps `board` as this browser's Analysis board, as the page keeps it (@abstractclass/storage/db.ts). It writes from
 *  a static file of the site's origin (`origin`, else the tests' base URL: Hedge School's), where none of the site's
 *  code opens the database meanwhile. `id`: another board's, such as the openings page's. */
export async function keepBoard(page: Page, board: KeptBoard, origin?: string, id: string = BOARD_ID) {
  await page.goto(origin ? new URL("/robots.txt", origin).href : "/robots.txt");
  await page.evaluate(([name, stores, store, id, board]) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onupgradeneeded = () => { for (const s of stores) open.result.createObjectStore(s); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, "readwrite");
      tx.objectStore(store).put(board, id);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = tx.onabort = () => reject(tx.error);
    };
  }), [NAME, Object.values(STORES), STORES.branches, id, board] as const);
}
/** The board that this browser keeps under `id`, read from the store on the site's page on screen, or undefined: none,
 *  or a page that has not made its store yet. */
export const storedBoard = (page: Page, id: string = BOARD_ID) => page.evaluate(([name, store, id]) =>
  new Promise<KeptBoard | undefined>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      if (!open.result.objectStoreNames.contains(store)) { open.result.close(); resolve(undefined); return; }
      const get = open.result.transaction(store).objectStore(store).get(id);
      get.onsuccess = () => { open.result.close(); resolve(get.result); };
      get.onerror = () => reject(get.error);
    };
  }), [NAME, STORES.branches, id] as const);
/** Waits for the Analysis board kept here: its start, its main line and its komi. A field that is not given is one that
 *  the board does not have. A page that loads again meanwhile (New, the Import, a file loaded) has no store to read
 *  until it is back: the poll then asks again. */
export const expectBoard = (page: Page, board: Pick<KeptBoard, "start" | "main" | "komi">) =>
  expect.poll(async () => {
    try {
      const b = await storedBoard(page);
      return b && { start: b.start, main: b.main, komi: b.komi };
    } catch {
      return "the page loads again";
    }
  }, { timeout: 120_000 }).toEqual(board);
/** Opens the way `name` of the board's New menu. */
export async function newMenu(page: Page, name: string | RegExp) {
  await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
  await page.getByRole("menuitem", { name }).click();
}
/** Waits until the Analysis board shows: its view, no longer its skeleton. A page that opens a board it has loaded
 *  before (a file's, a reload) takes the rules' worker alone, and shows the board within `timeout`. A board that stays
 *  on its skeleton, or an error page, fails. */
export const boardShows = (page: Page, timeout = 90_000) =>
  expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout });
/** An analysis file of the site's `format`, as the board's Load and the Review tab take it: the board `board`, the
 *  results `analyses`, and the engine field `engine` when given (a file written before the field has none). */
export function analysisFile(format: string, board: KeptBoard, analyses: [string, unknown][], engine?: object) {
  const file = { format, version: ANALYSIS_FILE_VERSION, exported: "", site: "x",
                 ...(engine ? { engine } : {}), board, analyses };
  return asFile("analysis.json", JSON.stringify(file));
}
/** Loads an analysis file of `board`, with no results, on the board's page. `format`: the site's file format (its
 *  analysisFile.ts). */
export async function loadAnalysisFile(page: Page, board: KeptBoard, format = "hedge-school-analysis") {
  await chooseFile(fileInput(page), analysisFile(format, board, []));
}
/** The board on screen, as its analysis file keeps it: every search asks from its start, at its komi. */
export async function savedBoard(page: Page): Promise<KeptBoard> {
  await page.getByRole("button", { name: "Export" }).click();
  const [file] = await Promise.all([page.waitForEvent("download"),
                                    page.getByRole("menuitem", { name: /^Analysis file/ }).click()]);
  return JSON.parse(readFileSync((await file.path())!, "utf8")).board;
}
/** The moves in the board's move list. */
export const boardMoves = (page: Page) => page.locator("button.mv[data-path]");

/** Fails the page's first request to describe `start` with no moves, as a trap of the engine's module fails a request
 *  (@abstractclass/engine/channel.ts, its "error" reply): the engine says nothing about the start, and its worker goes
 *  on. `start` is in the engine's form, as the site's check sends it. Each page of the tab fails its own first such
 *  request, and then has `startTrapped` (trapped). */
export const failFirstDescribe = (page: Page, start: string) =>
  page.addInitScript(failFirst, { action: "describe", start });
/** Whether the page on screen failed the request of its last trap (failFirstDescribe, failFirstGame, failNextGame,
 *  failLineOnce, failBroughtLine). */
export const trapped = (page: Page) =>
  page.evaluate(() => (window as { startTrapped?: boolean }).startTrapped === true);
/** Fails the page's first request to describe a game (describe_game), as failFirstDescribe fails a start's describe:
 *  the check of a record from the usual start sends it first (the sites' record checks). Each page of the tab fails
 *  its own first such request, and then has `startTrapped` (trapped). `on`: a page, or a context for a page that
 *  another one opens. */
export const failFirstGame = (on: Page | BrowserContext) => on.addInitScript(failFirst, { action: "describe_game" });
/** Fails the page's next request to describe a game (describe_game), from now on, in the page on screen only: a
 *  check that comes after the page's own start, such as the Import's check of moves on the Analysis board, whose
 *  board describes its own game as it opens (failFirstGame would fail that one). `startTrapped` starts again, so that
 *  trapped tells of this trap, not of an earlier one. */
export const failNextGame = (page: Page) => page.evaluate(failFirst, { action: "describe_game" });
/** Fails the tab's first request to describe the moves `line` (describe_game, the moves in the engine's form with a
 *  space between them), as a board asks for each line of its kept tree when it opens. Once for the tab: a new load of
 *  the page gets the engine's answer, and its `startTrapped` stays false (trapped). */
export const failLineOnce = (page: Page, line: string) =>
  page.addInitScript(failFirst, { action: "describe_game", line });
/** Fails the tab's first two requests to describe the main line `line` of a link's or a file's board, as failLineOnce
 *  fails one: the page checks the main line before the board opens (@abstractclass/analysis/broughtCheck.ts), and the
 *  board asks for it again as it loads. After the first alone, the board opens whole. */
export const failBroughtLine = (page: Page, line: string) =>
  page.addInitScript(failFirst, { action: "describe_game", line, times: 2 });
/** In the page: fails the first request of `action` to a worker from now on (for a `start`, only a describe of that
 *  start with no moves, and for a `line`, only the first `times` of those moves in the tab), with the engine's "error"
 *  reply. `startTrapped` is false until then, and true after. It runs in the page, so it uses nothing from this
 *  module. */
function failFirst({ action, start, line, times = 1 }: { action: string; start?: string; line?: string; times?: number }) {
  const post = Worker.prototype.postMessage;
  let failed = false;
  (window as { startTrapped?: boolean }).startTrapped = false;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const m = args[0] as { id?: number; request?: { action?: string; position?: string; moves?: unknown[] } };
    const r = m?.request;
    const before = line === undefined ? Number(failed) : Number(sessionStorage.getItem("line-trapped"));
    if (before >= times || r?.action !== action
        || (start !== undefined && (r.position !== start || r.moves?.length))
        || (line !== undefined && r.moves?.join(" ") !== line))
      return Reflect.apply(post, this, args);
    failed = true;
    if (line !== undefined) sessionStorage.setItem("line-trapped", `${before + 1}`);
    (window as { startTrapped?: boolean }).startTrapped = true;
    const data = { type: "error", id: m.id, message: "RuntimeError: unreachable" };
    setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data })));
  };
}
