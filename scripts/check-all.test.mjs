// check:all's steps after a failed one (check-all.mjs), with no step run: a stand-in says which steps fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { allSteps, endOf, resultsOf } from "./check-all.mjs";

/** The names of the steps that run, and the results, when the steps in `failing` fail. */
function after(failing, steps = allSteps) {
  const ran = [];
  const results = resultsOf(steps, ({ name }) => { ran.push(name); return !failing.includes(name); });
  return { ran, results, skipped: results.filter(r => r.status === "SKIP").map(r => r.name) };
}

const NEEDS = {
  engine: ["site-test", "build", "build-sizes"],
  "cyanotype-engine": ["cyanotype-test", "cyanotype-build-no-key", "cyanotype-no-posthog", "cyanotype-build",
                       "cyanotype-build-sizes"],
  "mistak-engine": ["mistak-test", "mistak-build-no-key", "mistak-no-posthog", "mistak-build", "mistak-build-sizes"],
};
for (const [engine, needs] of Object.entries(NEEDS)) {
  test(`${engine} fails: only the steps that need its files are skipped`, () => {
    const { ran, results, skipped } = after([engine]);
    assert.deepEqual(skipped, needs);
    assert.deepEqual(ran, allSteps.map(s => s.name).filter(name => !needs.includes(name)));
    const { line, code } = endOf(results);
    assert.equal(code, 1);
    assert.equal(line, `check:all: FAIL: ${allSteps.map(({ name }) =>
      `${name === engine ? "FAIL" : needs.includes(name) ? "SKIP" : "PASS"} ${name}`).join(", ")}`);
  });
}

test("each needed step is an engine step that comes before", () => {
  const names = allSteps.map(s => s.name);
  for (const [i, { name, needs }] of allSteps.entries()) {
    if (needs) assert.ok(needs in NEEDS && names.indexOf(needs) < i, `${name} needs ${needs}`);
  }
});

test("another failed step skips nothing", () => {
  const { ran, results, skipped } = after(["site-check"]);
  assert.deepEqual(skipped, []);
  assert.equal(ran.length, allSteps.length);
  assert.equal(endOf(results).code, 1);
});

test("with --only, a step runs without its engine step", () => {
  const { ran, results } = after([], allSteps.filter(s => s.name === "mistak-test"));
  assert.deepEqual(ran, ["mistak-test"]);
  assert.deepEqual(endOf(results), { line: "check:all: PASS: PASS mistak-test", code: 0 });
});
