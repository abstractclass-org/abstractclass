// The Analysis board kept in this browser, and an analysis file on the board's page, for the browser tests of what does
// not open there.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { ANALYSIS_FILE_VERSION } from "../../../packages/analysis/src/files.ts";
import { BOARD_ID, type KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { fileInput } from "./review-file.ts";

/** Keeps `board` as this browser's Analysis board, as the page keeps it (@abstractclass/storage/db.ts). It writes from
 *  a static file of the site's origin, where none of the site's code opens the database meanwhile. */
export async function keepBoard(page: Page, board: KeptBoard) {
  await page.goto("/robots.txt");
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
/** Loads an analysis file of `board`, with no results, on the board's page. */
export async function loadAnalysisFile(page: Page, board: KeptBoard) {
  const file = { format: "hedge-school-analysis", version: ANALYSIS_FILE_VERSION, exported: "", site: "x", board, analyses: [] };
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
