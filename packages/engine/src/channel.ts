// The messages of an engine worker, both sides: the CPU worker (worker.ts, client.ts) and the GPU worker (gpuWorker.ts,
// gpuClient.ts) speak the same way. The page sends a request with an id and gets a promise for its reply; a search in
// slices posts its results after each slice; a worker that ends or fails rejects every request still waiting.
import { isError, type CheckReason, type ErrorReply } from "./protocol.ts";

/** A reply, with its time in the worker and the worker's memory. `late`: a search in slices that its time limit ended
 *  (searchInSlices). */
export interface Timed<T> { reply: T; ms: number; memory: number; late?: boolean }

/** What a worker posts: a request's reply (with its time, the worker's memory, and for a search whether its time limit
 *  ended it), a search's results so far (with the time that it has run in the worker, without its wait), or a
 *  failure. */
export type ChannelReply =
  | { type: "reply"; id: number; reply: unknown; ms: number; memory: number; late?: boolean }
  | { type: "partial"; id: number; reply: unknown; ms: number }
  | { type: "error"; id: number; message: string };

/** An error reply from the engine. `field` names the request's field at fault, as the protocol gives it, and
 *  `reasons` why a position could not occur. */
export class EngineError extends Error {
  readonly error: string;
  readonly field?: string;
  readonly reasons?: CheckReason[];
  constructor({ error, field, reasons }: ErrorReply) {
    super(`${error}${field ? ` (${field})` : ""}`);
    this.error = error;
    this.field = field;
    this.reasons = reasons;
  }
}

/** The move that the engine's answer `e` refuses, or null when `e` refuses no move: another refusal, or a failure of
 *  the engine. The engine names the field `moves`, and its text is "move 12: why", with the moves counted from 0. `at`
 *  is that number, or null when the text gives none, and `why` is the text after it. */
export function refusedMove(e: unknown): { at: number | null; why: string } | null {
  if (!(e instanceof EngineError) || e.field !== "moves") return null;
  const named = /^move (\d+): (.*)$/s.exec(e.error);
  return named ? { at: Number(named[1]), why: named[2] } : { at: null, why: e.error };
}

/** The rejection of each request of a worker that failed as a whole (its onerror): its script did not load, or it ran
 *  out of memory. Also of a worker that threw on too many requests in a row (WorkerChannel, failsAfterErrors). */
export class WorkerFailed extends Error {
  constructor(message: string) { super(`the engine worker failed: ${message || "no message"}`); }
}

/** The rejection of a request whose worker ended before it replied (terminate). */
export class Stopped extends Error {
  constructor() { super("the engine worker ended"); }
}

type Pending = { resolve: (t: Timed<unknown>) => void; reject: (e: Error) => void; partial?: (r: unknown, ms: number) => void };
export type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never;

/** The page's side of one worker: a promise for each request.
 *
 *  `failsAfterErrors`: after that many requests in a row on which the worker threw (an "error" reply, such as a trap
 *  of the engine's module), the channel takes the worker as failed for good, as when it ran out of memory. The
 *  request that makes the count rejects with that failure, and so does each later one. A reply between, the engine's
 *  error reply too, starts the count again. A module stays usable after a trap (abscls-exbk measured it), so one error
 *  does not end the worker. A module that a trap broke fails each later request, and the second one ends it. Without
 *  the option, a worker's errors never fail the channel (the practice bot tells them as its fault "threw"). */
export class WorkerChannel<Request extends { id: number }> {
  private pending = new Map<number, Pending>();
  private nextId = 0;
  private worker: Worker;
  private ended = false;
  private failure: Error | null = null; // the worker failed: each request fails with this error
  private errorsInARow = 0;

  constructor(worker: Worker, { failsAfterErrors = Infinity }: { failsAfterErrors?: number } = {}) {
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<ChannelReply>) => {
      const m = event.data;
      const p = this.pending.get(m.id);
      if (!p) return;
      if (m.type === "partial") { p.partial?.(m.reply, m.ms); return; }
      this.pending.delete(m.id);
      if (m.type === "error") {
        if (++this.errorsInARow < failsAfterErrors) p.reject(new Error(m.message));
        else p.reject(this.fail(`${m.message} (${this.errorsInARow} requests in a row)`));
        return;
      }
      this.errorsInARow = 0; // a reply, the engine's error reply too, starts the count again
      if (isError(m.reply)) p.reject(new EngineError(m.reply));
      else p.resolve({ reply: m.reply, ms: m.ms, memory: m.memory, late: m.late });
    };
    // The worker failed outside a request (its script did not load, or it ran out of memory): every request fails,
    // the requests sent after it too. A script that did not load fails before the page sends its first request.
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      this.fail(event.message);
    };
  }

  /** Sends a request. `partial` gets a search's results after each slice. After terminate, the request rejects with
   *  Stopped: a network load sends only once the page has checked the network (client.ts, checked). After the worker
   *  failed, it rejects with the worker's failure. */
  send<T>(m: DistributiveOmit<Request, "id">, partial?: (r: unknown, ms: number) => void): { id: number; done: Promise<Timed<T>> } {
    const id = this.nextId++;
    const done = new Promise<Timed<T>>((resolve, reject) => {
      if (this.ended) { reject(new Stopped()); return; }
      if (this.failure) { reject(this.failure); return; }
      this.pending.set(id, { resolve: resolve as (t: Timed<unknown>) => void, reject, partial });
      this.worker.postMessage({ ...m, id });
    });
    return { id, done };
  }

  /** The worker's failure, kept for good: each later request rejects with it (send). Null while the worker lives.
   *  terminate sets none: a worker that the page ended did not fail. */
  get failed(): Error | null { return this.failure; }

  /** Posts a message that has no reply, such as a stop. */
  post(m: Request) { this.worker.postMessage(m); }

  /** Ends the worker. The requests still waiting for a reply reject with Stopped. */
  terminate() {
    this.ended = true;
    this.worker.terminate();
    this.rejectAll(new Stopped());
  }

  /** Keeps the worker's failure for good: each request that waits, and each later one, rejects with it. */
  private fail(message: string): Error {
    this.failure = new WorkerFailed(message);
    this.rejectAll(this.failure);
    return this.failure;
  }

  private rejectAll(e: Error) {
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }
}

/** The worker's side of a search in slices (the protocol's `slice`): the results after each slice go to `partial`, then
 *  the search goes on with "continue", or ends with "terminate" once `stopped()` says so or its time limit `maxMs` has
 *  passed. Between slices the worker yields, so that a stop message can arrive. Returns the last reply, and whether the
 *  time limit ended the search (`late`). */
// The protocol's time limit (`maxTime`) is not for a search in slices, so the worker keeps the limit itself, from the
// search's first slice: the search ends at the end of the slice in which the limit passes. A timer of the page would
// stop it later in a hidden tab, which runs the page's timers about once a second (decisions/product.md, "A review in
// a hidden tab").
export async function searchInSlices(request: object, qid: string, call: (request: object) => unknown,
                                     partial: (reply: unknown) => void, stopped: () => boolean,
                                     maxMs = Infinity): Promise<{ reply: unknown; late: boolean }> {
  const deadline = performance.now() + maxMs;
  let reply = (await call({ ...request, id: qid })) as { isDuringSearch?: boolean }, late = false;
  while (reply.isDuringSearch) {
    partial(reply);
    await nextTask();
    late = performance.now() >= deadline;
    reply = (await call(late || stopped() ? { id: qid, action: "terminate", terminateId: qid } : { id: qid, action: "continue" })) as typeof reply;
  }
  return { reply, late };
}

/** Resolves in a task of its own: a message sent on a channel of its own. In Chromium and Edge, a message that came
 *  before it, such as a stop from the page, runs first. The HTML standard gives each port a task source of its own, so
 *  it does not set that order: the measurement does. A timer would wait longer: after the first five chained timers,
 *  4 ms at least. A hidden tab of Edge runs a worker's timers every 15.6 ms, and a hidden page's timers run about once
 *  a second (decisions/product.md, "A review in a hidden tab"). */
export function nextTask(): Promise<void> {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
