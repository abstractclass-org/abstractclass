// A tab holds a Web Lock for its practice game while the game plays, so that another tab can tell a side copy of a live
// game from one that a closed tab left (practice.ts, SideCopies). The browser frees the lock with the tab, after a crash
// too. In a browser with no Web Locks each game counts as left.

/** What this file uses of the browser's Web Locks. */
type Locks = Pick<LockManager, "request">;
const locksOf = (): Locks | undefined => globalThis.navigator?.locks;
const lockName = (run: string) => `practice-game ${run}`;

/** Holds the lock of the game `run` until the call that it answers. */
export function holdRun(run: string, locks = locksOf()): () => void {
  let free = () => {};
  const until = new Promise<void>(r => { free = r; });
  locks?.request(lockName(run), () => until).catch(() => {}); // refused: the game counts as left
  return free;
}

/** The longest wait for the lock of a tab that has just closed, in milliseconds. Chromium 153 freed it 0.03 to 1.2 s
 *  after the close (8 closes), and a page that loads again can ask before that. A slow computer takes longer. */
const CLOSED_WAIT_MS = 10_000;

/** Runs `work` when no tab plays the game `run`, and holds its lock meanwhile, so that two tabs do not both do it. A game
 *  that a tab still plays after CLOSED_WAIT_MS throws. */
export async function whenLeft(run: string, work: () => Promise<void>, locks = locksOf()): Promise<void> {
  if (!locks) return work();
  await locks.request(lockName(run), { signal: AbortSignal.timeout(CLOSED_WAIT_MS) }, work);
}
