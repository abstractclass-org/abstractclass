// Checks that the page fetches a network and checks its SHA-256 once for all its workers (checked), and that a file
// whose SHA-256 is not the manifest's reaches no worker. Checks too that a manifest that does not load is an engine that
// did not start. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { bytesOf } from "./artifacts.ts";
import { checked, engineManifest, fileOf, loadManifest, neededManifest, type Artifact,
         type Manifest } from "./client.ts";
import { EngineFailed } from "./startCheck.ts";

const FILE = new TextEncoder().encode("a network's bytes");
const SHA = createHash("sha256").update(FILE).digest("hex");

/** Serves `body` for every fetch, and counts the fetches. */
function serve(body: Uint8Array) {
  const served = { fetches: 0 };
  globalThis.fetch = (async () => {
    served.fetches++;
    return new Response(body as BodyInit);
  }) as typeof fetch;
  return served;
}

test("the page fetches and checks a network once for all its workers", async () => {
  const served = serve(FILE);
  const a = { url: "/engine/once/model.bin", sha256: SHA, bytes: FILE.length };
  const [first, second] = await Promise.all([checked(a), checked(a)]);
  const third = await checked(a);
  assert.equal(served.fetches, 1);
  for (const blob of [first, second, third]) assert.deepEqual(await bytesOf(blob), FILE);
});

test("a network whose SHA-256 is not the manifest's reaches no worker, and the next start fetches it again", async () => {
  serve(new TextEncoder().encode("other bytes"));
  const a = { url: "/engine/wrong/model.bin", sha256: SHA, bytes: FILE.length };
  await assert.rejects(checked(a), /SHA-256 .* is not the manifest's/);
  const again = serve(FILE);
  assert.deepEqual(await bytesOf(await checked(a)), FILE);
  assert.equal(again.fetches, 1);
});

test("the file of a kind, and of a name where the kind has several, comes from the manifest", () => {
  const at = (kind: string, url: string) => ({ kind, url, id: url }) as unknown as Artifact;
  const manifest: Manifest = { artifacts: [at("module", "/engine/a/module.wasm"), at("cpu-evaluator-library", "/engine/l/cpu_evaluator.mjs"),
                                           at("cpu-evaluator-library", "/engine/l/cpu_eval_worker.mjs")] };
  assert.equal(fileOf(manifest, "module")?.url, "/engine/a/module.wasm");
  assert.equal(fileOf(manifest, "cpu-evaluator-library")?.url, "/engine/l/cpu_evaluator.mjs");
  assert.equal(fileOf(manifest, "cpu-evaluator-library", "cpu_eval_worker.mjs")?.url, "/engine/l/cpu_eval_worker.mjs");
  assert.equal(fileOf(manifest, "cpu-evaluator-library", "worker.mjs"), undefined); // a name is a whole file name
  assert.equal(fileOf(manifest, "model"), undefined);
});

/** Answers every fetch with `answer`, and counts the fetches. */
function answering(answer: () => Promise<Response>) {
  const served = { fetches: 0 };
  globalThis.fetch = (() => {
    served.fetches++;
    return answer();
  }) as typeof fetch;
  return served;
}
/** A manifest that does not load: the browser is offline, or the answer is not JSON. */
const UNLOADED: [string, () => Promise<Response>, RegExp][] = [
  ["offline", async () => { throw new TypeError("Failed to fetch"); }, /^Failed to fetch$/],
  ["not JSON", async () => new Response("<!doctype html>"), /JSON/],
];
const NONE = async () => new Response(null, { status: 404 });
const unstarted = (cause: RegExp) => (e: unknown) =>
  e instanceof EngineFailed && e.fault === "unstarted" && e.cause instanceof Error && cause.test(e.cause.message);

test("a manifest that does not load is an engine that did not start", async () => {
  for (const [name, answer, cause] of UNLOADED) {
    answering(answer);
    await assert.rejects(engineManifest(), unstarted(cause), name);
    await assert.rejects(neededManifest(), unstarted(cause), name);
  }
});

test("a site with no engine files answers null, and its engine did not start where the files are needed", async () => {
  answering(NONE);
  assert.equal(await engineManifest(), null);
  await assert.rejects(neededManifest(), unstarted(/^this site has no engine files$/));
});

test("a manifest that the page asked for before is not fetched again", async () => {
  const manifest: Manifest = { artifacts: [] }, served = answering(async () => Response.json(manifest));
  const load = loadManifest();
  assert.deepEqual(await engineManifest(load), manifest);
  assert.deepEqual(await neededManifest(load), manifest);
  assert.equal(served.fetches, 1);
  assert.deepEqual(await neededManifest(), manifest);
  assert.equal(served.fetches, 2);
});
