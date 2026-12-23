// What a page asks of the engine's workers, counted in the page, on each site. A case that expects no search checks
// that the count works too (expectNoSearch). cyanotype-review.ts and mistak-review.ts add the count to the pages that
// they set up.
import { expect, type Page } from "@playwright/test";

/** The workers that a page made since it opened, every message to them, and the searches among the messages. */
type EngineWork = { workers: number; messages: number; searches: number };

/** Counts what the page asks of the engine's workers: an init script (addInitScript). A search is a message `search`,
 *  or a `call` whose request is an analysis (packages/engine/src/client.ts, analyse). It runs in the page, so it uses
 *  nothing from this module. */
export function countEngineWork() {
  const work: EngineWork = { workers: 0, messages: 0, searches: 0 };
  (window as unknown as { engineWork: EngineWork }).engineWork = work;
  // Not a subclass: Worker keeps its own prototype, which other init scripts read and change (cyanotype-notes.spec.ts,
  // delayWorkers), and Playwright promises no order between init scripts.
  window.Worker = new Proxy(Worker, { construct(target, args, newTarget) {
    const worker = Reflect.construct(target, args, newTarget) as Worker;
    work.workers++;
    return worker;
  } });
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const { type, request } = (args[0] ?? {}) as { type?: string; request?: { id?: string } };
    work.messages++;
    if (type === "search" || (type === "call" && request?.id === "a")) work.searches++;
    post.apply(this, args);
  };
}

/** What the page asked of the engine's workers since it opened, when countEngineWork counts it. */
export const engineWork = (page: Page) =>
  page.evaluate(() => (window as unknown as { engineWork?: EngineWork }).engineWork);

/** Fails when the page asked the engine for a search since it opened, or when the count saw no message to the
 *  engine's workers (then the count does not work). */
export async function expectNoSearch(page: Page) {
  const work = await engineWork(page);
  expect(work?.messages ?? 0, "the messages to the engine's workers that the count saw").toBeGreaterThan(0);
  expect(work?.searches, "the searches that the page asked of the engine").toBe(0);
}
