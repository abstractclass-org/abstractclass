// The site's store in the browser (IndexedDB): analyses (@abstractclass/analysis/cache.ts), the player's games
// (@abstractclass/analysis/games.ts), and the variations a player adds to a game's review
// (@abstractclass/analysis/analysis.svelte.ts). A player's data lives here until a server exists
// (docs/design/04-product-shape.md, item 1). When the browser refuses the store, the tab keeps the data in memory
// (`tab`), so that the site works as usual until the tab closes or the page loads again:
// - The store does not open (blocked site data, an older private window, another tab that holds an older version of the
//   database open, or a database that a newer version of the site has already): every call reads and writes the memory.
// - A newer version of the site opens the store in another tab (`versionchange`): this page closes its connection, so
//   that the newer one can upgrade the database, and every later call reads and writes the memory. A write that was
//   called before it ends in the store. The page reads the games and the variations once more as it closes (`last`), so
//   that they stay readable in this tab, and a change of one is made to the value that the store had.
// - The browser closes the connection by itself, with no `versionchange`: the next call opens the store again (attempt).
// - A write that the browser refuses for space (a full store) goes to the memory, as the change that it makes to the
//   store's record. A read makes that change to the record as the store has it now, so it joins the store's records and
//   the memory's, by key, each key once. A later write that the store keeps takes the key out of the memory.
// - A record that belongs to another one (an import's variations, to its game) can stay in the memory while the memory
//   alone holds that one, also when the store would take it (dbUpdate, `beside`). It goes to the store after its owner
//   (bringBeside) or with a later change of its own that does not wait. Every refused change of a record that belongs
//   to another one, a player's own too, goes out of the memory where its owner was deleted meanwhile (dropBeside).
// - A page that says what the memory alone holds hears when the store has kept it (onKept).
// - A write that fails in another way (an error of the browser, such as UnknownError) is a fault, not a refusal: it
//   still fails and says why (dbKeep answers it), and the memory holds its values too, marked as a fault. A fault is
//   no refusal of the store (onRefusal hears none).
// A record that a caller reads to write it back changes by dbUpdate: one transaction reads and writes it, so that no
// change of another tab is lost between the two. It makes the memory's changes of the record first, on the store's
// record as it is then, so that no old value goes over a newer one. A record that the store had and that is deleted
// meanwhile stays deleted.
// A delete (dbDelete) takes the record from the store and from the memory, and a write called before it does not bring
// the record back when the browser refuses that write (removedSince). One that the browser fails, while the store holds
// a value of the record, is no delete: the memory keeps its changes too. A removal of chosen keys (dbReadThenDelete)
// has no such rule: a refused write called before it can bring its record back, in the memory.
// dbRead tells a read that failed from a record that is not there: a caller that later writes over the record asks it.
// The memory never deletes or clears a record of the store, and only a caller's own write changes one. A value that the
// browser cannot copy keeps nothing, in the store or in the memory, and the console shows the error: the fault is in
// the code. tabOnly tells whether the memory holds a record, and why.
//
// Versions: 1 had the analyses. 2 adds the games. 3 adds the variations (`branches`). An upgrade only adds stores, so data is never
// lost.

/** The database's name and version: the browser tests open the database by them. A release that raises VERSION is never
 *  rolled back to one with a lower VERSION: no page could then open the store (docs/hosting.md, "Roll back"). */
export const NAME = "learn-enclosure";
export const VERSION = 3;
export const STORES = { analysis: "analysis", games: "games", branches: "branches" } as const;
let db: Promise<IDBDatabase | StoreFailure> | null = null;

/** How long an open can take with no answer before the page takes it for blocked by an older tab, in milliseconds. The
 *  browser does not tell a slow open from one that waits. A slow open that this time cuts leaves a store that works
 *  unused for the visit, so the time is well over what one takes. A store of 150 MB took 0.2 to 0.6 seconds to open in a
 *  Chromium that had just started (Windows, measured). Netflix's page gave an open 8 seconds, and a Firefox whose profile was on
 *  a slow memory card reached that limit a few times (https://bugzilla.mozilla.org/show_bug.cgi?id=1184703, which gives
 *  no time for the open). A longer time would keep a page that is blocked with no list of games for longer, at each
 *  load. */
export const OPEN_WAIT = 10_000;

/** Opens the store once: the database, or why the browser opens none (StoreFailure). A store that does not open is a
 *  refusal: the tab's memory takes its place (`refused`). Another tab that holds an older version open blocks the
 *  upgrade (`onblocked`), and the browser still opens the store when that tab closes. The page has the tab's memory by
 *  then, so that late connection closes: left open, it would block a later upgrade in its turn. The browser fires
 *  `blocked` at the first open that waits alone. A later load or tab gets no event, and waits until the older tab closes:
 *  an open with no answer after OPEN_WAIT counts as blocked too. An upgrade that has begun is not blocked, so it takes the
 *  time that it needs. An older page that is closing its connection (giveWay) is no reason for `blocked` in Chromium,
 *  WebKit and Firefox, also while its last transactions run: this open waits for them (seen in Chromium 153 and WebKit
 *  26.6, read in Firefox's code). By the W3C's text the event would come (https://w3c.github.io/IndexedDB/#opening, step
 *  10.4). */
function openDb(): Promise<IDBDatabase | StoreFailure> {
  db ??= new Promise<IDBDatabase | StoreFailure>(resolve => {
    try {
      let late = false;
      const giveUp = () => { clearTimeout(timer); late = true; resolve("otherTab"); };
      const req = indexedDB.open(NAME, VERSION), timer = setTimeout(giveUp, OPEN_WAIT);
      req.onupgradeneeded = () => {
        clearTimeout(timer);
        for (const store of Object.values(STORES))
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        if (late) return req.result.close();
        req.result.onversionchange = event => giveWay(req.result, event.newVersion);
        resolve(req.result);
      };
      req.onerror = () => { clearTimeout(timer); resolve(failure(req.error)); };
      req.onblocked = giveUp;
    } catch (e) {
      resolve(failure(e));
    }
  }).then(d => {
    if (typeof d === "string") refused(d);
    return d;
  });
  return db;
}

/** The records that the store held as this page closed it for a newer version (giveWay), by store and key: the games and
 *  the variations. The analyses are not among them: they are large, and the engine makes them again. Null before. */
let last: Map<string, Map<string, unknown>> | null = null;
/** Closes the connection `d`, as another tab asks for the database (`versionchange`): an open connection would block
 *  it. The browser ends the transactions that run, and only then gives the database to the other tab, so a write called
 *  before this is kept.
 *  - A newer version (`newVersion`): the store is closed to this page for the rest of its visit ("newerTab"). The last
 *    transaction reads the games and the variations, after the writes that run, and the calls that come meanwhile wait
 *    for it. It also waits for the writes of the analyses, which it does not read: such a write, ending later, would take
 *    a newer value of its key out of the tab's memory (forget).
 *  - A deletion (`newVersion` null): no newer version is there, so nothing is refused, and the page says nothing. Its
 *    next call opens the store anew, after the deletion, and finds the records gone, as when another tab deletes them. */
function giveWay(d: IDBDatabase, newVersion: number | null) {
  if (newVersion === null) {
    db = null;
    d.close();
    return;
  }
  db = new Promise<StoreFailure>(resolve => {
    const found = new Map<string, Map<string, unknown>>(), end = () => { last = found; resolve("newerTab"); };
    try {
      const names = [STORES.games, STORES.branches], tx = d.transaction(Object.values(STORES), "readonly");
      for (const name of names) {
        const s = tx.objectStore(name), keys = s.getAllKeys(), values = s.getAll();
        values.onsuccess = () => { found.set(name, new Map(keys.result.map((k, i) => [String(k), values.result[i]]))); };
      }
      tx.oncomplete = tx.onabort = end;
    } catch {
      end();
    }
    d.close();
  });
  refused("newerTab");
}
/** A store's entries as the page last read them (`last`), in key order, or null: the store gave no answer. Each read of
 *  `last` gives a copy, as the browser's reads do. */
const lastOf = <T>(store: string): [string, T][] | null => {
  const rows = last?.get(store);
  return rows ? (structuredClone([...rows]) as [string, T][]) : null;
};
/** One record as the page last read it (`last`), or null: the store gave no answer. */
const lastValue = (store: string, key: string): Answer => {
  const rows = last?.get(store);
  return rows ? { value: structuredClone(rows.get(key)) } : null;
};

/** A change of a record: the new value from the one before (undefined: no record), or undefined to leave it as it is.
 *  It changes nothing in place, and it can run more than once. */
type Change = (value: unknown) => unknown;
/** A record that the tab's memory holds: its value as the tab last had it, why (TabOnly), whether the store has held a
 *  value of its key (`stored`: an older one, or another tab's), and the changes that the store lacks, in their order.
 *  `owner`: the store of the record that it belongs to (dbUpdate), if any. `beside`: it follows the next write of its
 *  owner that the store keeps. */
interface Row extends TabOnly { value: unknown; stored: boolean; changes: Change[]; owner?: string; beside?: boolean }
/** What the browser gave for a record of the store (none: undefined), or null when it gave no answer. */
type Answer = { value: unknown } | null;
/** The tab's memory in the store's place: for each store, the records that the browser did not keep in this page's
 *  visit. Its values are copies, as the store's are: a read gives a new copy. */
const tab = new Map<string, Map<string, Row>>();
const tabRows = (store: string) => tab.get(store) ?? tab.set(store, new Map()).get(store)!;
const apply = (value: unknown, changes: Change[]) => changes.reduce((v, change) => change(v) ?? v, value);
/** A record as the memory's `row` of it and the store's own value `stored` give it now: the row's changes, made to that.
 *  None for a record that the store had and that is deleted meanwhile, also one that another tab kept after this tab's
 *  refusal (the row then notes that the store has it). The store's own where the memory has no row. */
function present(row: Row | undefined, stored: unknown): unknown {
  if (!row) return stored;
  if (stored !== undefined) row.stored = true;
  return row.stored && stored === undefined ? undefined : apply(stored, row.changes);
}
/** A record as a reader gets it (present), with a copy of what the memory holds. Where the store gave no answer, the
 *  row's value stands as the tab last had it. */
const shown = (row: Row | undefined, answer: Answer) =>
  (row ? structuredClone(answer ? present(row, answer.value) : row.value) : answer?.value);
/** A check for a change that can run more than once (dbUpdate): whether a value is the one of the check's first call, by
 *  its JSON text. A change that waits in the memory so gives way to a newer value that another tab wrote meanwhile. */
export function asFirstSeen(): (now: unknown) => boolean {
  let first: string | undefined, seen = false;
  return now => {
    const text = JSON.stringify(now);
    if (!seen) { first = text; seen = true; }
    return text === first;
  };
}
/** The browser's refusals in this page's visit, each reason once, in the order that they came. */
const refusals = new Set<StoreFailure>();
const listeners = new Set<(why: StoreFailure) => void>();
function refused(why: StoreFailure) {
  if (refusals.has(why)) return;
  refusals.add(why);
  for (const listen of listeners) listen(why);
}

/** Hears each reason of the browser's refusals of the store in this page's visit once, at once those that came already.
 *  The site's analytics count the first (store_refused), and the site's frame says when a newer version of the site has
 *  the store ("newerTab"), which can come after another one, such as a full store (@abstractclass/site's
 *  newerTab.svelte.ts). Answers the call that stops it. */
export function onRefusal(listen: (why: StoreFailure) => void): () => void {
  listeners.add(listen);
  for (const why of refusals) listen(why);
  return () => listeners.delete(listen);
}

/** Hears of the record `key` of `store`. `lost`: the record was deleted meanwhile, and the changes went with it. */
type KeptListener = (store: string, key: string, lost: boolean) => void;
const keptListeners = new Set<KeptListener>();
/** Hears each record that the memory held and that it lets go, because the store has kept a write of this tab that took
 *  all its changes along. The records that wait beside it come first (bringBeside), and the listener hears them first.
 *  It also hears a record whose changes go because its owner was deleted meanwhile (`lost`; dropBeside). It hears nothing
 *  while the memory still holds a change of the record, nor of this tab's own delete, nor of another tab's write.
 *  Answers the call that stops it. */
export function onKept(listen: KeptListener): () => void {
  keptListeners.add(listen);
  return () => keptListeners.delete(listen);
}
const tell = (store: string, key: string, lost: boolean) => { for (const listen of keptListeners) listen(store, key, lost); };

/** Whether the tab's memory holds a record: a load of the page would lose it
 *  (@abstractclass/site/tabPage.svelte.ts). */
export const holdsTabOnly = () => [...tab.values()].some(rows => rows.size > 0);

/** Why a record is in the tab's memory alone: why the browser did not keep it (`why`), and whether that was a fault
 *  (`fault`, a write that failed for another reason than a refusal) or the browser's refusal. */
export interface TabOnly { why: StoreFailure; fault: boolean }

/** Why the record `key` of `store` is in this tab alone, when the browser did not keep it and the store has no older
 *  value of it, else null. */
export function tabOnly(store: string, key: string): TabOnly | null {
  const row = tab.get(store)?.get(key);
  return row && !row.stored ? { why: row.why, fault: row.fault } : null;
}

/** Why the store lacks a change of the record `key` of `store` that this tab holds, when the store has an older value
 *  of it, else null. */
export function tabChange(store: string, key: string): TabOnly | null {
  const row = tab.get(store)?.get(key);
  return row?.stored ? { why: row.why, fault: row.fault } : null;
}

/** Why this page has no store: it did not open in the visit, or it closed for a newer version of the site ("newerTab").
 *  Null while it is open. A record that the memory held before a load of the page is gone then. */
export async function refusedAtOpen(): Promise<StoreFailure | null> {
  const d = await openDb();
  return typeof d === "string" ? d : null;
}

/** Why the store did not keep a value: the browser's storage for the site is full ("full"), or another tab of the site
 *  holds an older version of the store open, so that this page cannot open it ("otherTab"), or a newer version of the
 *  site has the store, so that this page has closed it or cannot open it ("newerTab"), or the browser opens no store for
 *  the site, or the write failed in another way ("blocked"). */
export type StoreFailure = "full" | "otherTab" | "newerTab" | "blocked";
/** The names of the browser's error for a write refused for space: QuotaExceededError, and an older Firefox's own. */
const QUOTA_NAMES = ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"];

/** Why the store failed, from the browser's error. A full store ends a write, or the open of a new database, with
 *  QuotaExceededError: the name in Chromium, Firefox and WebKit, also where it is now its own subclass of DOMException.
 *  An open of an older version than the database has fails with VersionError: this page, of an older version of the site,
 *  first asked for the store after a newer one had it. Every other error (SecurityError or InvalidStateError when the
 *  browser opens no store, UnknownError) is "blocked". */
const failure = (error: unknown): StoreFailure => {
  const name = error instanceof DOMException ? error.name : "";
  return QUOTA_NAMES.includes(name) ? "full" : name === "VersionError" ? "newerTab" : "blocked";
};

/** Why a call of attempt failed: StoreFailure, whether the page has no store (`atOpen`, refusedAtOpen), and whether the
 *  browser could not copy a value (`uncopyable`). */
type Failed = { failure: StoreFailure; atOpen?: boolean; uncopyable?: boolean };

/** Runs requests in one transaction, on `store` and the stores `also`: `body` sends them, and the getter it gives reads
 *  their results once the transaction completes. Answers the results, or why storage failed (Failed). A value that the
 *  browser cannot copy (a Svelte state proxy: give $state.raw or $state.snapshot) fails as "blocked", and the console
 *  shows the error: the fault is in the code, not in the storage. A request that throws later, in an answer's handler,
 *  goes to `fail`.
 *  A connection that the browser closed by itself begins no transaction (InvalidStateError), and the page would keep
 *  nothing more: the call then opens the store again, once (`again`). WebKit closes the connection of a page that it keeps
 *  for Back, when another page asks for a newer version, and the page hears no `versionchange`
 *  (IDBConnectionProxy::fireVersionChangeEvent). The new open then says that a newer version has the store. */
async function attempt<T>(store: string, mode: IDBTransactionMode,
                          body: (s: IDBObjectStore, tx: IDBTransaction, fail: (e: unknown) => void) => () => T,
                          also: string[] = [], again = true): Promise<{ value: T } | Failed> {
  const opened = openDb(), d = await opened;
  if (typeof d === "string") return { failure: d, atOpen: true };
  let tx: IDBTransaction;
  try {
    tx = d.transaction([store, ...also], mode);
  } catch (e) {
    if (!again || !(e instanceof DOMException) || e.name !== "InvalidStateError") return { failure: failure(e) };
    if (db === opened) db = null; // else another call has opened it again
    return attempt(store, mode, body, also, false);
  }
  return new Promise(resolve => {
    const fail = (e: unknown) => {
      const uncopyable = e instanceof DOMException && e.name === "DataCloneError";
      if (uncopyable) uncopied(e);
      resolve({ failure: failure(e), uncopyable });
    };
    try {
      const result = body(tx.objectStore(store), tx, fail);
      tx.oncomplete = () => resolve({ value: result() });
      // A request's own error reaches the transaction before the transaction aborts, while tx.error is still null
      // (IndexedDB's "fire an error event"): WebKit fails a put over the quota so. Chromium aborts the transaction.
      tx.onerror = event => resolve({ failure: failure(tx.error ?? (event.target as IDBRequest).error) });
      tx.onabort = () => resolve({ failure: failure(tx.error) });
    } catch (e) {
      fail(e);
    }
  });
}

/** Runs requests as attempt does. Answers `fallback` when storage fails. */
async function run<T>(store: string, mode: IDBTransactionMode, body: (s: IDBObjectStore, tx: IDBTransaction) => () => T, fallback: T,
                      also: string[] = []): Promise<T> {
  const outcome = await attempt(store, mode, body, also);
  return "value" in outcome ? outcome.value : fallback;
}
/** A body of one request, whose result is the answer. */
const one = <T>(request: (s: IDBObjectStore) => IDBRequest) => (s: IDBObjectStore) => {
  const req = request(s);
  return () => req.result as T;
};
/** Reads one record of the store alone, without the memory: as the page last read it, once it closed the store for a
 *  newer version (`last`). */
async function ask(store: string, key: string): Promise<{ value: unknown } | Failed> {
  const outcome = await attempt(store, "readonly", one<unknown>(s => s.get(key)));
  return "value" in outcome ? outcome : lastValue(store, key) ?? outcome;
}
const answerOf = (outcome: { value: unknown } | Failed): Answer => ("value" in outcome ? outcome : null);

const byKey = (a: [string, unknown], b: [string, unknown]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
/** The store's entries joined with the memory's, in key order: a key in both gives one value (shown). `stored` null: the
 *  store gave no answer. The store's entries as they are when the memory holds none of `store`. */
function joined<T>(stored: [string, T][] | null, store: string, wanted: (key: string) => boolean = () => true): [string, T][] {
  const held = [...(tab.get(store) ?? [])].filter(([key]) => wanted(key));
  if (!held.length) return stored ?? [];
  const all = new Map<string, unknown>(stored);
  for (const [key, row] of held) {
    const value = shown(row, stored && { value: all.get(key) });
    if (value === undefined) all.delete(key); else all.set(key, value);
  }
  return ([...all] as [string, T][]).sort(byKey);
}

/** A value of a store (none: undefined), and whether the browser failed to read it (`unread`): the store can then hold
 *  a value that nobody has seen, also where the tab's memory gives one, and a caller that writes the record back must
 *  not take it for missing. A store that did not open is no failed read: the tab's memory takes its place for the
 *  visit. */
export async function dbRead<T>(store: string, key: string): Promise<{ value: T | undefined; unread: boolean }> {
  const outcome = await ask(store, key);
  return { value: shown(tab.get(store)?.get(key), answerOf(outcome)) as T | undefined,
           unread: !("value" in outcome) && !outcome.atOpen };
}
/** A value of a store, for a caller that only shows it: undefined where there is none, and when the browser fails to
 *  read it (dbRead tells the two apart). */
export const dbGet = async <T>(store: string, key: string): Promise<T | undefined> => (await dbRead<T>(store, key)).value;
/** A store's keys and values, in key order: its keys and its values read in one transaction, which both give in key
 *  order, joined with the tab's memory. None when storage fails and the memory holds none. */
export const dbEntries = async <T>(store: string) => joined(await run<[string, T][] | null>(store, "readonly", s => {
  const keys = s.getAllKeys(), values = s.getAll();
  return () => keys.result.map((k, i): [string, T] => [String(k), values.result[i] as T]);
}, null) ?? lastOf<T>(store), store);
/** A store's keys, without its values, with the keys that the tab's memory holds: each key once. None when storage
 *  fails and the memory holds none. */
export async function dbKeys(store: string): Promise<IDBValidKey[]> {
  const stored = await run<IDBValidKey[] | null>(store, "readonly", one(s => s.getAllKeys()), null)
    ?? (last?.has(store) ? [...last.get(store)!.keys()] : undefined);
  const rows = tab.get(store);
  if (!rows?.size) return stored ?? [];
  // A key that the store had and lacks now was deleted meanwhile (present)
  const held = [...rows].filter(([, row]) => !stored || !row.stored).map(([key]) => key);
  return [...new Set([...(stored ?? []).map(String), ...held])].sort();
}
/** The keys and values of a store whose key `wanted` takes, in key order, joined with the tab's memory: the other
 *  values are not read. None when storage fails and the memory holds none. */
export const dbEntriesWhere = async <T>(store: string, wanted: (key: string) => boolean) =>
  joined(await run<[string, T][] | null>(store, "readonly", s => {
    const out: [string, T][] = [];
    const req = s.openKeyCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return;
      const key = String(c.key);
      if (wanted(key)) { const get = s.get(c.key); get.onsuccess = () => out.push([key, get.result as T]); }
      c.continue();
    };
    return () => out.sort(byKey);
  }, null) ?? lastOf<T>(store)?.filter(([key]) => wanted(key)) ?? null, store, wanted);
/** Several values of a store, read in one transaction: undefined where a key has none, and for every key when storage
 *  fails. The tab's memory gives the values that it holds. */
export async function dbGetMany<T>(store: string, keys: string[]): Promise<(T | undefined)[]> {
  if (!keys.length) return [];
  const stored = await run<(T | undefined)[] | null>(store, "readonly", s => {
    const reqs = keys.map(k => s.get(k));
    return () => reqs.map(r => r.result as T | undefined);
  }, null);
  const rows = tab.get(store);
  return keys.map((k, i) => shown(rows?.get(k), stored ? { value: stored[i] } : lastValue(store, k)) as T | undefined);
}

/** Keeps the rows that `make` gives, of `store`, in the tab's memory after the failure `outcome`: the browser's refusal
 *  (the page has no store, or a write was refused for space), or a fault. A refusal goes to its listeners (onRefusal),
 *  and a fault does not. `make` copies the values. Answers whether the memory holds the rows: not when the browser cannot
 *  copy a value (a fault in the code, which the console shows). */
function keepInTab(store: string, make: () => [string, Omit<Row, "why" | "fault">][], { failure: why, atOpen }: Failed): boolean {
  const fault = !atOpen && why !== "full";
  let rows: ReturnType<typeof make>;
  try {
    rows = make();
  } catch (e) {
    uncopied(e);
    return false;
  }
  for (const [key, row] of rows) tabRows(store).set(key, { ...row, why, fault });
  if (!fault) refused(why);
  return true;
}
const uncopied = (e: unknown) => console.error("storage: a value the browser cannot copy", e);
/** Whether the store holds an older value of a record whose write failed: by its answer after that, `older`, else as the
 *  memory's row noted it. A game kept before stays kept when a later change of it fails. */
const holdsOlder = (older: Answer, row: Row | undefined) => (older ? older.value !== undefined : !!row?.stored);
/** The change of a record to the whole value `copy`. It stands while the store holds what it held after the failure
 *  (`older`), and gives way to a newer value that another tab wrote. After a failed read, the store's first answer counts
 *  as what it held. */
function whole(copy: unknown, older: Answer): Change {
  const same = asFirstSeen();
  if (older) same(older.value);
  return now => (same(now) ? copy : undefined);
}
/** The change to `copy` over every value of the store. */
const always = (copy: unknown): Change => () => copy;
/** Takes `keys` out of the tab's memory: the store kept their newer values. */
function forget(store: string, keys: string[]) {
  const rows = tab.get(store);
  if (rows?.size) for (const key of keys) rows.delete(key);
}

/** The stores of the memory's records that wait beside the record `key` of `owner` (dbUpdate, `beside`). */
const besideOf = (owner: string, key: string) =>
  [...tab].filter(([, rows]) => rows.get(key)?.beside && rows.get(key)!.owner === owner).map(([store]) => store);
/** Sends to the store the changes that wait in the memory for `store`'s record `key`, beside its owner's. */
const follow = (store: string, key: string, owner: string) => dbUpdate(store, key, () => undefined, owner, true);
/** Sends to the store the records that wait beside the record `key` of `owner`, once the store has kept that one. A
 *  write of its own for each, which the owner's answer does not wait for: the owner stays kept when the store refuses
 *  them, and they then wait for its next write. Answers their end. */
const bringBeside = (owner: string, key: string) => Promise.all(besideOf(owner, key).map(store =>
  follow(store, key, owner).catch(e => console.error("storage: a change that waited beside its owner", e))));
/** Takes the record `key` of `store` out of the memory, whose owner was deleted meanwhile: its changes are lost (onKept). */
const lose = (store: string, key: string) => { if (tab.get(store)?.delete(key)) tell(store, key, true); };
/** Takes out of the memory the records that belong to the record `key` of `owner`, which is not there: it was deleted
 *  meanwhile, and a later record of that key does not bring them back. */
const dropBeside = (owner: string, key: string) => {
  for (const [store, rows] of tab) if (rows.get(key)?.owner === owner) lose(store, key);
};
/** Takes the record `key` of `store` out of the memory, whose changes the store has kept or `lost` (KeptListener). Then
 *  come the records that wait beside it, and then the listeners hear it (onKept). */
function letGo(store: string, key: string, lost = false) {
  const held = tab.get(store)?.has(key);
  forget(store, [key]);
  const brought = bringBeside(store, key);
  if (held) void brought.then(() => tell(store, key, lost));
}

/** The calls of dbKeep, dbUpdate and dbDelete so far: each takes the next number. */
let calls = 0;
const idOf = (store: string, key: string) => `${store} ${key}`;
/** The latest call of dbKeep for each record (idOf), until it ends. */
const latest = new Map<string, number>();
/** The latest delete of each record (idOf) that the browser took, by its call. */
const removals = new Map<string, number>();
/** Whether the browser took a delete of the record that was called after `call`: a refused write of `call` goes with it. */
const removedSince = (call: number, store: string, key: string) => (removals.get(idOf(store, key)) ?? 0) > call;
/** Puts a value. Answers null when the browser kept it, else why not (StoreFailure). After a refusal or a fault the tab's
 *  memory holds it (tabOnly), unless the browser cannot copy it, or a later call for the same record came meanwhile: the
 *  tab's newer value then stands, in the store or in the memory, or the record stays deleted (removedSince). */
export async function dbKeep(store: string, key: string, value: unknown): Promise<StoreFailure | null> {
  const id = idOf(store, key), call = ++calls;
  latest.set(id, call);
  try {
    const outcome = await attempt(store, "readwrite", one(s => s.put(value, key)));
    if ("value" in outcome) { letGo(store, key); return null; }
    if (outcome.uncopyable) return outcome.failure; // the memory cannot copy it either, and the console showed why
    // Its value, and not its key alone (getKey): `whole` tells another tab's newer value by it
    const older = answerOf(await ask(store, key));
    if (latest.get(id) !== call || removedSince(call, store, key)) return outcome.failure;
    const held = keepInTab(store, () => {
      const copy = structuredClone(value);
      return [[key, { value: copy, stored: holdsOlder(older, tab.get(store)?.get(key)), changes: [whole(copy, older)] }]];
    }, outcome);
    return held ? outcome.failure : "blocked";
  } finally {
    if (latest.get(id) === call) latest.delete(id);
  }
}
/** Puts a value, as dbKeep does. Answers whether the browser kept it. */
export const dbPut = async (store: string, key: string, value: unknown) => (await dbKeep(store, key, value)) === null;
/** Changes the record `key` of `store` by `change`, which gives its new value from the one that the store holds then
 *  (undefined: no record), or undefined to leave it as it is. One transaction reads and writes, so that two changes at
 *  one moment, of two tabs too, both stay. The changes that the tab's memory holds of the record go before it. `change`
 *  can run more than once, and changes nothing in place. Answers as dbKeep: null when the browser kept the record, also
 *  when nothing changed. After a refusal or a fault the tab's memory holds the change (tabOnly), where it gives a
 *  value. `owner`: the store whose record of the same key this one belongs to (a game, for its variations). The same
 *  transaction reads it: where it is gone, nothing is written, and the memory's changes go too. Where the tab's memory
 *  alone has it, the change is written all the same: a player's own change is kept where it can be. With `beside`, for
 *  a change that is nothing without its owner (an import's variations: the file still has them), it waits in the memory,
 *  as after the owner's own failure, which is the answer. It follows the next write of the owner that the store keeps.
 *  A refused change goes with a delete that was called after it (removedSince), and with its owner (dropBeside). */
export async function dbUpdate<T>(store: string, key: string, change: (value: T | undefined) => T | undefined,
                                  owner?: string, beside = false): Promise<StoreFailure | null> {
  const own = change as Change, call = ++calls;
  let sent: Change[] = [], gone = false, lost = false;
  let alone = null as StoreFailure | null; // why the memory alone has the owner, where the change waits beside it
  let thrown = null as { error: unknown } | null; // the change's own error, which is the caller's
  const outcome = await attempt(store, "readwrite", (s, tx, fail) => {
    const owned = owner ? tx.objectStore(owner).get(key) : null, get = s.get(key); // the answers come in this order
    get.onsuccess = () => {
      gone = !!owned && present(tab.get(owner!)?.get(key), owned.result) === undefined;
      if (gone) return;
      alone = (beside && tabOnly(owner!, key)?.why) || null;
      if (alone) return;
      const row = tab.get(store)?.get(key);
      sent = row?.changes ?? [];
      let next: unknown;
      try {
        const before = present(row, get.result);
        lost = before === undefined;
        if (lost) dropBeside(store, key);
        next = own(before) ?? before;
      } catch (error) {
        thrown = { error };
        tx.abort();
        return;
      }
      try {
        if (next !== undefined && next !== get.result) s.put(next, key);
      } catch (e) { // which the event's handler would hide
        fail(e);
        tx.abort();
      }
    };
    return () => null;
  }, owner ? [owner] : []);
  if (thrown) throw thrown.error;
  // With no store, the memory and the page's last read of the store tell whether the owner is there. A newer version's
  // store that this page did not read as it closed (`last`) can hold the owner, so the memory then keeps the change
  if (owner && "atOpen" in outcome && outcome.atOpen && (outcome.failure !== "newerTab" || last?.has(owner)))
    gone = present(tab.get(owner)?.get(key), last?.get(owner)?.get(key)) === undefined;
  if (gone) {
    lose(store, key);
    return null;
  }
  const failed: Failed | null = !("value" in outcome) ? outcome : alone && { failure: alone };
  if (!failed) {
    // A change that came to the memory after this transaction read it stays there
    const row = tab.get(store)?.get(key), left = row?.changes.filter(c => !sent.includes(c));
    if (left?.length) { row!.changes = left; void bringBeside(store, key); } else letGo(store, key, lost);
    return null;
  }
  if (failed.uncopyable) return failed.failure;
  // The memory's row is read after the store's answer, with the changes that other calls added meanwhile
  const older = answerOf(await ask(store, key)), row = tab.get(store)?.get(key);
  if (removedSince(call, store, key)) return failed.failure;
  // The changes of a record that the store had and that is deleted meanwhile go with it
  const earlier = row?.stored && older && older.value === undefined ? [] : row?.changes ?? [];
  const before = older ? apply(older.value, earlier) : row?.value;
  if (older && before === undefined) dropBeside(store, key); // a fault's transaction gave no answer
  const value = own(before);
  if (value === undefined) return failed.failure;
  const held = keepInTab(store, () => [[key, {
    value: structuredClone(value), stored: holdsOlder(older, row), changes: [...earlier, own],
    owner: owner ?? row?.owner, beside: beside || row?.beside,
  }]], failed);
  // The store kept the owner while this change was on its way here: the change follows it
  if (held && alone && !tab.get(owner!)?.has(key)) return follow(store, key, owner!);
  return held ? failed.failure : "blocked";
}
/** Removes a key's value, from the store and from the tab's memory. Answers whether the value is gone: the browser
 *  removed it, or the memory alone held it. When the browser fails to remove a value of its own, the answer is false,
 *  and the memory keeps its later change of it: the record stays as it was. `later` "drop" takes that change out of the
 *  memory all the same, for a value that no page reads any more (a deleted game's variations). */
export async function dbDelete(store: string, key: string, later: "keep" | "drop" = "keep") {
  const row = tab.get(store)?.get(key), alone = !!row && !row.stored, call = ++calls;
  // A row that waits for no answer goes at once, so that a change which comes meanwhile does not bring it back
  if (alone || later === "drop") forget(store, [key]);
  const removed = (await run<undefined | false>(store, "readwrite", one(s => s.delete(key)), false)) !== false;
  // Also a row that a write called before the delete has put there meanwhile. A later write's row comes after this
  if (removed) { forget(store, [key]); removals.set(idOf(store, key), call); }
  // The store can hold a lone row's record by now: it took a change that this tab had sent, or another tab's write.
  // A read that fails too finds none: the store most likely never had it
  return removed || (alone && (await dbGet(store, key)) === undefined);
}
/** Removes the values of a store whose key `wanted` takes, in one transaction that reads the keys and removes them.
 *  Answers whether the browser removed them: false when storage fails, and when the read of the keys fails. */
export const dbDeleteWhere = (store: string, wanted: (key: string) => boolean) =>
  dbReadThenDelete(store, [], keys => keys.filter(wanted));
/** Reads every entry of the stores `read` (by store, in key order) and the keys of `store`, then removes the keys of
 *  `store` that `choose` takes from them. One transaction reads and removes, so that no write comes between. Answers
 *  whether the browser removed them: false when storage fails, and when `choose` throws. Also false when the page has no
 *  store: the memory lets the chosen keys go, and the store can still hold records that `choose` would take. */
export async function dbReadThenDelete(store: string, read: string[],
                                       choose: (keys: string[], entries: Record<string, [string, unknown][]>) => Iterable<string>) {
  const inTab = [store, ...read].some(name => tab.get(name)?.size);
  if (!inTab) return run<boolean>(store, "readwrite", (s, tx) => {
    const entries: Record<string, [string, unknown][]> = {};
    for (const name of read) {
      const r = tx.objectStore(name), keys = r.getAllKeys(), values = r.getAll();
      values.onsuccess = () => { entries[name] = keys.result.map((k, i) => [String(k), values.result[i]]); };
    }
    // The requests of a transaction end in the order they were made: the keys come after the entries.
    const req = s.getAllKeys();
    req.onsuccess = () => { for (const key of choose(req.result.map(String), entries)) s.delete(key); };
    return () => true;
  }, false, read);
  // The tab's memory holds records: `choose` reads the store's records joined with the memory's, and the keys chosen
  // go from both. The memory's go once the store's transaction completes, or at once when the page has no store.
  const fromTab: string[] = [];
  const pick = (stored: string[], entries: Record<string, [string, unknown][]>) => {
    for (const name of read) entries[name] = joined(entries[name] ?? null, name);
    const held = tab.get(store) ?? new Map();
    const chosen = [...choose([...new Set([...stored, ...held.keys()])].sort(), entries)];
    fromTab.push(...chosen.filter(key => held.has(key)));
    const inStore = new Set(stored);
    return chosen.filter(key => inStore.has(key));
  };
  const endInTab = () => { forget(store, fromTab); return true; };
  if (await refusedAtOpen()) {
    try { pick([], {}); } catch { return false; }
    endInTab();
    return false;
  }
  return run<boolean>(store, "readwrite", (s, tx) => {
    const entries: Record<string, [string, unknown][]> = {};
    for (const name of read) {
      const r = tx.objectStore(name), keys = r.getAllKeys(), values = r.getAll();
      values.onsuccess = () => { entries[name] = keys.result.map((k, i) => [String(k), values.result[i]]); };
    }
    const req = s.getAllKeys();
    req.onsuccess = () => { for (const key of pick(req.result.map(String), entries)) s.delete(key); };
    return endInTab;
  }, false, read);
}
/** Puts several values in one transaction. Answers how many the browser kept: all, or none when storage fails. After a
 *  refusal or a fault the tab's memory holds them all, and the answer counts them, unless the browser cannot copy one
 *  of them. It writes the store of the analyses alone, which own no other record. A put of a store of owners (the
 *  games) has to call bringBeside too, as dbKeep and dbUpdate do (letGo): else what waits beside a game stays in the
 *  memory. */
export async function dbPutMany(store: string, entries: [string, unknown][]): Promise<number> {
  if (!entries.length) return 0;
  const outcome = await attempt(store, "readwrite", s => {
    for (const [key, value] of entries) s.put(value, key);
    return () => entries.length;
  });
  if ("value" in outcome) { forget(store, entries.map(([key]) => key)); return outcome.value; }
  if (outcome.uncopyable) return 0;
  // Always over the store's value, with no read of it: a result's key names its position, its search and its depth, so
  // that two values of one key are as good
  const held = keepInTab(store, () => entries.map(([key, value]) => {
    const copy = structuredClone(value);
    return [key, { value: copy, stored: holdsOlder(null, tab.get(store)?.get(key)), changes: [always(copy)] }];
  }), outcome);
  return held ? entries.length : 0;
}
