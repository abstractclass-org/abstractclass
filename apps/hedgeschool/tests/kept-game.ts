// A game that the browser holds, in the list of the Review tab, and a delete of it that the browser's storage fails or
// takes, on the three sites. The game goes straight into the site's store, so no engine runs.
import { expect, type Page } from "./page-log.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";

const ID = "kept-game";
const WHERE = { name: NAME, games: STORES.games, branches: STORES.branches, id: ID };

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

/** Opens the Review tab at `url` with one kept game of `record` and its variations. */
export async function openKeptGame(page: Page, url: string, record: string) {
  await page.goto(url);
  // The tab has read its store, which makes it
  await expect(page.locator("input[type=file][data-ready]")).toBeAttached({ timeout: 60_000 });
  await page.evaluate(({ name, games, branches, id, record }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction([games, branches], "readwrite");
      tx.objectStore(games).put({ version: 1, id, record, added: "2026-12-01T10:00:00.000Z" }, id);
      tx.objectStore(branches).put({ version: 2, nodes: [] }, id);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), { ...WHERE, record });
  await page.goto(url);
}

/** The rows of the tab's list. */
export const keptRows = (page: Page) => page.getByRole("region", { name: "Review a game" }).locator("li");

/** Deletes the one game of the list. The question's Delete waits for the double-click time, and the click for it. */
export async function deleteGame(page: Page) {
  await keptRows(page).getByRole("button", { name: /^Delete / }).click();
  await page.getByRole("alertdialog", { name: "Delete this game?" }).getByRole("button", { name: "Delete" }).click();
}

/** Whether the browser's store holds the game, and its variations. */
export const heldGame = (page: Page) => page.evaluate(({ name, games, branches, id }) =>
  new Promise<boolean[]>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction([games, branches], "readonly");
      const found = [games, branches].map(store => tx.objectStore(store).count(id));
      tx.oncomplete = () => { open.result.close(); resolve(found.map(f => f.result > 0)); };
      tx.onabort = () => reject(tx.error);
    };
  }), WHERE);
