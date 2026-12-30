// Checks the page's side of a worker (WorkerChannel): a request that the page sends after the worker ended rejects with
// Stopped, as a request still waiting does, and one sent after the worker failed rejects with its failure. A network
// load sends its request only once the page has checked the network (client.ts, checked), and the pool can end
// meanwhile. A channel that asks for it takes a worker that threw on two requests in a row as failed for good. And the
// worker's side of a search in slices (searchInSlices): it yields between slices without a timer, a stop ends it at the
// next slice, and its time limit at the end of the slice in which the limit passes. And which move an engine's answer
// refuses (refusedMove). Run: npm test.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EngineError, Stopped, WorkerChannel, refusedMove, searchInSlices } from "./channel.ts";

/** A worker that takes every message and never replies. */
const silent = () => ({ postMessage() {}, terminate() {} }) as unknown as Worker;

test("an answer that refuses a move gives the move's number, counted from 0, and why", () => {
  const read = (error: string, field?: string) => refusedMove(new EngineError({ id: "", error, field }));
  assert.deepEqual(read("move 0: a1 is not empty", "moves"), { at: 0, why: "a1 is not empty" });
  assert.deepEqual(read("move 12: no: the edge\ncrosses", "moves"), { at: 12, why: "no: the edge\ncrosses" });
  // A refusal of the moves with no number at its start is still one
  for (const error of ["too many moves", "Illegal move 0: F7-G8"])
    assert.deepEqual(read(error, "moves"), { at: null, why: error });
  assert.equal(read("move 3: no", "position"), null);
  assert.equal(read("move 3: no"), null);
  assert.equal(refusedMove(new Error("move 3: no")), null); // a failure of the engine, whatever its text
  assert.equal(refusedMove(null), null);
});

test("a request still waiting when the worker ends rejects with Stopped", async () => {
  const channel = new WorkerChannel<{ id: number; type: "call" }>(silent());
  const { done } = channel.send({ type: "call" });
  channel.terminate();
  await assert.rejects(done, Stopped);
});

test("a request sent after the worker ended rejects with Stopped", async () => {
  const channel = new WorkerChannel<{ id: number; type: "call" }>(silent());
  channel.terminate();
  await assert.rejects(channel.send({ type: "call" }).done, Stopped);
});

test("a request sent after the worker failed rejects with its failure, and does not wait", async () => {
  // A worker whose script did not load fails before the page sends its first request (the bot's start, bot.ts).
  const worker = silent();
  const channel = new WorkerChannel<{ id: number; type: "call" }>(worker);
  worker.onerror!({ message: "", preventDefault() {} } as ErrorEvent);
  await assert.rejects(channel.send({ type: "call" }).done, { message: "the engine worker failed: no message" });
});

/** A worker that answers each request at once: with an error (the worker threw) when `threw` says so, else a reply. */
function answering(threw: (k: number) => boolean) {
  let k = 0;
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    postMessage(m: { id: number }) {
      const data = threw(k++) ? { type: "error", id: m.id, message: "RuntimeError: unreachable" }
                              : { type: "reply", id: m.id, reply: {}, ms: 0, memory: 0 };
      setImmediate(() => worker.onmessage?.({ data }));
    },
    terminate() {},
  };
  return worker as unknown as Worker;
}
const outcome = (done: Promise<unknown>) => done.then(() => "reply", (e: Error) => e.message);

test("a worker that throws on two requests in a row fails for good (failsAfterErrors), and one reply between resets it",
     async () => {
  const channel = new WorkerChannel<{ id: number; type: "call" }>(answering(k => k !== 1), { failsAfterErrors: 2 });
  const send = () => outcome(channel.send({ type: "call" }).done);
  const failed = () => channel.failed?.message ?? null; // a call: assert.equal does not narrow it for the later checks
  const trap = "RuntimeError: unreachable";
  assert.deepEqual([await send(), await send(), await send()], [trap, "reply", trap]);
  assert.equal(failed(), null);
  const failure = "the engine worker failed: RuntimeError: unreachable (2 requests in a row)";
  assert.equal(await send(), failure); // the second in a row
  assert.equal(failed(), failure);
  assert.equal(await send(), failure); // a later request fails at once with it
});

test("without failsAfterErrors, a worker that throws on each request never fails for good", async () => {
  // The practice bot's channel (bot.ts): a request that threw is its fault "threw", not "crashed".
  const channel = new WorkerChannel<{ id: number; type: "call" }>(answering(() => true));
  for (let k = 0; k < 3; k++)
    await assert.rejects(channel.send({ type: "call" }).done, { message: "RuntimeError: unreachable" });
  assert.equal(channel.failed, null);
});

test("each result so far of a search brings the time that the search has run in the worker", async () => {
  // The page takes a time limit of its own from it (learning from mistakes): its own timers run late in a hidden tab.
  const worker = silent(), got: unknown[] = [];
  const { id } = new WorkerChannel<{ id: number; type: "search" }>(worker).send({ type: "search" }, (r, ms) => got.push([r, ms]));
  worker.onmessage!({ data: { type: "partial", id, reply: { visits: 32 }, ms: 410 } } as MessageEvent);
  assert.deepEqual(got, [[{ visits: 32 }, 410]]);
});

/** An engine's search of three slices: its replies, and the requests that it got. It answers a terminate at once. With
 *  `t`, each slice runs for `ms` on the clock of `performance.now`. */
function slices(t?: TestContext, ms = 0) {
  let now = 0;
  t?.mock.method(performance, "now", () => now);
  const replies = [{ isDuringSearch: true }, { isDuringSearch: true }, { done: true }], got: object[] = [];
  let next = 0;
  const call = (request: object) => {
    got.push(request);
    if ((request as { action?: string }).action === "terminate") return { terminated: true };
    now += ms;
    return replies[next++];
  };
  return { got, call };
}
/** Resolves after `n` turns of the event loop. */
const turns = async (n: number) => { for (let k = 0; k < n; k++) await new Promise(resolve => setImmediate(resolve)); };

test("a search in slices waits for no timer between its slices", async t => {
  // A worker's chained timers run late: after the first five, 4 ms at least, and 15.6 ms in a hidden tab of Edge.
  // Timers that never run stand for them.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { got, call } = slices();
  const search = searchInSlices({ maxVisits: 96 }, "q1", call, () => {}, () => false);
  assert.deepEqual(await Promise.race([search, turns(50).then(() => "still waiting")]), { reply: { done: true }, late: false });
  assert.deepEqual(got, [{ maxVisits: 96, id: "q1" }, { id: "q1", action: "continue" }, { id: "q1", action: "continue" }]);
});

test("a stop between slices ends the search at the next slice", async () => {
  const { got, call } = slices(), partials: unknown[] = [];
  const ended = await searchInSlices({ maxVisits: 96 }, "q1", call, r => partials.push(r), () => partials.length > 0);
  assert.equal(partials.length, 1);
  assert.deepEqual(got.at(-1), { id: "q1", action: "terminate", terminateId: "q1" });
  assert.deepEqual(ended, { reply: { terminated: true }, late: false });
});

test("a time limit ends the search at the end of the slice in which it passes", async t => {
  const { got, call } = slices(t, 40), partials: unknown[] = []; // the limit passes in the second slice
  const ended = await searchInSlices({ maxVisits: 96 }, "q1", call, r => partials.push(r), () => false, 60);
  assert.equal(partials.length, 2);
  assert.deepEqual(got.slice(1), [{ id: "q1", action: "continue" }, { id: "q1", action: "terminate", terminateId: "q1" }]);
  assert.deepEqual(ended, { reply: { terminated: true }, late: true });
});

test("a search that ends its visits within its time limit is not late", async t => {
  const { call } = slices(t, 40);
  assert.deepEqual(await searchInSlices({ maxVisits: 96 }, "q1", call, () => {}, () => false, 120), { reply: { done: true }, late: false });
});
