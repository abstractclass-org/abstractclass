import { test, type TestFn, type TestOptions } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactKind } from "../client.ts";
import { engineTests, type EngineTest } from "./engineTests.ts";

// The rule of the engine tests (engineTests.ts) on made-up sites' folders, each with its engine.lock.json and its
// manifest of static/engine, or without: a stand-in for node:test's `test` keeps what the rule gives it.
const root = mkdtempSync(join(tmpdir(), "engine-tests-"));
test.after(() => rmSync(root, { recursive: true }));

const RELEASE = { release: { tag: "engine-new", asset: "a file" } }, LOCAL = { local: "../a file" };
interface LockFile {
  id: string; kind: ArtifactKind; file: string; source: typeof RELEASE | typeof LOCAL; sha256: string;
  interface?: string; search?: string; sameSearchAs?: string[]; maxThreads?: number; displayName?: string;
  graphOf?: string;
}
interface MadeLock { protocol?: string; sizes?: { board: number; policyChannels: number }; artifacts: LockFile[] }
const LOCK: MadeLock = {
  protocol: "0.8.1", sizes: { board: 6, policyChannels: 255 },
  artifacts: [
    { id: "engine-new", kind: "module", interface: "engine-protocol-0.8.2", file: "engine.wasm", source: RELEASE,
      sha256: "aa", search: "new", sameSearchAs: ["a0"] },
    { id: "engine-new-eval", kind: "practice-evaluator", file: "eval.wasm", source: RELEASE, sha256: "bb",
      maxThreads: 8 },
    { id: "net", kind: "model", file: "net.bin.gz", source: RELEASE, sha256: "cc", displayName: "Net 1" },
  ],
};

/** The manifest that the engine step writes for a lock (fetch-engine.mjs), with ONNX Runtime's files at its end, which
 *  no lock names. */
const manifestOf = ({ artifacts, ...lock }: MadeLock) => ({
  ...lock,
  artifacts: [
    ...artifacts.map(({ source, file, ...a }) =>
      ({ ...a, interface: a.interface ?? null, url: `/engine/${a.id}/${file}`, released: "release" in source })),
    { id: "ort-1", kind: "ort-glue", interface: null, url: "/engine/ort-1/ort.mjs", released: true, sha256: "dd" },
  ],
});
/** LOCK with `change` in its file `i`. */
const lockWith = (i: number, change: Partial<LockFile>): MadeLock =>
  ({ ...LOCK, artifacts: LOCK.artifacts.map((a, j) => j === i ? { ...a, ...change } : a) });

let made = 0;
/** A site's folder with `lock`, and static/engine as the engine step writes it for the lock `fetched`. */
function siteWith(lock: MadeLock | null, fetched: MadeLock | null) {
  const folder = join(root, `site-${++made}`);
  mkdirSync(join(folder, "static", "engine"), { recursive: true });
  if (lock) writeFileSync(join(folder, "engine.lock.json"), JSON.stringify(lock));
  if (fetched) writeFileSync(join(folder, "static", "engine", "manifest.json"), JSON.stringify(manifestOf(fetched)));
  return folder;
}
const empty = siteWith(LOCK, null), site = siteWith(LOCK, LOCK), MANIFEST = manifestOf(LOCK);

const given: { name: string; options: TestOptions; fn: TestFn }[] = [];
const run: EngineTest = async (name: string, a: TestOptions | TestFn, b?: TestFn) => {
  given.push(typeof a === "function" ? { name, options: {}, fn: a } : { name, options: a, fn: b! });
};
const body = () => assert.fail("the test's own body");
const DEPLOY = "npm run engine -- --deploy";
/** An engine test of `folder` fails with `why`, then the command `fetch`, and skips with SKIP_ENGINE_TESTS=1. */
function refuses(folder: string, why: string, fetch = DEPLOY) {
  const failed = one(folder, ["model"], false), skipped = one(folder, ["model"], true);
  assert.deepEqual([failed.manifest, skipped.manifest], [null, null]);
  assert.equal(failed.options.skip, undefined);
  assert.throws(failed.fn as () => void, {
    message: `${why}. Run \`${fetch}\` in ${folder} first. `
      + "To skip the engine tests on purpose, set the environment variable SKIP_ENGINE_TESTS to 1.",
  });
  assert.equal(skipped.options.skip, `${why} (SKIP_ENGINE_TESTS=1)`);
}
/** The words before the difference, for a folder that holds another engine than its lock's. */
const notTheLocks = (folder: string) => `${join(folder, "static", "engine")} is not the engine of engine.lock.json: `;

/** What node:test gets for one test of a file that asks for `kinds`, with SKIP_ENGINE_TESTS=1 when `skips`. */
function one(folder: string, kinds: ArtifactKind[], skips: boolean) {
  process.env.SKIP_ENGINE_TESTS = skips ? "1" : "";
  const { engineTest, manifest } = engineTests(folder, kinds, run);
  engineTest("a test", { timeout: 5 }, body);
  return { manifest, ...given.pop()! };
}

test("with its files, an engine test is node:test's own, with the variable too", () => {
  for (const skips of [false, true]) {
    const { manifest, name, options, fn } = one(site, ["model"], skips);
    assert.deepEqual(manifest, MANIFEST);
    assert.deepEqual([name, options, fn], ["a test", { timeout: 5 }, body]);
  }
});

test("without its files, an engine test fails with the command and the variable, or skips", () => {
  refuses(empty, `There is no engine in ${join(empty, "static", "engine")}`);
  const { manifest, name, options, fn } = one(site, ["model", "practice-module"], false);
  assert.deepEqual([manifest, name, options], [null, "a test", {}]);
  assert.throws(fn as () => void, { message: `There is no practice-module in ${join(site, "static", "engine")}. ` +
    `Run \`${DEPLOY}\` in ${site} first. ` +
    "To skip the engine tests on purpose, set the environment variable SKIP_ENGINE_TESTS to 1." });
});

test("with the engine of an earlier lock, an engine test fails and names the first file that differs", () => {
  const old = siteWith(LOCK, { ...lockWith(0, { id: "engine-old", sha256: "a0", search: "old" }), protocol: "0.8.0" });
  refuses(old, `${notTheLocks(old)}it holds engine-old where the lock names engine-new (engine.wasm)`);
});

test("a file that the lock names and the folder lacks, or the other way, fails an engine test", () => {
  const two = { ...LOCK, artifacts: LOCK.artifacts.slice(0, 2) };
  const lacks = siteWith(LOCK, two), more = siteWith(two, LOCK);
  refuses(lacks, `${notTheLocks(lacks)}it lacks net (net.bin.gz)`);
  refuses(more, `${notTheLocks(more)}it holds net, which the lock does not name`);
});

test("another entry for a file of the same id fails an engine test, and so do another protocol and other sizes", () => {
  const changes: [number, Partial<LockFile>, string][] = [
    [0, { sha256: "a0" }, "the sha256 of engine-new"], [0, { search: "old" }, "the search of engine-new"],
    [0, { interface: "engine-protocol-0.8.1" }, "the interface of engine-new"],
    [0, { sameSearchAs: ["a0", "a1"] }, "the sameSearchAs of engine-new"],
    [1, { maxThreads: 4 }, "the maxThreads of engine-new-eval"], [2, { displayName: "Net" }, "the displayName of net"],
    [2, { graphOf: "net" }, "the graphOf of net"],
  ];
  const folders = changes.map(([i, change, what]) => [siteWith(LOCK, lockWith(i, change)), what]);
  folders.push([siteWith(LOCK, { ...LOCK, protocol: "0.8.0" }), "the protocol"],
               [siteWith(LOCK, { ...LOCK, sizes: { board: 7, policyChannels: 255 } }), "the sizes"]);
  for (const [folder, what] of folders) refuses(folder, `${notTheLocks(folder)}${what} is not the lock's`);
});

test("a local engine that the lock names runs the engine tests", () => {
  const lock = lockWith(0, { source: LOCAL, sha256: "a local build" });
  const { manifest, fn } = one(siteWith(lock, lock), ["model"], false);
  assert.deepEqual([manifest, fn], [manifestOf(lock), body]);
});

test("a local engine fails an engine test when the lock names the release again, or another local build", () => {
  const local = lockWith(0, { source: LOCAL, sha256: "a local build" });
  const back = siteWith(LOCK, local);
  const rebuilt = siteWith(lockWith(0, { source: LOCAL, sha256: "a newer build" }), local);
  const why = "the sha256 of engine-new (a file on this machine) is not the lock's";
  refuses(back, notTheLocks(back) + why);
  // --deploy refuses a lock with a local file, so the command goes without it.
  refuses(rebuilt, notTheLocks(rebuilt) + why, "npm run engine");
});

test("without a lock, an engine test fails and asks for the lock", () => {
  const folder = siteWith(null, LOCK), why = `There is no engine.lock.json in ${folder}`;
  const { manifest, fn } = one(folder, ["model"], false);
  assert.equal(manifest, null);
  assert.throws(fn as () => void, { message: `${why}. Get it back from Git first. ` +
    "To skip the engine tests on purpose, set the environment variable SKIP_ENGINE_TESTS to 1." });
  assert.equal(one(folder, ["model"], true).options.skip, `${why} (SKIP_ENGINE_TESTS=1)`);
});
