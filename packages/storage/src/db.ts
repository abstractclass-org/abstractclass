// The site's store in the browser (IndexedDB): analyses (@abstractclass/analysis/cache.ts), the player's games
// (@abstractclass/analysis/games.ts), and the variations a player adds to a game's review
// (@abstractclass/analysis/analysis.svelte.ts). A player's data lives here until a server exists
// (docs/design/04-product-shape.md, item 1). When the browser refuses the store, the tab keeps the data in memory
// (`tab`), so that the site works as usual until the tab closes or the page loads again:
// - The store does not open (blocked site data, an older private window): every call reads and writes the memory.
// - A write that the browser refuses for space (a full store) goes to the memory, as the change that it makes to the
//   store's record. A read makes that change to the record as the store has it now, so it joins the store's records and
//   the memory's, by key, each key once. A later write that the store keeps takes the key out of the memory.
// - A write that fails in another way (an error of the browser, such as UnknownError) is a fault, not a refusal: it
//   still fails and says why (dbKeep answers it), and the memory holds its values too, marked as a fault. A fault is
//   no refusal of the store (onRefusal hears none).
// A record that a caller reads to write it back changes by dbUpdate: one transaction reads and writes it, so that no
// change of another tab is lost between the two. It makes the memory's changes of the record first, on the store's
// record as it is then, so that no old value goes over a newer one. A record that the store had and that is deleted
// meanwhile stays deleted.
// dbRead tells a read that failed from a record that is not there: a caller that later writes over the record asks it.
// The memory never deletes or clears a record of the store, and only a caller's own write changes one. A value that the
// browser cannot copy keeps nothing, in the store or in the memory, and the console shows the error: the fault is in
// the code. tabOnly tells whether the memory holds a record, and why.
//
// Versions: 1 had the analyses. 2 adds the games. 3 adds the variations (`branches`). An upgrade only adds stores, so data is never
// lost.

/** The database's name: the browser tests open the database by it. */
export const NAME = "learn-enclosure";
const VERSION = 3;
export const STORES = { analysis: "analysis", games: "games", branches: "branches" } as const;
let db: Promise<IDBDatabase | StoreFailure> | null = null;

/** Opens the store once: the database, or why the browser opens none (StoreFailure). A store that does not open is a
 *  refusal: the tab's memory takes its place (`refused`). */
function openDb(): Promise<IDBDatabase | StoreFailure> {
  db ??= new Promise<IDBDatabase | StoreFailure>(resolve => {
    try {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        for (const store of Object.values(STORES))
          if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(failure(req.error));
      req.onblocked = () => resolve("blocked");
    } catch (e) {
      resolve(failure(e));
    }
  }).then(d => {
    if (typeof d === "string") refused(d);
    return d;
  });
  return db;
}

/** A change of a record: the new value from the one before (undefined: no record), or undefined to leave it as it is.
 *  It changes nothing in place, and it can run more than once. */
type Change = (value: unknown) => unknown;
/** A record that the tab's memory holds: its value as the tab last had it, why (TabOnly), whether the store holds an
 *  older value of its key (`stored`), the changes that the store lacks, in their order, and whether they were made with
 *  no answer of the store on its own value (`unread`). */
interface Row extends TabOnly { value: unknown; stored: boolean; changes: Change[]; unread: boolean }
/** The tab's memory in the store's place: for each store, the records that the browser did not keep in this page's
 *  visit. Its values are copies, as the store's are: a read gives a new copy. */
const tab = new Map<string, Map<string, Row>>();
const tabRows = (store: string) => tab.get(store) ?? tab.set(store, new Map()).get(store)!;
const apply = (value: unknown, changes: Change[]) => changes.reduce((v, change) => change(v) ?? v, value);
/** The value of `row` now that the store holds `stored`: its changes, made to that. None for a record that the store
 *  had and that is deleted meanwhile. */
const present = (row: Row, stored: unknown) => (row.stored && stored === undefined ? undefined : apply(stored, row.changes));
/** The browser's first refusal in this page's visit, or null. */
let refusal: StoreFailure | null = null;
const listeners = new Set<(why: StoreFailure) => void>();
function refused(why: StoreFailure) {
  if (refusal) return;
  refusal = why;
  for (const listen of listeners) listen(why);
}

/** Hears the browser's first refusal of the store in this page's visit, at once when it came already: the site's
 *  analytics count it (store_refused). Answers the call that stops it. */
export function onRefusal(listen: (why: StoreFailure) => void): () => void {
  listeners.add(listen);
  if (refusal) listen(refusal);
  return () => listeners.delete(listen);
}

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

/** Why the store did not open in this page's visit (StoreFailure), or null when it opened. A record that the memory
 *  held before a load of the page is gone then. */
export async function refusedAtOpen(): Promise<StoreFailure | null> {
  const d = await openDb();
  return typeof d === "string" ? d : null;
}

/** Why the store did not keep a value: the browser's storage for the site is full ("full"), or the browser opens no
 *  store for the site, or the write failed in another way ("blocked"). */
export type StoreFailure = "full" | "blocked";
/** The names of the browser's error for a write refused for space: QuotaExceededError, and an older Firefox's own. */
const QUOTA_NAMES = ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"];

/** Why the store failed, from the browser's error. A full store ends a write, or the open of a new database, with
 *  QuotaExceededError: the name in Chromium, Firefox and WebKit, also where it is now its own subclass of DOMException.
 *  Every other error (SecurityError or InvalidStateError when the browser opens no store, UnknownError) is "blocked". */
const failure = (error: unknown): StoreFailure =>
  error instanceof DOMException && QUOTA_NAMES.includes(error.name) ? "full" : "blocked";

/** Why a call of attempt failed: StoreFailure, whether the store did not open (`atOpen`), and whether the browser could
 *  not copy a value (`uncopyable`). */
type Failed = { failure: StoreFailure; atOpen?: boolean; uncopyable?: boolean };

/** Runs requests in one transaction, on `store` and the stores `also`: `body` sends them, and the getter it gives reads
 *  their results once the transaction completes. Answers the results, or why storage failed (Failed). A value that the
 *  browser cannot copy (a Svelte state proxy: give $state.raw or $state.snapshot) fails as "blocked", and the console
 *  shows the error: the fault is in the code, not in the storage. */
async function attempt<T>(store: string, mode: IDBTransactionMode,
                          body: (s: IDBObjectStore, tx: IDBTransaction) => () => T,
                          also: string[] = []): Promise<{ value: T } | Failed> {
  const d = await openDb();
  if (typeof d === "string") return { failure: d, atOpen: true };
  return new Promise(resolve => {
    try {
      const tx = d.transaction([store, ...also], mode);
      const result = body(tx.objectStore(store), tx);
      tx.oncomplete = () => resolve({ value: result() });
      // A request's own error reaches the transaction before the transaction aborts, while tx.error is still null
      // (IndexedDB's "fire an error event"): WebKit fails a put over the quota so. Chromium aborts the transaction.
      tx.onerror = event => resolve({ failure: failure(tx.error ?? (event.target as IDBRequest).error) });
      tx.onabort = () => resolve({ failure: failure(tx.error) });
    } catch (e) {
      const uncopyable = e instanceof DOMException && e.name === "DataCloneError";
      if (uncopyable) uncopied(e);
      resolve({ failure: failure(e), uncopyable });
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

const byKey = (a: [string, unknown], b: [string, unknown]) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
/** The store's entries joined with the memory's, in key order: a key in both gives one value, the memory's as it is now
 *  (present). `stored` null: the store gave no answer, and the memory's values stand as they are. The store's entries
 *  as they are when the memory holds none of `store`. */
function joined<T>(stored: [string, T][] | null, store: string, wanted: (key: string) => boolean = () => true): [string, T][] {
  const held = [...(tab.get(store) ?? [])].filter(([key]) => wanted(key));
  if (!held.length) return stored ?? [];
  const all = new Map<string, unknown>(stored);
  for (const [key, row] of held) {
    const value = stored ? present(row, all.get(key)) : row.value;
    if (value === undefined) all.delete(key); else all.set(key, structuredClone(value));
  }
  return ([...all] as [string, T][]).sort(byKey);
}

/** A value of a store (none: undefined), and whether the browser failed to read it (`unread`): the store can then hold
 *  a value that nobody has seen, and a caller that writes the record back must not take it for missing. A store that
 *  did not open is no failed read: the tab's memory takes its place for the visit. */
export async function dbRead<T>(store: string, key: string): Promise<{ value: T | undefined; unread: boolean }> {
  const outcome = await attempt(store, "readonly", one<T | undefined>(s => s.get(key)));
  const row = tab.get(store)?.get(key);
  if ("value" in outcome) return { value: row ? structuredClone(present(row, outcome.value)) as T : outcome.value, unread: false };
  return { value: row && structuredClone(row.value) as T, unread: !outcome.atOpen && (!row || row.unread) };
}
/** A value of a store, for a caller that only shows it: undefined where there is none, and when the browser fails to
 *  read it (dbRead tells the two apart). */
export const dbGet = async <T>(store: string, key: string): Promise<T | undefined> => (await dbRead<T>(store, key)).value;
/** A store's keys and values, in key order: its keys and its values read in one transaction, which both give in key
 *  order, joined with the tab's memory. None when storage fails and the memory holds none. */
export const dbEntries = async <T>(store: string) => joined(await run<[string, T][] | null>(store, "readonly", s => {
  const keys = s.getAllKeys(), values = s.getAll();
  return () => keys.result.map((k, i): [string, T] => [String(k), values.result[i] as T]);
}, null), store);
/** A store's keys, without its values, with the keys that the tab's memory holds: each key once. None when storage
 *  fails and the memory holds none. */
export async function dbKeys(store: string): Promise<IDBValidKey[]> {
  const stored = await run<IDBValidKey[] | null>(store, "readonly", one(s => s.getAllKeys()), null);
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
  }, null), store, wanted);
/** Several values of a store, read in one transaction: undefined where a key has none, and for every key when storage
 *  fails. The tab's memory gives the values that it holds. */
export async function dbGetMany<T>(store: string, keys: string[]): Promise<(T | undefined)[]> {
  if (!keys.length) return [];
  const stored = await run<(T | undefined)[] | null>(store, "readonly", s => {
    const reqs = keys.map(k => s.get(k));
    return () => reqs.map(r => r.result as T | undefined);
  }, null);
  const rows = tab.get(store);
  return keys.map((k, i) => {
    const row = rows?.get(k);
    return row ? structuredClone(stored ? present(row, stored[i]) : row.value) as T | undefined : stored?.[i];
  });
}

/** Keeps the rows that `make` gives, of `store`, in the tab's memory after the failure `why`: the browser's refusal, or
 *  a fault (`fault`). A refusal goes to its listeners (onRefusal), and a fault does not. Answers `why`, or "blocked"
 *  with nothing kept when the browser cannot copy a value (a fault in the code, which the console shows). */
function keepInTab(store: string, make: () => [string, Omit<Row, "why" | "fault">][], why: StoreFailure, fault: boolean): StoreFailure {
  let copies: [string, Row][];
  try {
    copies = make().map(([key, row]) => [key, { ...row, value: structuredClone(row.value), why, fault }]);
  } catch (e) {
    uncopied(e);
    return "blocked";
  }
  for (const [key, row] of copies) tabRows(store).set(key, row);
  if (!fault) refused(why);
  return why;
}
const uncopied = (e: unknown) => console.error("storage: a value the browser cannot copy", e);
/** What the store holds of `key` after a write of it failed (`outcome`): its value, or that it gave none (`unread`). */
async function afterFailure(store: string, key: string, outcome: Failed): Promise<{ value: unknown; unread: boolean }> {
  if (outcome.atOpen) return { value: undefined, unread: false };
  const read = await attempt(store, "readonly", one<unknown>(s => s.get(key)));
  return "value" in read ? { value: read.value, unread: false } : { value: undefined, unread: true };
}
/** Whether an outcome of attempt is a refusal, which the tab's memory takes: the store did not open, or a write was
 *  refused for space. */
const isRefusal = (outcome: Failed) => !!outcome.atOpen || outcome.failure === "full";
/** Takes `keys` out of the tab's memory: the store kept their newer values. */
function forget(store: string, keys: string[]) {
  const rows = tab.get(store);
  if (rows?.size) for (const key of keys) rows.delete(key);
}

/** Puts a value. Answers null when the browser kept it, else why not (StoreFailure): the player's games say why
 *  (@abstractclass/analysis/games.ts, keepGame). After a refusal or a fault the tab's memory holds it (tabOnly), unless
 *  the browser cannot copy it. */
export const dbKeep = async (store: string, key: string, value: unknown): Promise<StoreFailure | null> => {
  const outcome = await attempt(store, "readwrite", one(s => s.put(value, key)));
  if ("value" in outcome) { forget(store, [key]); return null; }
  if (outcome.uncopyable) return outcome.failure; // the memory cannot copy it either, and the console showed why
  // Whether the store holds an older value: a game kept before stays kept when a later change of it fails.
  const { value: older, unread } = await afterFailure(store, key, outcome);
  const stored = unread ? !!tab.get(store)?.get(key)?.stored : older !== undefined;
  // The value stands while the store holds what it held then, and gives way to a newer one that another tab wrote.
  // After a failed read, the store's first answer counts as what it held.
  let base = older === undefined ? undefined : JSON.stringify(older), known = !unread;
  const whole = (copy: unknown): Change => now => {
    const text = now === undefined ? undefined : JSON.stringify(now);
    if (!known) { base = text; known = true; }
    return text === base ? copy : now;
  };
  return keepInTab(store, () => [[key, { value, stored, unread: false, changes: [whole(structuredClone(value))] }]],
                   outcome.failure, !isRefusal(outcome));
};
/** Puts a value, as dbKeep does. Answers whether the browser kept it. */
export const dbPut = async (store: string, key: string, value: unknown) => (await dbKeep(store, key, value)) === null;
/** Changes the record `key` of `store` by `change`, which gives its new value from the one that the store holds then
 *  (undefined: no record), or undefined to leave it as it is. One transaction reads and writes, so that two changes at
 *  one moment, of two tabs too, both stay. The changes that the tab's memory holds of the record go before it. `change`
 *  can run more than once, and changes nothing in place. Answers as dbKeep: null when the browser kept the record, also
 *  when nothing changed. After a refusal or a fault the tab's memory holds the change (tabOnly), where it gives a
 *  value. */
export async function dbUpdate<T>(store: string, key: string, change: (value: T | undefined) => T | undefined): Promise<StoreFailure | null> {
  const own = change as Change;
  let sent: Change[] = [];
  let thrown = null as { error: unknown; byPut: boolean } | null; // in the event's handler, which would hide it
  let outcome = await attempt(store, "readwrite", (s, tx) => {
    const get = s.get(key);
    get.onsuccess = () => {
      let byPut = false;
      try {
        const row = tab.get(store)?.get(key);
        sent = row?.changes ?? [];
        const before = row ? present(row, get.result) : get.result;
        const next = own(before) ?? before;
        byPut = true;
        if (next !== undefined && next !== get.result) s.put(next, key);
      } catch (error) {
        thrown = { error, byPut };
        tx.abort();
      }
    };
    return () => null;
  });
  if (thrown) {
    if (!thrown.byPut) throw thrown.error; // the change's own error, which is the caller's
    outcome = { failure: failure(thrown.error) };
    if (thrown.error instanceof DOMException && thrown.error.name === "DataCloneError") {
      uncopied(thrown.error);
      return "blocked";
    }
  }
  const row = () => tab.get(store)?.get(key);
  if ("value" in outcome) {
    // A change that came to the memory after this transaction read it stays there
    const left = row()?.changes.filter(c => !sent.includes(c));
    if (left?.length) row()!.changes = left; else forget(store, [key]);
    return null;
  }
  const { value: older, unread } = await afterFailure(store, key, outcome), held = row();
  const kept = held?.stored && !unread && older === undefined ? undefined : held; // else the record is deleted meanwhile
  const before = unread ? kept?.value : apply(older, kept?.changes ?? []), value = own(before);
  if (value !== undefined)
    keepInTab(store, () => [[key, {
      value, stored: unread ? !!kept?.stored : older !== undefined, changes: [...(kept?.changes ?? []), own],
      unread: unread && (!kept || kept.unread),
    }]], outcome.failure, !isRefusal(outcome));
  return outcome.failure;
}
/** Removes a key's value, from the store and from the tab's memory. Answers whether the browser removed it, or the
 *  memory held it. */
export async function dbDelete(store: string, key: string) {
  const held = !!tab.get(store)?.delete(key);
  return (await run<undefined | false>(store, "readwrite", one(s => s.delete(key)), false)) !== false || held;
}
/** Removes the values of a store whose key `wanted` takes, in one transaction that reads the keys and removes them.
 *  Answers whether the browser removed them: false when storage fails, and when the read of the keys fails. */
export const dbDeleteWhere = (store: string, wanted: (key: string) => boolean) =>
  dbReadThenDelete(store, [], keys => keys.filter(wanted));
/** Reads every entry of the stores `read` (by store, in key order) and the keys of `store`, then removes the keys of
 *  `store` that `choose` takes from them. One transaction reads and removes, so that no write comes between. Answers
 *  whether the browser removed them: false when storage fails, and when `choose` throws. */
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
  // go from both. The memory's go once the store's transaction completes, or at once when the store did not open.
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
    return endInTab();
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
 *  of them. */
export async function dbPutMany(store: string, entries: [string, unknown][]): Promise<number> {
  if (!entries.length) return 0;
  const outcome = await attempt(store, "readwrite", s => {
    for (const [key, value] of entries) s.put(value, key);
    return () => entries.length;
  });
  if ("value" in outcome) { forget(store, entries.map(([key]) => key)); return outcome.value; }
  if (outcome.uncopyable) return 0;
  const rows = () => entries.map(([key, value]): [string, Omit<Row, "why" | "fault">] => {
    const copy = structuredClone(value);
    return [key, { value, stored: !!tab.get(store)?.get(key)?.stored, unread: false, changes: [() => copy] }];
  });
  return keepInTab(store, rows, outcome.failure, !isRefusal(outcome)) === outcome.failure ? entries.length : 0;
}
