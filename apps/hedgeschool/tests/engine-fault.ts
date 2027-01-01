// Faults of the engine's workers. No page makes the engine fail by itself, so the page answers a request in the place
// of its worker, and the request never reaches the worker (answerRequests). The faults here are for the cases of a
// page that fails (engine-failure.spec.ts) and of Learn (learn.spec.ts). search-wait.spec.ts, practice-stop.spec.ts and
// check-failure.spec.ts make their own. A case that reads what the page asked, and answers nothing, records the
// requests (recordRequests).
import type { Page } from "./page-log.ts";
import { MAP_VISITS } from "../../../packages/analysis/src/cache.ts";

/** A message from the page to one of the engine's workers, with what the specs read of it (the engine's channel.ts,
 *  and a command to the practice package's botWorker.ts). */
interface WorkerRequest {
  id: number; type?: string; line?: string;
  request?: { id?: string; action?: string; position?: string; moves?: string[]; maxVisits?: number; slice?: object };
}
/** What a page does with a request in the place of its worker: the message or the event that answers it, or "held" for
 *  no answer. Nothing: the request goes to its worker. `send` sends it there, for a held request that goes later. */
type Answer = (m: WorkerRequest, send: () => void) => object | "held" | undefined;

/** In the page: `answer` sees each request to a worker first. */
function wrapRequests(answer: Answer) {
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const send = () => post.apply(this, args);
    const given = answer((args[0] ?? {}) as WorkerRequest, send);
    if (!given) send();
    else if (given !== "held") {
      const event = given instanceof Event ? given : new MessageEvent("message", { data: given });
      setTimeout(() => this.dispatchEvent(event));
    }
  };
}
/** Answers requests of the page's workers in their place, on each load from now on: `make` gives the Answer from `arg`.
 *  `make` runs in the page as its own text, so it uses nothing from its module but `arg`, which goes as JSON. */
export const answerRequests = <A>(page: Page, make: (arg: A) => Answer, arg: A) =>
  page.addInitScript(`(${String(wrapRequests)})((${String(make)})(${JSON.stringify(arg)}))`);

/** A page that records its requests (recordRequests), each as JSON. */
type Records = { workerRequests: string[] };
/** Records each request that the page sends to its workers, on each load from now on. The record starts empty at each
 *  load. Each request goes in as it is when it goes, so a later change of it by the page changes nothing here. */
export const recordRequests = (page: Page) => answerRequests(page, () => {
  const sent: string[] = (window as unknown as Records).workerRequests = [];
  return ({ id, type, line, request }) => { sent.push(JSON.stringify({ id, type, line, request })); };
}, null);
/** The requests that the page on screen sent since its load (recordRequests), in their order. A case that expects none
 *  of a kind also expects one that must be there: an empty record proves nothing. */
export const sentRequests = async (page: Page): Promise<WorkerRequest[]> =>
  (await page.evaluate(() => (window as unknown as Records).workerRequests)).map(m => JSON.parse(m));

/** The error's message of the fault: the code's, which the page does not show. */
export const FAULT_MESSAGE = "the test failed this request";

/** The key that arms the fault before a page loads again (armFault). */
const ARM = "engine-fault-armed";

/** Fails the first request of `type` that the page's workers get, once in the tab (sessionStorage: a page loaded again
 *  runs its requests): "init", a worker's start (the first is the rules engine's), or "search", a search of a
 *  position. `armed` false: only once the page has armed it (armFault), so that the page loads well first. */
export const failOnce = (page: Page, type: "init" | "search", armed = true) =>
  answerRequests(page, ([type, armed, ARM, message]) => m => {
    const DONE = "engine-fault-test";
    if (m.type !== type || sessionStorage.getItem(DONE) || !(armed || sessionStorage.getItem(ARM))) return;
    sessionStorage.setItem(DONE, type);
    return { type: "error", id: m.id, message };
  }, [type, armed, ARM, FAULT_MESSAGE] as const);

/** Arms a fault that failOnce made with `armed` false: it comes at the next load of the page. */
export const armFault = (page: Page) => page.evaluate(key => sessionStorage.setItem(key, "1"), ARM);

/** A page that holds a map's search (faultMaps). */
type HoldsMap = { mapHeld?: boolean };
/** The short searches that add an area map (Hedge School's design 30, item 6) fail with the worker's own error reply,
 *  or (`hold`) never end, so that a case can act while one runs (mapHeld). */
export const faultMaps = (page: Page, how: "fail" | "hold") => answerRequests(page, ([how, visits, message]) => m => {
  if (m.request?.maxVisits !== visits) return;
  if (how === "fail") return { type: "error", id: m.id, message };
  (window as HoldsMap).mapHeld = true;
  return "held";
}, [how, MAP_VISITS, FAULT_MESSAGE] as const);
/** Waits until the page holds a map's search (faultMaps, `hold`). */
export const mapHeld = (page: Page) =>
  page.waitForFunction(() => !!(window as HoldsMap).mapHeld, null, { timeout: 60_000 });
