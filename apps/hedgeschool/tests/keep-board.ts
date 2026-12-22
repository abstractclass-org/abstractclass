// The Analysis board kept in this browser, an analysis file on the board's page, and an engine that fails in a start's
// check, for the browser tests of what does or does not open there, on each site.
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { BOARD_ID, type KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { fileInput } from "./review-file.ts";

/** Keeps `board` as this browser's Analysis board, as the page keeps it (@abstractclass/storage/db.ts). It writes from
 *  a static file of the site's origin (`origin`, else the tests' base URL: Hedge School's), where none of the site's
 *  code opens the database meanwhile. */
export async function keepBoard(page: Page, board: KeptBoard, origin?: string) {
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
  }), [NAME, Object.values(STORES), STORES.branches, BOARD_ID, board] as const);
}
/** Loads an analysis file of `board`, with no results, on the board's page. `format`: the site's file format (its
 *  analysisFile.ts). */
export async function loadAnalysisFile(page: Page, board: KeptBoard, format = "hedge-school-analysis") {
  const file = { format, version: ANALYSIS_FILE_VERSION, exported: "", site: "x", board, analyses: [] };
  await fileInput(page).setInputFiles({ name: "analysis.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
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
/** Whether the page on screen failed the request of its last trap (failFirstDescribe, failFirstGame, failNextGame). */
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
/** In the page: fails the first request of `action` to a worker from now on (for a `start`, only a describe of that
 *  start with no moves), with the engine's "error" reply. `startTrapped` is false until then, and true after. It runs
 *  in the page, so it uses nothing from this module. */
function failFirst({ action, start }: { action: string; start?: string }) {
  const post = Worker.prototype.postMessage;
  let failed = false;
  (window as { startTrapped?: boolean }).startTrapped = false;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const m = args[0] as { id?: number; request?: { action?: string; position?: string; moves?: unknown[] } };
    const r = m?.request;
    if (failed || r?.action !== action || (start !== undefined && (r.position !== start || r.moves?.length)))
      return Reflect.apply(post, this, args);
    failed = true;
    (window as { startTrapped?: boolean }).startTrapped = true;
    const data = { type: "error", id: m.id, message: "RuntimeError: unreachable" };
    setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data })));
  };
}
