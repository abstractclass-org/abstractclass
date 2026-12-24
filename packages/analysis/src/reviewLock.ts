// One tab reviews a game at a time (Hedge School's design 11). With two tabs on one game, the second would search
// again every position that the first had not finished when the second's stage started. The variations need no lock:
// two tabs keep each other's changes (kept.ts, TreeChange), and a tab shows the other's once it loads again. A tab
// holds the game's lock (the Web Locks API) while its review runs. Another tab for the game waits with a "Review here"
// button, which takes the lock and loads the page again: the first tab then stops its review. A browser without the
// API (none of the current ones) reviews in every tab, as before. The browser frees a lock when its page closes. Each
// site's address has its own locks, as it has its own database, so the lock takes the database's name, as the sites'
// keys do (@abstractclass/storage/db.ts).
import { NAME } from "@abstractclass/storage/db.ts";

const lockName = (id: string) => `${NAME}:review:${id}`;

/** Takes the game's lock for this tab: at once when no other tab holds it, or from the tab that holds it (`take`).
 *  Answers the function that frees it, or null when another tab holds it and `take` is false. Without the API, or when
 *  the request fails, it answers a function that does nothing. `lost` runs when another tab takes the lock. */
export function holdReview(id: string, take: boolean, lost: () => void): Promise<(() => void) | null> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return Promise.resolve(() => {});
  return new Promise(resolve => {
    let free!: () => void;
    const held = new Promise<void>(r => (free = r));
    locks.request(lockName(id), take ? { steal: true } : { ifAvailable: true }, lock => {
      resolve(lock ? free : null);
      return lock ? held : undefined;
    }).catch((e: unknown) => {
      // Another tab took the lock: the request of the tab that held it fails with an AbortError.
      if (e instanceof DOMException && e.name === "AbortError") lost();
      else resolve(() => {});
    });
  });
}
