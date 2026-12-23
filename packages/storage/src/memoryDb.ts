// A store in memory in IndexedDB's place, for the unit tests of the code that reads and writes the site's store
// (db.ts): Node has no IndexedDB. It answers the requests of db.ts's reads, writes and removals of values by their keys
// and of a store's keys and values (get, put, delete, getAllKeys, getAll, openKeyCursor), in transactions that complete
// after their requests: in a timer, or in `later` (a microtask, for a test that mocks the timers). It counts the reads
// of a store's keys, so that a test can tell a read of some keys from a read of every key, and it lists the keys
// written. A test can hold the writes: their transactions complete, or fail and keep nothing, when it releases them.
// It can make the store full: each write then fails as WebKit's does when the site's quota is used up. A failed write's
// request error reaches the transaction first, while the transaction's error is still null, then the transaction
// aborts with it (IndexedDB's "fire an error event"). A transaction that writes waits for the earlier ones on a store
// of its own, as IndexedDB's do, so that a test of two tabs' writes at one moment sees their real order.
// Call it before the first read or write: db.ts opens the store once. A cursor's steps answer in microtasks: a test of
// dbEntriesWhere takes the default timer, so that its transaction completes after them.

export function memoryDb(later: (step: () => void) => void = step => setTimeout(step)) {
  const stores = new Map<string, Map<IDBValidKey, unknown>>(), written = new Map<string, IDBValidKey[]>();
  const held: ((ok: boolean) => void)[] = [];
  let scans = 0, holding = false, isFull = false;
  const writing = new Set<{ names: string[]; ended: Promise<void> }>(); // the transactions that write and have not ended
  const rows = (name: string) => stores.get(name) ?? stores.set(name, new Map()).get(name)!;
  const puts = (name: string) => written.get(name) ?? written.set(name, []).get(name)!;
  const transaction = (names: string[], mode: IDBTransactionMode = "readonly") => {
    const undo: (() => void)[] = []; // its writes, undone when it fails
    const writes = mode === "readwrite";
    const before = writes ? [...writing].filter(t => t.names.some(name => names.includes(name))) : [];
    let waiting: (() => void)[] | null = before.length ? [] : null; // its requests, until the transactions `before` it end
    let open = 0, atEnd: (() => void) | null = null, over = false; // its requests with no answer yet, and its end after them
    /** A request that runs `run`, and answers its `onsuccess` in a microtask, when the caller sets one. Every request
     *  but a cursor's answers so, in the order the requests were made, as IndexedDB's do (dbReadThenDelete reads in
     *  that order). The transaction ends after the last answer. */
    const answered = <T>(run: () => T) => {
      const req: { result: T; onsuccess?: () => void } = { result: undefined as T };
      const go = () => {
        req.result = run();
        queueMicrotask(() => {
          if (!over) req.onsuccess?.();
          if (!--open) atEnd?.();
        });
      };
      open++;
      if (waiting) waiting.push(go); else go();
      return req;
    };
    const objectStore = (name: string) => {
      const r = rows(name);
      return {
        get: (key: IDBValidKey) => answered(() => structuredClone(r.get(key))),
        getAllKeys: () => (scans++, answered(() => [...r.keys()].sort())),
        // Every value, in the order of their keys, as getAllKeys gives the keys (dbEntries)
        getAll: () => answered(() => [...r.keys()].sort().map(k => structuredClone(r.get(k)))),
        delete: (key: IDBValidKey) => answered(() => {
          const had = r.has(key), old = r.get(key);
          undo.push(() => { if (had) r.set(key, old); });
          r.delete(key);
        }),
        // A cursor over the keys in order (dbEntriesWhere): each step answers in a microtask, before the transaction
        // completes in its timer. It counts as a read of every key.
        openKeyCursor: () => {
          scans++;
          const keys = [...r.keys()].sort();
          let i = 0;
          const req: { result: { key: IDBValidKey; continue(): void } | null; onsuccess?: () => void } = { result: null };
          const step = () => {
            req.result = i < keys.length ? { key: keys[i], continue: () => { i++; queueMicrotask(step); } } : null;
            req.onsuccess?.();
          };
          queueMicrotask(step);
          return req;
        },
        put: (value: unknown, key: IDBValidKey) => {
          const copy = structuredClone(value); // a value that the browser cannot copy throws at once
          return answered(() => {
            const had = r.has(key), old = r.get(key);
            undo.push(() => (had ? r.set(key, old) : r.delete(key)));
            r.set(key, copy);
            puts(name).push(key);
            return key;
          });
        },
      };
    };
    let ended = () => {};
    const me = { names, ended: new Promise<void>(resolve => (ended = resolve)) };
    if (writes) writing.add(me);
    const finish = (ok: boolean, error: DOMException | null, fire = true) => {
      if (over) return;
      over = true;
      if (!ok) undo.reverse().forEach(u => u());
      writing.delete(me);
      ended();
      if (ok) { tx.oncomplete?.(); return; }
      if (fire) tx.onerror?.({ target: { error } });
      tx.error = error;
      tx.onabort?.();
    };
    const tx: { objectStore: typeof objectStore; oncomplete?: () => void; onabort?: () => void; error: DOMException | null;
                abort(): void; onerror?: (event: { target: { error: DOMException | null } }) => void } =
      { objectStore, error: null, abort: () => later(() => finish(false, null, false)) };
    const end = (ok: boolean, error: DOMException | null = null) => later(() => {
      if (open) atEnd = () => finish(ok, error); else finish(ok, error);
    });
    const begin = () => {
      const requests = waiting ?? [];
      waiting = null;
      for (const go of requests) go();
      if (isFull && writes) end(false, new DOMException("The quota has been exceeded.", "QuotaExceededError"));
      else if (holding && writes) held.push(end); else end(true);
    };
    if (before.length) void Promise.all(before.map(t => t.ended)).then(begin); else begin();
    return tx;
  };
  globalThis.indexedDB = {
    open: () => {
      const req: { result: { transaction: typeof transaction }; onsuccess?: () => void } = { result: { transaction } };
      later(() => req.onsuccess?.());
      return req;
    },
  } as unknown as IDBFactory;
  return {
    rows, scans: () => scans,
    /** The keys written to the store `name`, in order: each write, also one that failed. */
    puts,
    /** Holds the writes from now on: their transactions wait for release(). */
    hold() { holding = true; },
    /** Completes the held writes, or fails them (`ok` false), and completes the later ones at once. */
    release(ok = true) { holding = false; for (const end of held.splice(0)) end(ok); },
    /** Makes the store full from now on, or no longer full (`on` false): a write fails and keeps nothing, with the
     *  browser's error for a full store (QuotaExceededError). */
    full(on = true) { isFull = on; },
  };
}
