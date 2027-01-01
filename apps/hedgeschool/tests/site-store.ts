// The browser's store of a site (@abstractclass/storage/db.ts), read and filled from the site's page on screen, for the
// browser tests of the three sites: each has the same database and the same stores, on its own origin. One game's
// reader is in cyanotype-review.ts (keptGame), one board's in keep-board.ts (storedBoard), and the check that the
// stores hold nothing in not-kept.ts (expectNothingKept). removeInAnotherTab runs the site's own removal of earlier
// results.
import { expect, type Page } from "@playwright/test";
import { EARLIER_MARK } from "../../../packages/analysis/src/cache.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";

/** One of the site's stores. */
type Store = (typeof STORES)[keyof typeof STORES];

/** The store `store`: its keys, or the value under `key` when given. A page that has not made the store yet has no
 *  keys there and no value. */
export const stored = (page: Page, store: Store, key?: string) => page.evaluate(([name, store, key]) =>
  new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const names = open.result.objectStoreNames;
      if (!names.contains(store)) { open.result.close(); resolve(key ? undefined : []); return; }
      const s = open.result.transaction(store).objectStore(store), get = key ? s.get(key) : s.getAllKeys();
      get.onsuccess = () => { open.result.close(); resolve(get.result); };
      get.onerror = () => reject(get.error);
    };
  }), [NAME, store, key] as const);

/** The entries of the browser's store of analyses on the page's site, in the order of their keys: each key, with its
 *  result when `values`. */
export function keptResults(page: Page, values = false): Promise<[string, unknown][]> {
  return page.evaluate(([name, store, values]) => new Promise<[string, unknown][]>((resolve, reject) => {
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
  }), [NAME, STORES.analysis, values] as const);
}

/** Runs the removal of earlier engine results (Hedge School's design 20) in another tab of the browser of `page`: the
 *  removal's mark cleared, as a change of what the games need clears it, then a start of the site at `origin`, until
 *  the mark names the site's engine files `files` (cache.ts, engineFiles) again. Answers the keys of the results in
 *  the store after it. A start runs the removal once the page is idle, so a test cannot tell when the page's own start
 *  runs it: before a file's load or after it. */
export async function removeInAnotherTab(page: Page, origin: string, files: string): Promise<string[]> {
  const other = await page.context().newPage();
  await other.addInitScript(mark => localStorage.removeItem(mark), EARLIER_MARK);
  await other.goto(new URL("/about", origin).href);
  await expect.poll(() => other.evaluate(mark => localStorage.getItem(mark), EARLIER_MARK), { timeout: 60_000 })
    .toBe(files);
  const kept = (await keptResults(other)).map(([key]) => key);
  await other.close();
  return kept;
}

/** Stored results, each key with its result, as putResults takes them. */
export type StoredResults = Parameters<typeof putResults>[1];

/** Puts `entries` (each key with its value) in the browser's store `store` on the page's site: results in the store of
 *  analyses by default, or games, each under its id, in the store of games. It makes the database with the site's
 *  stores when the site has none yet. A page that opens next reads them. */
export function putResults(page: Page, entries: readonly (readonly [string, unknown])[],
                           store: Store = STORES.analysis) {
  return page.evaluate(([name, store, stores, entries]) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onupgradeneeded = () => { for (const s of stores) open.result.createObjectStore(s); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      try { // a database without the store throws here
        const tx = open.result.transaction(store, "readwrite");
        for (const [key, value] of entries) tx.objectStore(store).put(value, key);
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = tx.onabort = () => reject(tx.error);
      } catch (e) { reject(e); }
    };
  }), [NAME, store, Object.values(STORES), entries] as const);
}
