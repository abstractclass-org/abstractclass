import { test, type TestFn, type TestOptions } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactKind } from "../client.ts";
import { assertLockEngine } from "../node-engine.mjs";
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
const runIn = (folder: string, command = "npm run engine -- --deploy") => `Run \`${command}\` in ${folder}`;
/** An engine test of `folder` for `kinds` fails with `why`, then what to do `first`, and skips with
 *  SKIP_ENGINE_TESTS=1. */
function refuses(folder: string, why: string, first = runIn(folder), kinds: ArtifactKind[] = ["model"]) {
  const failed = one(folder, kinds, false), skipped = one(folder, kinds, true);
  assert.deepEqual([failed.manifest, skipped.manifest], [null, null]);
  assert.deepEqual([failed.name, failed.options, skipped.name], ["a test", {}, "a test"]);
  assert.throws(failed.fn as () => void, {
    message: `${why}. ${first} first. `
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
  refuses(site, `There is no practice-module in ${join(site, "static", "engine")}`, runIn(site),
          ["model", "practice-module"]);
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
  const cases: [MadeLock, string][] = [
    [lockWith(0, { sha256: "a0" }), "the sha256 of engine-new"],
    [lockWith(0, { search: "old" }), "the search of engine-new"],
    [lockWith(0, { interface: "engine-protocol-0.8.1" }), "the interface of engine-new"],
    [lockWith(0, { sameSearchAs: ["a0", "a1"] }), "the sameSearchAs of engine-new"],
    [lockWith(1, { maxThreads: 4 }), "the maxThreads of engine-new-eval"],
    [lockWith(2, { displayName: "Net" }), "the displayName of net"],
    [lockWith(2, { graphOf: "net" }), "the graphOf of net"],
    [{ ...LOCK, protocol: "0.8.0" }, "the protocol"],
    [{ ...LOCK, sizes: { board: 7, policyChannels: 255 } }, "the sizes"],
  ];
  for (const [fetched, what] of cases) {
    const folder = siteWith(LOCK, fetched);
    refuses(folder, `${notTheLocks(folder)}${what} is not the lock's`);
  }
});

test("a field that the engine step starts to copy is compared with no list of fields", () => {
  const made = (value: string) => lockWith(2, { madeUp: value } as Partial<LockFile>);
  // The lock changed the field, gained it, or lost it, after the fetch
  for (const [lock, fetched] of [[made("new"), made("old")], [made("new"), LOCK], [LOCK, made("old")]]) {
    const folder = siteWith(lock, fetched);
    refuses(folder, `${notTheLocks(folder)}the madeUp of net is not the lock's`);
  }
  assert.deepEqual(one(siteWith(made("new"), made("new")), ["model"], false).fn, body);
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
  refuses(rebuilt, notTheLocks(rebuilt) + why, runIn(rebuilt, "npm run engine"));
});

test("a script that needs the lock's engine refuses another in the engine tests' words, and takes the lock's", () => {
  const old = siteWith(LOCK, lockWith(0, { sha256: "a0" })), local = lockWith(0, { source: LOCAL, sha256: "a build" });
  const noLock = siteWith(null, LOCK), back = siteWith(local, LOCK);
  for (const [folder, message] of [
    [old, `${notTheLocks(old)}the sha256 of engine-new is not the lock's. ${runIn(old)} first.`],
    [back, `${notTheLocks(back)}the sha256 of engine-new is not the lock's. ${runIn(back, "npm run engine")} first.`],
    [empty, `There is no engine in ${join(empty, "static", "engine")}. ${runIn(empty)} first.`],
    [noLock, `There is no engine.lock.json in ${noLock}. Get it back from Git first.`],
  ]) assert.throws(() => assertLockEngine(folder), { message });
  for (const folder of [site, siteWith(local, local)]) assert.doesNotThrow(() => assertLockEngine(folder));
});

test("without a lock, an engine test fails and asks for the lock", () => {
  const folder = siteWith(null, LOCK);
  refuses(folder, `There is no engine.lock.json in ${folder}`, "Get it back from Git");
});
