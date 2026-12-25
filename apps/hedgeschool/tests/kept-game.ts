// Games that the browser holds, in the list of the Review tab, and a delete of one that the browser's storage fails or
// takes, on the three sites. The games go straight into the site's store, so no engine runs. storedRecords reads that
// store for the Practice cases too.
import { expect, type Page } from "./page-log.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { keptGame } from "./cyanotype-review.ts";
import { storedBoard } from "./keep-board.ts";
import { fileInput } from "./review-file.ts";

/** The id of the list's first game. */
export const KEPT_ID = "kept-game";

/** From the page's next load on, each removal from the store of the games aborts its transaction, as a fault of the
 *  browser's storage does, until letDeletes. */
export const failDeletes = (page: Page) => page.addInitScript(games => {
  const remove = IDBObjectStore.prototype.delete;
  IDBObjectStore.prototype.delete = function (key) {
    const request = remove.call(this, key);
    if (this.name === games && !("deletesWork" in window)) this.transaction.abort();
    return request;
  };
}, STORES.games);
/** The open page's removals work again. */
export const letDeletes = (page: Page) => page.evaluate(() => { (window as { deletesWork?: true }).deletesWork = true; });

/** Opens the Review tab at `url` with `count` kept games of `record`. The first of the list has its variations too. */
export async function openKeptGames(page: Page, url: string, record: string, count = 1) {
  await page.goto(url);
  // The tab has read its store, which makes it
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  await page.evaluate(({ name, games, branches, id, record, count }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction([games, branches], "readwrite");
      for (let k = 0; k < count; k++) { // each a day older than the one before, which the list shows first
        const key = k ? `${id}-${k}` : id, added = new Date(Date.UTC(2026, 11, 1) - k * 86_400_000).toISOString();
        tx.objectStore(games).put({ version: 1, id: key, record, added }, key);
      }
      tx.objectStore(branches).put({ version: 2, nodes: [] }, id);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), { name: NAME, games: STORES.games, branches: STORES.branches, id: KEPT_ID, record, count });
  await page.goto(url);
}

/** The rows of the tab's list. */
export const keptRows = (page: Page) => page.getByRole("region", { name: "Review a game" }).locator("li");

/** Deletes the list's first game. The question's Delete waits for the double-click time, and the click for it. */
export async function deleteGame(page: Page) {
  await keptRows(page).first().getByRole("button", { name: /^Delete / }).click();
  await page.getByRole("alertdialog", { name: "Delete this game?" }).getByRole("button", { name: "Delete" }).click();
}

/** Whether the browser's store holds the list's first game, and its variations. */
export const heldGame = async (page: Page) => [!!await keptGame(page, KEPT_ID), !!await storedBoard(page, KEPT_ID)];

/** The records of the games in the store of the page's site (Your games): none, too, when the page has not made its
 *  store yet. Read it once the page has kept its game: a read while the page opens its store can block it (db.ts). */
export const storedRecords = (page: Page) => page.evaluate(([name, store]) => new Promise<string[]>((resolve, reject) => {
  const open = indexedDB.open(name);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    if (!open.result.objectStoreNames.contains(store)) { open.result.close(); resolve([]); return; }
    const all = open.result.transaction(store, "readonly").objectStore(store).getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result.map(g => String((g as { record: string }).record))); };
  };
}), [NAME, STORES.games] as const);
