import { test, type TestFn, type TestOptions } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactKind } from "../client.ts";
import { engineTests, type EngineTest } from "./engineTests.ts";

// The rule of the engine tests (engineTests.ts) on a made-up site's folder, with and without its manifest: a stand-in
// for node:test's `test` keeps what the rule gives it.
const root = mkdtempSync(join(tmpdir(), "engine-tests-"));
test.after(() => rmSync(root, { recursive: true }));
const empty = join(root, "empty"), site = join(root, "site"), engine = join(site, "static", "engine");
mkdirSync(engine, { recursive: true });
const MANIFEST = { artifacts: [{ id: "net", kind: "model", url: "/engine/net.bin.gz" }] };
writeFileSync(join(engine, "manifest.json"), JSON.stringify(MANIFEST));

const given: { name: string; options: TestOptions; fn: TestFn }[] = [];
const run: EngineTest = async (name: string, a: TestOptions | TestFn, b?: TestFn) => {
  given.push(typeof a === "function" ? { name, options: {}, fn: a } : { name, options: a, fn: b! });
};
const body = () => assert.fail("the test's own body");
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

test("without its files, an engine test fails with the command and the variable", () => {
  const cases = [[empty, "model", "engine"], [site, "practice-module", "practice-module"]] as const;
  for (const [folder, kind, lacks] of cases) {
    const { manifest, name, options, fn } = one(folder, [kind], false);
    assert.equal(manifest, null);
    assert.equal(name, "a test");
    assert.equal(options.skip, undefined);
    assert.throws(fn as () => void, {
      message: `There is no ${lacks} in ${join(folder, "static", "engine")}. `
        + `Run \`npm run engine -- --deploy\` in ${folder} first. `
        + "To skip the engine tests on purpose, set the environment variable SKIP_ENGINE_TESTS to 1.",
    });
  }
});

test("without its files, with the variable, an engine test skips and says why", () => {
  const { manifest, options } = one(empty, ["model"], true);
  assert.equal(manifest, null);
  assert.equal(options.skip, `There is no engine in ${join(empty, "static", "engine")} (SKIP_ENGINE_TESTS=1)`);
});
