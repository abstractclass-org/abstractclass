// A store in memory in IndexedDB's place, for the unit tests of the code that reads and writes the site's store
// (db.ts): Node has no IndexedDB. It answers the requests of db.ts's reads, writes and removals of values by their keys
// and of a store's keys and values (get, put, delete, getAllKeys, getAll, openKeyCursor), in transactions that complete
// after their requests: in a timer, or in `later` (a microtask, for a test that mocks the timers). It counts the reads
// of a store's keys, so that a test can tell a read of some keys from a read of every key, and it lists the keys
// written. A test can hold the writes: their transactions complete, or fail and keep nothing, when it releases them.
// It can make the store full: each write then fails as WebKit's does when the site's quota is used up. A failed write's
// request error reaches the transaction first, while the transaction's error is still null, then the transaction
// aborts with it (IndexedDB's "fire an error event"). It can fail the next transactions, reads too, as a fault of the
// browser does: their requests get no answer. Transactions run in IndexedDB's order: one that writes waits for the
// earlier ones on a store of its own, and one that reads waits for the earlier writes there, but for held ones, which a
// test reads past. A transaction ends once no request of it waits for an answer, and a request made after that throws,
// as the browser's does (TransactionInactiveError). Another tab can ask for a newer version of the store, or for its
// deletion (askVersion): a connection that closes then ends its transactions first, and starts no other. The browser can
// also close the connections by itself (lose).
// Call it before the first read or write: db.ts opens the store once.

/** A connection to the store, as db.ts uses it. */
interface Connection {
  transaction: unknown; close(): void; onversionchange?: (event: { newVersion: number | null }) => void;
}

export function memoryDb(later: (step: () => void) => void = step => setTimeout(step)) {
  const stores = new Map<string, Map<IDBValidKey, unknown>>(), written = new Map<string, IDBValidKey[]>();
  const held: ((ok: boolean) => void)[] = [];
  let scans = 0, holding = false, isFull = false;
  let failing = { left: 0, mode: "", store: "" }; // the transactions to fail (fail)
  // The transactions that have not ended, in the order they began
  const live = new Set<{ names: string[]; writes: boolean; ended: Promise<void> }>();
  const rows = (name: string) => stores.get(name) ?? stores.set(name, new Map()).get(name)!;
  const connections = new Set<Connection>(); // the open ones
  let version = 0; // the store's version once a newer one took it (askVersion)
  let asking = false; // while the connections hear askVersion: a read that begins then waits for held writes too
  const puts = (name: string) => written.get(name) ?? written.set(name, []).get(name)!;
  const transaction = (names: string[], mode: IDBTransactionMode = "readonly") => {
    const undo: (() => void)[] = []; // its writes, undone when it fails
    const writes = mode === "readwrite";
    const fails = failing.left > 0 && failing.mode === mode && names[0] === failing.store;
    if (fails) failing.left--;
    const before = [...live].filter(t => (writes || (t.writes && (!holding || asking)))
                                      && t.names.some(name => names.includes(name)));
    let waiting: (() => void)[] | null = before.length ? [] : null; // its requests, until the transactions `before` it end
    let open = 0, atEnd: (() => void) | null = null, over = false; // its requests with no answer yet, and its end after them
    /** Makes a request: `run` runs once the transaction starts, then `answer` in a microtask, in the order the requests
     *  were made, as IndexedDB's do (dbReadThenDelete reads in that order). The transaction ends after the last answer. */
    const request = (run: () => void, answer: () => void) => {
      if (over) throw new DOMException("The transaction has finished.", "TransactionInactiveError");
      if (fails) return;
      const go = () => {
        run();
        queueMicrotask(() => {
          if (!over) answer();
          if (!--open) atEnd?.();
        });
      };
      open++;
      if (waiting) waiting.push(go); else go();
    };
    /** A request whose result is `run`'s, with its `onsuccess`, when the caller sets one. */
    const answered = <T>(run: () => T) => {
      const req: { result: T; onsuccess?: () => void } = { result: undefined as T };
      request(() => { req.result = run(); }, () => req.onsuccess?.());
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
        // A cursor over the keys in order (dbEntriesWhere): each step is a request. It counts as a read of every key.
        openKeyCursor: () => {
          scans++;
          let keys: IDBValidKey[] | null = null, i = 0;
          const req: { result: { key: IDBValidKey; continue(): void } | null; onsuccess?: () => void } = { result: null };
          const step = () => request(() => {
            keys ??= [...r.keys()].sort();
            req.result = i < keys.length ? { key: keys[i], continue: () => { i++; step(); } } : null;
          }, () => req.onsuccess?.());
          step();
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
    const me = { names, writes, ended: new Promise<void>(resolve => (ended = resolve)) };
    live.add(me);
    const finish = (ok: boolean, error: DOMException | null, fire = true) => {
      if (over) return;
      over = true;
      if (!ok) undo.reverse().forEach(u => u());
      live.delete(me);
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
      if (fails) end(false, new DOMException("The browser failed.", "UnknownError"));
      else if (isFull && writes) end(false, new DOMException("The quota has been exceeded.", "QuotaExceededError"));
      else if (holding && writes) held.push(end); else end(true);
    };
    if (before.length) void Promise.all(before.map(t => t.ended)).then(begin); else begin();
    return tx;
  };
  globalThis.indexedDB = {
    open: (_name: string, wanted: number) => {
      let closed = false;
      const connection: Connection = {
        transaction: (...args: Parameters<typeof transaction>) => {
          if (closed) throw new DOMException("The database connection is closing.", "InvalidStateError");
          return transaction(...args);
        },
        close: () => { closed = true; connections.delete(connection); },
      };
      const req: { result: Connection; error: DOMException | null; onsuccess?: () => void; onerror?: () => void } =
        { result: connection, error: null };
      later(() => {
        if (version > wanted) {
          req.error = new DOMException("The requested version is less than the existing version.", "VersionError");
          req.onerror?.();
        } else { connections.add(connection); req.onsuccess?.(); }
      });
      return req;
    },
  } as unknown as IDBFactory;
  return {
    rows, scans: () => scans,
    /** Another tab asks for the version `newVersion` of the store, or for its deletion (null). Each open connection hears
     *  it (`versionchange`), and the other tab has its answer once they have closed and their transactions have ended:
     *  "blocked" where one stays open, as the browser tells it. A deletion empties the store. */
    async askVersion(newVersion: number | null): Promise<"blocked" | "done"> {
      asking = true;
      for (const c of [...connections]) c.onversionchange?.({ newVersion });
      asking = false;
      if (connections.size) return "blocked";
      await Promise.all([...live].map(t => t.ended));
      if (newVersion === null) stores.clear(); else version = newVersion;
      return "done";
    },
    /** The browser closes each connection by itself, and no `versionchange` comes: a later transaction on it throws. */
    lose() { for (const c of [...connections]) c.close(); },
    /** The keys written to the store `name`, in order: each write, also one that failed. */
    puts,
    /** Holds the writes from now on: their transactions wait for release(). */
    hold() { holding = true; },
    /** Completes the held writes, or fails them (`ok` false), and completes the later ones at once. */
    release(ok = true) { holding = false; for (const end of held.splice(0)) end(ok); },
    /** Makes the store full from now on, or no longer full (`on` false): a write fails and keeps nothing, with the
     *  browser's error for a full store (QuotaExceededError). */
    full(on = true) { isFull = on; },
    /** Fails the next `left` transactions of `mode` whose first store is `store`, as a fault of the browser does.
     *  Answers a call that gives how many are left. */
    fail(left: number, mode: IDBTransactionMode, store: string) {
      const wanted = (failing = { left, mode, store });
      return () => wanted.left;
    },
  };
}
