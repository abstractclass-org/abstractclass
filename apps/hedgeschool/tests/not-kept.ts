// A browser that does not keep a game (@abstractclass/analysis/games.ts, NotKept), for the browser tests of each
// failed keep: its two setups (blocked site data, and a store that is full), and what each page shows then, the reason
// and the line that helps (keepHelp). The texts are the ones that the pages show, written here again, so that a change
// of the words fails the tests.
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { NAME, STORES, type StoreFailure } from "../../../packages/storage/src/db.ts";

/** For each reason that the browser did not keep a game (@abstractclass/storage/db.ts, StoreFailure): the cases'
 *  title, why, as the pages say it, and the line that helps. */
export const NOT_KEPT = {
  blocked: {
    title: "a browser that keeps no site data",
    why: "This browser does not let the site keep games (a private window, or blocked site data).",
    help: "Open this site in a window that is not private. Make sure that the browser's settings let the site keep data. "
      + "Then try again.",
  },
  full: {
    title: "a full store",
    why: "This browser's storage for the site is full.",
    help: "Make space on this device, or delete the data of other sites in the browser's settings. Then try again.",
  },
} as const satisfies Record<StoreFailure, { title: string; why: string; help: string }>;

export const STORE_FAILURES = Object.keys(NOT_KEPT) as StoreFailure[];

/** Blocked site data: the browser opens no database, in each page of `target` (a page, or its browser context, for
 *  the pages that it opens) from its next load. The engine's check runs in its worker, and passes before the store
 *  refuses. */
export const blockStorage = (target: Page | BrowserContext) => target.addInitScript(() => {
  IDBFactory.prototype.open = () => { throw new DOMException("blocked", "SecurityError"); };
});

/** A full store: the quota of the origin of the page's address is used up, so that Chromium
 *  itself refuses each write (its transaction aborts with QuotaExceededError). It sets the quota of the browser context
 *  of `page` only (CDP Storage.overrideQuotaForOrigin), so it runs in Chromium only. Call it once a page of the origin
 *  has loaded, as a player's browser has the site's database already. */
export async function fillStorage(page: Page) {
  await (await page.context().newCDPSession(page)).send("Storage.overrideQuotaForOrigin",
                                                        { origin: new URL(page.url()).origin, quotaSize: 1 });
}

/** For a case of each failure: the part of the failure `failure` that comes before the page loads, blocked site data
 *  (blockStorage), in `target`. A full store comes once a page of the site has loaded (failAfterLoad). */
export async function failBeforeLoad(failure: StoreFailure, target: Page | BrowserContext) {
  if (failure === "blocked") await blockStorage(target);
}

/** For a case of each failure: the part of the failure `failure` that comes once `page` shows a page of the site, a
 *  full store (fillStorage). */
export async function failAfterLoad(failure: StoreFailure, page: Page) {
  if (failure === "full") await fillStorage(page);
}

/** No store of the site's database (@abstractclass/storage/db.ts) holds anything: no game, no variation and no
 *  result. A store that the database does not have yet holds nothing too. */
export async function expectNothingKept(page: Page) {
  const keys = await page.evaluate(([name, stores]) => new Promise<Record<string, unknown[]>>(resolve => {
    const open = indexedDB.open(name);
    open.onsuccess = async () => {
      const db = open.result, found: Record<string, unknown[]> = {};
      for (const store of stores) {
        found[store] = !db.objectStoreNames.contains(store) ? [] : await new Promise<unknown[]>(done => {
          const get = db.transaction(store).objectStore(store).getAllKeys();
          get.onsuccess = () => done(get.result);
        });
      }
      db.close();
      resolve(found);
    };
  }), [NAME, Object.values(STORES)] as const);
  expect(keys).toEqual(Object.fromEntries(Object.values(STORES).map(store => [store, []])));
}

/** The page says that the browser did not keep the game for the reason `failure`: its alert holds `before` (the page's
 *  own words, "" for none), then the reason, and nothing more. The line that helps is in one element of the page,
 *  which holds it alone. */
export async function expectNotKept(page: Page, failure: StoreFailure, before = "") {
  const { why, help } = NOT_KEPT[failure];
  await expect(page.getByRole("alert")).toHaveText(before + why, { timeout: 60_000 });
  // Found by its text anywhere in an element (a second element that holds it fails), then compared whole
  const line = page.getByText(help);
  await expect(line).toHaveText(help);
  await expect(line).toBeVisible();
}
