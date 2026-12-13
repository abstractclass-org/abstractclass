// Checks a check in a rules worker of its own (inOwnWorker): the worker ends after a check that passes, after one that
// throws and after a start that throws. Only the engine's refusal gets the caller's words: a worker that does not start
// throws an EngineFailed "unstarted", and any other failure of the check one with "error". The manifest that the caller
// gives is not fetched again. The browser's Worker and fetch are stand-ins here: the worker answers
// each request as the engine's worker does (worker.ts), and the CPU module is an empty one. Run: npm test.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { EngineError } from "./channel.ts";
import type { Artifact, Manifest } from "./client.ts";
import { inOwnWorker } from "./ownWorker.ts";
import { EngineFailed } from "./startCheck.ts";

const file = (kind: Artifact["kind"], url: string): Artifact =>
  ({ id: kind, kind, interface: null, released: true, url, sha256: "", bytes: 0, download: 0 });
const MANIFEST: Manifest = { artifacts: [file("module", "http://site/engine/cpu.wasm"),
                                         file("gpu-library", "http://site/engine/library.js")] };
/** The smallest WebAssembly module: its magic number and its version. */
const EMPTY_MODULE = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

let events: string[] = []; // what happened, in order: each manifest fetched, each worker's start and end
let served: Manifest | null = MANIFEST; // the site's manifest, or null for a site with no engine files
let protocol = "0.6.1"; // what the worker's module says that it speaks
let makes = true; // whether the browser can make a Worker

class StandInWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor() {
    if (!makes) throw new Error("this browser makes no Worker");
    events.push("start");
  }
  postMessage(m: { id: number; type: string; request?: { position?: string } }) {
    const reply = m.type === "init" ? { protocol } : { asked: m.request?.position };
    setImmediate(() => this.onmessage?.({ data: { type: "reply", id: m.id, reply, ms: 0, memory: 0 } }));
  }
  terminate() { events.push("end"); }
}
globalThis.Worker = StandInWorker as unknown as typeof Worker;
globalThis.fetch = (async (url: string) => {
  if (url.endsWith(".wasm")) return new Response(EMPTY_MODULE, { headers: { "content-type": "application/wasm" } });
  events.push("manifest");
  return served ? Response.json(served) : new Response(null, { status: 404 });
}) as typeof fetch;

beforeEach(() => {
  events = [];
  served = MANIFEST;
  protocol = "0.6.1";
  makes = true;
});

const refused = (e: EngineError) => `refused: ${e.error}`;
/** The EngineFailed that a call throws, with its fault and its cause's text. */
const failure = (fault: EngineFailed["fault"], cause: string) => (e: unknown) => {
  assert.ok(e instanceof EngineFailed);
  assert.equal(e.fault, fault);
  assert.equal(e.message, cause);
  return true;
};

test("a check gets the rules of a worker of its own, which ends after it", async () => {
  const answer = await inOwnWorker(async rules => {
    const { reply } = await rules.describe<{ asked: string }>({ position: "a start", moves: [] });
    events.push("checked");
    return reply.asked;
  }, refused);
  assert.equal(answer, "a start");
  assert.deepEqual(events, ["manifest", "start", "checked", "end"]);
});

test("the engine's refusal gets the caller's words, and the worker ends", async () => {
  const answer = await inOwnWorker(async () => { throw new EngineError({ id: "1", error: "no such move" }); }, refused);
  assert.equal(answer, "refused: no such move");
  assert.deepEqual(events, ["manifest", "start", "end"]);
});

test("a check that fails otherwise throws its failure, with the fault error, and the worker ends", async () => {
  await assert.rejects(inOwnWorker(async () => { throw new Error("RuntimeError: unreachable"); }, refused),
                       failure("error", "RuntimeError: unreachable"));
  assert.deepEqual(events, ["manifest", "start", "end"]);
});

test("the worker ends after a start that throws, the check does not run, and the failure is unstarted", async () => {
  protocol = "0.5.0";
  await assert.rejects(inOwnWorker(async () => "checked", refused),
                       failure("unstarted", "engine protocol 0.5.0: this site speaks 0.6.1"));
  assert.deepEqual(events, ["manifest", "start", "end"]);
});

test("a browser that cannot make the worker throws an unstarted failure", async () => {
  makes = false;
  await assert.rejects(inOwnWorker(async () => "checked", refused), failure("unstarted", "this browser makes no Worker"));
  assert.deepEqual(events, ["manifest"]);
});

test("a manifest that the caller gives is not fetched again", async () => {
  assert.equal(await inOwnWorker(async () => "checked", refused, MANIFEST), "checked");
  assert.deepEqual(events, ["start", "end"]);
});

test("a site with no engine files starts no worker, and its failure is unstarted", async () => {
  served = null;
  await assert.rejects(inOwnWorker(async () => "checked", refused), failure("unstarted", "this site has no engine files"));
  assert.deepEqual(events, ["manifest"]);
});
