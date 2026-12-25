// The browser's stores in memory, for the tests: Node has no local storage that a test can fill.
import { runOf, type KeptPractice, type SideCopies } from "../practice.ts";

/** Side copies that nothing refuses. */
export function memorySides<K extends KeptPractice>(): SideCopies<K> {
  const copies = new Map<string, string>();
  return {
    all: () => [...copies.values()].map(text => JSON.parse(text) as K),
    put: kept => { copies.set(runOf(kept), JSON.stringify(kept)); return true; },
    drop: run => { copies.delete(run); },
  };
}

/** A local storage. It refuses each write to a key that `full` names, as a full one does, and still removes. */
export function memoryStorage() {
  const stored = new Map<string, string>();
  const browser = {
    full: (_key: string): boolean => false,
    get length() { return stored.size; },
    key: (i: number) => [...stored.keys()][i] ?? null,
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (browser.full(key)) throw new DOMException("full", "QuotaExceededError");
      stored.set(key, value);
    },
    removeItem: (key: string) => { stored.delete(key); },
  };
  return browser;
}
