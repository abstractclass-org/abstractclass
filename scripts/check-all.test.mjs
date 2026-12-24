// check:all's steps after a failed one (check-all.mjs), with no step run: a stand-in says which steps fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { basename } from "node:path";
import { allSteps, endOf, resultsOf } from "./check-all.mjs";

/** The names of the steps that run, and the results, when the steps in `failing` fail. */
function after(failing, steps = allSteps) {
  const ran = [];
  const results = resultsOf(steps, ({ name }) => { ran.push(name); return !failing.includes(name); });
  return { ran, results, skipped: results.filter(r => r.status === "SKIP").map(r => r.name) };
}

// The steps that a failed step skips: an engine step those that read its files, and a build the check of that build. A
// check of a skipped build is a SKIP too, so each engine step has the checks of its builds.
const NEEDS = {
  engine: ["site-test", "build", "build-sizes"],
  "cyanotype-engine": ["cyanotype-test", "cyanotype-build-no-key", "cyanotype-no-posthog", "cyanotype-build",
                       "cyanotype-build-sizes"],
  "mistak-engine": ["mistak-test", "mistak-build-no-key", "mistak-no-posthog", "mistak-build", "mistak-build-sizes"],
  build: ["build-sizes"],
  "cyanotype-build-no-key": ["cyanotype-no-posthog"],
  "cyanotype-build": ["cyanotype-build-sizes"],
  "mistak-build-no-key": ["mistak-no-posthog"],
  "mistak-build": ["mistak-build-sizes"],
};
for (const [failed, needs] of Object.entries(NEEDS)) {
  test(`${failed} fails: only the steps that need its files are skipped`, () => {
    const { ran, results, skipped } = after([failed]);
    assert.deepEqual(skipped, needs);
    assert.deepEqual(ran, allSteps.map(s => s.name).filter(name => !needs.includes(name)));
    const { line, code } = endOf(results);
    assert.equal(code, 1);
    assert.equal(line, `check:all: FAIL: ${allSteps.map(({ name }) =>
      `${name === failed ? "FAIL" : needs.includes(name) ? "SKIP" : "PASS"} ${name}`).join(", ")}`);
  });
}

test("each needed step is an engine step or a build, and comes before", () => {
  const names = allSteps.map(s => s.name);
  for (const [i, { name, needs }] of allSteps.entries()) {
    if (needs) assert.ok(needs in NEEDS && names.indexOf(needs) < i, `${name} needs ${needs}`);
  }
});

test("each check of a build needs the last build before it in its folder", () => {
  for (const [i, { name, command, needs }] of allSteps.entries()) {
    const app = command.match(/^node scripts\/(?:build-sizes|no-posthog)\.mjs (apps\/\w+)\/build$/)?.[1];
    if (!app) continue;
    const build = allSteps.slice(0, i).findLast(step =>
      step.command === "npm run build" && basename(step.cwd) === basename(app));
    assert.equal(needs, build.name, name);
  }
});

test("another failed step skips nothing", () => {
  const { ran, results, skipped } = after(["site-check"]);
  assert.deepEqual(skipped, []);
  assert.equal(ran.length, allSteps.length);
  assert.equal(endOf(results).code, 1);
});

test("with --only, a step runs without the step that it needs", () => {
  for (const name of ["mistak-test", "mistak-build-sizes"]) {
    const { ran, results } = after([], allSteps.filter(s => s.name === name));
    assert.deepEqual(ran, [name]);
    assert.deepEqual(endOf(results), { line: `check:all: PASS: PASS ${name}`, code: 0 });
  }
});
