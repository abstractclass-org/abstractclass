// A browser that refuses to keep a game (@abstractclass/storage/db.ts), for the browser tests of each refused keep: its
// setups (blocked site data, a store that is full, and an older tab), and what each page shows then. The tab's memory holds the
// game, so its review opens, with the line that says that this tab alone holds it, why, and how to keep games
// (@abstractclass/analysis/games.ts, tabOnlyLines). The texts are the ones that the pages show, written here again, so
// that a change of the words fails the tests.
import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./page-log.ts";
import { named, withBeacons, type Sent } from "./posthog.ts";
import { NAME, STORES, VERSION, type StoreFailure } from "../../../packages/storage/src/db.ts";

/** For each reason that the browser refused a game (@abstractclass/storage/db.ts, StoreFailure): the cases' title,
 *  why, as the pages say it, and the line that tells how to keep games. */
export const NOT_KEPT = {
  blocked: {
    title: "a browser that keeps no site data",
    why: "This browser does not let the site keep games (a private window, or blocked site data).",
    keep: "To keep your games, open this site in a window that is not private. Make sure that the browser's settings let "
      + "the site keep data.",
  },
  full: {
    title: "a full store",
    why: "This browser's storage for the site is full.",
    keep: "To keep your games, make space on this device, or delete the data of other sites in the browser's settings.",
  },
  otherTab: {
    title: "an older tab that blocks the store",
    why: "Another tab of this site blocks this browser's storage for the site.",
    keep: "To keep your next games, close the other tabs of this site. Then load the page again. That load removes the "
      + "games that are in this tab only.",
  },
  newerTab: {
    title: "a newer version of the site in another tab",
    why: "A newer version of this site is open in another tab, so this tab no longer saves.",
    keep: "To keep your next changes, load this page again. That load removes the changes that are in this tab only.",
  },
} as const satisfies Record<StoreFailure, { title: string; why: string; keep: string }>;

/** Until when the player can review a game that this tab alone holds: "this game", or "your last game" (`last`,
 *  Practice's card). */
const untilText = (last = false) => `You can review ${last ? "your last game" : "this game"} until you close this tab `
  + "or load the page again.";

/** The line of a game that this tab alone holds (TabOnlyLine.svelte), for the refusal `failure`: of "this game", or
 *  of "your last game" (`last`, Practice's card). A page that a newer version replaced says only until when: the site's
 *  note says the rest (newerNote). */
export const tabOnlyText = (failure: StoreFailure, last = false) => (failure === "newerTab" ? untilText(last)
  : `${NOT_KEPT[failure].why} ${untilText(last)} ${NOT_KEPT[failure].keep}`);

/** The note of a tab whose store a newer version of the site has (NewerTabNote.svelte in packages/site), and its text. */
export const newerNote = (page: Page) => page.locator('[role="status"]', { hasText: NOT_KEPT.newerTab.why });
export const NEWER_TEXT = `${NOT_KEPT.newerTab.why} ${NOT_KEPT.newerTab.keep}`;

/** Counts, from the page's next load, each status that came into the page with `words` already in it. Some screen
 *  readers do not say such a text. Answers the call that reads the count. */
export async function lateStatuses(page: Page, words: string) {
  await page.addInitScript(words => {
    const found = window as { lateStatuses?: number };
    found.lateStatuses = 0;
    new MutationObserver(changes => {
      for (const node of changes.flatMap(c => [...c.addedNodes])) {
        if (!(node instanceof Element)) continue;
        for (const el of [node, ...node.querySelectorAll("*")]) {
          if (el.matches('[role="status"]') && el.textContent!.includes(words)) found.lateStatuses!++;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, words);
  return () => page.evaluate(() => (window as { lateStatuses?: number }).lateStatuses);
}

/** The refusals that the cases of each way in and of Practice make (failBeforeLoad, failAfterLoad). An older tab (olderTab)
 *  has its own cases, in keep-failure.spec.ts and newer-tab.spec.ts, and a newer one (laterOpen) in newer-tab.spec.ts. */
export const STORE_FAILURES = ["blocked", "full"] as const satisfies StoreFailure[];

/** Blocked site data: the browser opens no database, in each page of `target` (a page, or its browser context, for
 *  the pages that it opens) from its next load. The engine's check runs in its worker, and passes before the store
 *  refuses. */
export const blockStorage = (target: Page | BrowserContext) => target.addInitScript(() => {
  IDBFactory.prototype.open = () => { throw new DOMException("blocked", "SecurityError"); };
});

/** A fault of the store, not a refusal: each write fails for another reason than space (UnknownError), in each page of
 *  `target` from its next load. The page says why the browser did not keep the game, with the line that helps
 *  (@abstractclass/analysis/games.ts, NotKept and keepHelp), as a fault always did. The tab's memory holds the game,
 *  and its review opens with the fault's line (expectFaultReview). */
export const faultWrites = (target: Page | BrowserContext) => target.addInitScript(() => {
  IDBObjectStore.prototype.put = () => { throw new DOMException("fault", "UnknownError"); };
});

/** The note of the player's changes that the browser did not keep (NotKeptNote.svelte in packages/review), also while a
 *  test hides it (a locator by role would not find it then). */
export const noteOf = (page: Page) => page.locator('[role="status"]', { hasText: "The browser did not keep your latest changes" });

/** The same fault (faultWrites) in the page on screen, from now on. Answers the call that ends it. */
export async function faultWritesNow(page: Page) {
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    (window as { endFault?: () => void }).endFault = () => { IDBObjectStore.prototype.put = put; };
    IDBObjectStore.prototype.put = () => { throw new DOMException("fault", "UnknownError"); };
  });
  return () => page.evaluate(() => { (window as { endFault?: () => void }).endFault!(); });
}

/** A fault in the code: each write gives a value that the browser cannot copy (DataCloneError), in each page of
 *  `target` from its next load. Nothing holds the game, not even the tab's memory: the page says why the browser did
 *  not keep it, with the line that helps, and opens no review. */
export const uncopyableWrites = (target: Page | BrowserContext) => target.addInitScript(() => {
  IDBObjectStore.prototype.put = () => { throw new DOMException("uncopyable", "DataCloneError"); };
});

/** What a page says of a game that the tab's memory holds after a fault (faultWrites): why the browser did not keep it,
 *  as an error (TabOnlyLine.svelte), then until when the player can review it ("this game", or "your last game":
 *  `last`), and how to keep games. */
export const FAULT = {
  why: NOT_KEPT.blocked.why,
  until: untilText,
  keep: NOT_KEPT.blocked.keep,
  /** Practice's line of its last game after a fault (NotKeptLine.svelte), and its help (games.ts, keepHelp). */
  practice: `Your last game is not in Your games. ${NOT_KEPT.blocked.why}`,
  help: "Open this site in a window that is not private. Make sure that the browser's settings let the site keep data. "
    + "Then try again.",
};

/** The review of a game that the tab's memory holds after a fault is open: its address names the game, the fault's
 *  line comes first, as the one error on the page, then the line that says until when, and how to keep games. Answers
 *  the game's id. */
export async function expectFaultReview(page: Page): Promise<string> {
  const id = await reviewAddress(page);
  const line = page.locator("[data-tab-only][data-fault]");
  await expect(line.getByRole("alert")).toHaveText(FAULT.why, { timeout: 60_000 });
  await expect(line.getByRole("status")).toHaveText(`${FAULT.until()} ${FAULT.keep}`);
  await expect(page.getByRole("alert")).toHaveCount(1);
  return id;
}

/** A way in's report of a fault (faultWrites, uncopyableWrites), as before the tab's memory: of the events that the
 *  pages sent (`sent`, posthog.ts, answerPostHog and keepBeacons), its one event `event` with `failure` (Hedge School's
 *  design 17), no event of a way in that kept its game, and no store_refused, which counts the browser's refusals
 *  alone. */
export async function expectReported(page: Page, sent: Sent[], event: "import_failed" | "load_failed",
                                     failure: string) {
  const field = event === "import_failed" ? "import_failure" : "load_failure";
  await expect.poll(async () => named(await withBeacons(page, sent), event).map(e => e[field]), { timeout: 30_000 })
    .toEqual([failure]);
  const all = await withBeacons(page, sent);
  expect(all.filter(e => ["import_game", "load_saved", "store_refused"].includes(e.event))).toEqual([]);
}

/** The case of a paste whose game the browser cannot copy (uncopyableWrites), on each site: `paste` opens the Review
 *  tab and sends a record. Nothing holds the game, not even the tab's memory: the page says why, with the line that
 *  helps, reports the failure (expectReported) and opens no review, and the console shows one error. The event goes as
 *  the paste fails, in the step that would open a held game's review (packages/review's ReviewTab.svelte). So the
 *  checks of no review come after it: a review that opened then would show by now. */
export async function expectPasteKeepsNothing(page: Page, sent: Sent[], paste: () => Promise<void>) {
  const copies: string[] = [];
  page.on("console", m => {
    if (m.type() === "error" && m.text().includes("a value the browser cannot copy")) copies.push(m.text());
  });
  await uncopyableWrites(page);
  await paste();
  await expect(page.getByRole("alert")).toHaveText(NOT_KEPT.blocked.why, { timeout: 60_000 });
  await expect(page.getByText(FAULT.help, { exact: true })).toBeVisible();
  await expectReported(page, sent, "import_failed", "rejected");
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
  await expect(page.locator("[data-tab-only]")).toHaveCount(0);
  expect(copies).toHaveLength(1);
}

/** Practice's lines of its last game after a fault, at the game's end and on the settings card: the fault's line
 *  (NotKeptLine) and its help, then the line that says until when the player can review it (TabOnlyLine, `told`),
 *  in the words of the last game, as the fault's line says it. */
export async function expectFaultEnd(page: Page) {
  const fault = page.getByRole("alert").filter({ hasText: FAULT.practice });
  await expect(fault).toHaveText(FAULT.practice, { timeout: 60_000 });
  await expect(page.getByText(FAULT.help, { exact: true })).toBeVisible();
  const until = page.locator("[data-tab-only]");
  await expect(until).toHaveText(FAULT.until(true));
  await expect(until).toHaveAttribute("role", "status");
  // The fault's line, then until when
  const [a, b] = [await fault.boundingBox(), await until.boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
}

/** A full store: the quota of the origin of the page's address is used up, so that Chromium
 *  itself refuses each write (its transaction aborts with QuotaExceededError). It sets the quota of the browser context
 *  of `page` only (CDP Storage.overrideQuotaForOrigin), so it runs in Chromium only. Call it once a page of the origin
 *  has loaded, as a player's browser has the site's database already. */
export async function fillStorage(page: Page) {
  await (await page.context().newCDPSession(page)).send("Storage.overrideQuotaForOrigin",
                                                        { origin: new URL(page.url()).origin, quotaSize: 1 });
}

/** Ends a full store (fillStorage): the origin has the browser's own quota again. */
export async function freeStorage(page: Page) {
  await (await page.context().newCDPSession(page)).send("Storage.overrideQuotaForOrigin", { origin: new URL(page.url()).origin });
}

/** A store that is so full that the browser does not open it: the open fails with QuotaExceededError, in each page of
 *  `page` from its next load. A simulation: Chromium's quota (fillStorage) refuses writes alone, and lets a new database
 *  open (measured in Chromium with a quota of 0, 1 and 1,000 bytes). Answers the call that ends it, for the next load. */
export async function fullAtOpen(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("store-has-space")) return;
    IDBFactory.prototype.open = () => { throw new DOMException("full", "QuotaExceededError"); };
  });
  return () => page.evaluate(() => sessionStorage.setItem("store-has-space", "1"));
}

/** A full store (fillStorage) for a page whose site has just written to its store. Chromium takes the free space that it
 *  read at a write as right for 30 seconds, and refuses nothing meanwhile (measured in Chromium 153: writes over a
 *  quota of 1 byte were kept until 30.4 s after it). So this waits until Chromium refuses a write, to a database of its
 *  own in the same origin. */
export async function fillStorageAfterWrites(page: Page) {
  await fillStorage(page);
  await expect.poll(() => page.evaluate(() => new Promise<string>(resolve => {
    const open = indexedDB.open("test:full-store");
    open.onupgradeneeded = () => { open.result.createObjectStore("writes"); };
    open.onerror = () => resolve(open.error!.name);
    open.onsuccess = () => {
      const tx = open.result.transaction("writes", "readwrite"), end = (what: string) => { open.result.close(); resolve(what); };
      tx.objectStore("writes").put("a write", "key");
      tx.oncomplete = () => end("kept");
      tx.onabort = () => end(tx.error!.name);
    };
  })), { message: "Chromium refuses a write", intervals: [1_000], timeout: 60_000 }).toBe("QuotaExceededError");
}

/** An older tab of the site, made by hand: a static page of the site's origin, which runs none of its code, makes the
 *  site's database at the version before the site's, and keeps it open. The browser then fires `blocked` at the first
 *  open by a page of the site in `context`. A later open waits behind that one with no event, until the tab closes.
 *  `address`: the static page, else Hedge School's. Answers the tab. */
export async function olderTab(context: BrowserContext, address = "/robots.txt"): Promise<Page> {
  const tab = await context.newPage();
  await tab.goto(address);
  await tab.evaluate(([name, version, stores]) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name, version);
    open.onupgradeneeded = () => { for (const store of stores) open.result.createObjectStore(store); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { (window as { older?: IDBDatabase }).older = open.result; resolve(); };
  }), [NAME, VERSION - 1, [STORES.analysis, STORES.games]] as const);
  return tab;
}

/** Keeps a game with the record `record` as `id` in the store of `tab` (olderTab), by the connection that it holds. */
export const keepInOlderTab = (tab: Page, id: string, record: string) => tab.evaluate(([store, id, record]) =>
  new Promise<void>((resolve, reject) => {
    const tx = (window as { older?: IDBDatabase }).older!.transaction(store, "readwrite");
    tx.objectStore(store).put({ version: 1, id, record, added: new Date().toISOString() }, id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  }), [STORES.games, id, record] as const);

/** A later release's open of the site's database, one version after the site's, from a static page of its own. It waits
 *  for the opens that came before it. Answers "blocked" when a page still holds the database open, which no page of the
 *  site does: each closes its store when a newer version asks (db.ts). Else it answers the version and the stores that
 *  it finds, and deletes the database. `address` as olderTab's. */
export async function laterOpen(context: BrowserContext, address = "/robots.txt"):
  Promise<"blocked" | { from: number; stores: string[] }> {
  const page = await context.newPage();
  await page.goto(address);
  const found = await page.evaluate(([name, version]) => new Promise<"blocked" | { from: number; stores: string[] }>((resolve, reject) => {
    const open = indexedDB.open(name, version);
    let from = version;
    open.onblocked = () => resolve("blocked");
    open.onupgradeneeded = e => { from = e.oldVersion; };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const stores = [...open.result.objectStoreNames];
      open.result.close();
      const remove = indexedDB.deleteDatabase(name);
      remove.onerror = () => reject(remove.error);
      remove.onsuccess = () => resolve({ from, stores });
    };
  }), [NAME, VERSION + 1] as const);
  await page.close();
  return found;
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

/** The page shows the line of a game that this tab alone holds, for the refusal `failure`, once, as a status. */
export async function expectTabOnly(page: Page, failure: StoreFailure, last = false) {
  const line = page.locator("[data-tab-only]");
  await expect(line).toHaveText(tabOnlyText(failure, last), { timeout: 60_000 });
  await expect(line).toHaveAttribute("role", "status");
  await expect(line).toBeVisible();
}

/** The review of a game that this tab alone holds is open: its address names the game, the line says so
 *  (expectTabOnly), and with a full store the site's database holds nothing (expectNothingKept). Answers the game's
 *  id. */
export async function expectTabReview(page: Page, failure: StoreFailure): Promise<string> {
  const id = await reviewAddress(page);
  await expectTabOnly(page, failure);
  await expect(page.getByRole("alert")).toHaveCount(0);
  if (failure === "full") await expectNothingKept(page); // with blocked site data, no database opens to read
  return id;
}

/** The review's address names a game: answers its id. */
async function reviewAddress(page: Page): Promise<string> {
  await expect(page).toHaveURL(url => url.pathname === "/review" && /^#game=./.test(url.hash), { timeout: 60_000 });
  return new URL(page.url()).hash.slice("#game=".length);
}

/** The page loaded again: the tab's memory is gone, and the review says that this browser has no game `id`, why, and
 *  that a game stays only until its tab closes or the page loads again. While an older tab blocks the store, the browser
 *  can have the game: the review says that it cannot look for it, why, and what to do. `tail`: the site's own next
 *  step, which no site gives while an older tab blocks the store. */
export const missingText = (id: string, failure: Exclude<StoreFailure, "newerTab">, tail = "") => (failure === "otherTab"
  ? `This page cannot look for game ${id}. ${NOT_KEPT.otherTab.why} To look for the game, close the other tabs of this site. `
    + "Then load the page again."
  : `This browser has no game ${id}. ${NOT_KEPT[failure].why} The site keeps a game only until you close its tab or load the `
    + "page again.") + tail;

/** The review of a game that this browser lacks, on a site that gives its next step in a paragraph of its own
 *  (Cyanotype's and Mistak's review pages): the line that says so, `line` (missingText, or the line alone when the
 *  store opened), then the paragraph, `next`, with its link to the Review tab. Hedge School gives its next step in the
 *  line itself (missingText's `tail`). */
export async function expectMissingGame(page: Page, line: string, next: string) {
  await expect(page.getByText(/^This browser has no game/)).toHaveText(line, { timeout: 60_000 });
  const link = page.getByRole("link", { name: "Review tab", exact: true });
  const paragraph = page.locator("p").filter({ has: link });
  await expect(paragraph).toHaveText(next);
  await expect(paragraph.locator(link)).toHaveAttribute("href", "/review");
}

/** Runs `leave`, which takes the tab from the view on screen to another with no load of the page (the tab keeps its
 *  memory), and checks that each engine worker of the view left ends: the view's own end (onDestroy) ends them, as a
 *  load of the page did. Answers how many workers ran before and after, which the case notes for the report. */
export async function expectWorkersEnd(page: Page, leave: () => Promise<void>) {
  const before = page.workers();
  expect(before.length).toBeGreaterThan(0);
  const ended = before.map(w => new Promise<void>(done => w.once("close", () => done())));
  await leave();
  await Promise.all(ended);
  const after = page.workers();
  expect(after.filter(w => before.includes(w))).toEqual([]);
  const counts = { before: before.length, after: after.length };
  test.info().annotations.push({ type: "workers", description: JSON.stringify(counts) });
  return counts;
}
