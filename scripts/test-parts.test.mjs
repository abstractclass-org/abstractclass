// Tests that the parts of the browser tests in .github/workflows/tests.yml take each spec file once, on Linux (the job
// test) and on Windows (test-windows). A part's pattern goes to Playwright's --grep or --grep-invert, which test it
// against the case's project, file and titles, joined by spaces.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const workflow = readFileSync(join(root, ".github/workflows/tests.yml"), "utf8").replaceAll("\r\n", "\n");
const specs = readdirSync(join(root, "apps/hedgeschool/tests")).filter(name => name.endsWith(".spec.ts"));
const lists = [...workflow.matchAll(/^ *LONG_SPECS: (\S+)$/gm)].map(match => match[1]);

/** The parts of a job: the names in its matrix, and the option and the pattern that its command gives each name. */
function partsOf(job) {
  const text = workflow.split(/^(?= {2}[\w-]+:$)/m).find(block => block.startsWith(`  ${job}:\n`));
  assert.ok(text, `tests.yml has the job ${job}`);
  assert.ok(text.includes('npx playwright test --project=chromium "${part[@]}"'), `${job}'s command takes its part`);
  const arms = [...text.matchAll(/^ *(\w+)\) part=\((--grep|--grep-invert) "([^"]+)"\) ;;$/gm)];
  return {
    matrix: text.match(/^ *part: \[(.+)\]$/m)?.[1].split(", "),
    arms: arms.map(([, name, option, pattern]) => ({ name, option, pattern: pattern.replace("$LONG_SPECS", lists[0]) })),
  };
}
const takersOf = (arms, file) => arms
  .filter(({ option, pattern }) => new RegExp(pattern).test(`chromium ${file} a title`) === (option === "--grep"))
  .map(({ name }) => name);

test("one list LONG_SPECS serves both systems, and each of its names is a spec file, named once", () => {
  assert.equal(lists.length, 1);
  const names = lists[0].split("|");
  assert.deepEqual(names.filter(name => !specs.includes(`${name}.spec.ts`)), []);
  assert.equal(new Set(names).size, names.length);
});

for (const job of ["test", "test-windows"]) {
  test(`the parts of the job ${job} take each spec file once, and a new one goes into "other"`, () => {
    const { matrix, arms } = partsOf(job);
    assert.deepEqual(matrix, ["layout", "long", "other"]);
    assert.deepEqual(arms.map(({ name }) => name), matrix);
    const taken = Object.fromEntries(specs.map(file => [file, takersOf(arms, file)]));
    assert.deepEqual(Object.entries(taken).filter(([, parts]) => parts.length !== 1), []);
    assert.deepEqual(taken["layout.spec.ts"], ["layout"]);
    for (const name of lists[0].split("|")) assert.deepEqual(taken[`${name}.spec.ts`], ["long"]);
    assert.deepEqual(takersOf(arms, "a-new-page.spec.ts"), ["other"]);
    assert.deepEqual(takersOf(arms, "review-layout.spec.ts"), ["other"]);
  });
}
