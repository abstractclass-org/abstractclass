// Tests that the parts of the browser tests in .github/workflows/tests.yml take each spec file once, on Linux (the job
// test) and on Windows (test-windows). A part's pattern goes to Playwright's --grep or --grep-invert, which test it
// against the case's project, file and titles, joined by spaces.
// Also that each check of check:all runs in each run that no other run covers: "test (long)" runs them all, and each
// other job the engine and build steps. And that "test (long)" runs the tests of the Git hooks. And that the parts of
// a job, which install the same browser, share one cache of it. And that each job of the tests starts after the job
// after-deploy, unless that job named a run that covers this one, and that the script of that job knows each test job
// by its name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CYANOTYPE_BUILD, partnerTag } from "../apps/hedgeschool/tests/partner-build.ts";
import { CALL, EVERY, LIMIT, TEST_JOBS } from "./after-deploy.mjs";

const root = join(import.meta.dirname, "..");
const workflow = readFileSync(join(root, ".github/workflows/tests.yml"), "utf8").replaceAll("\r\n", "\n");
const specs = readdirSync(join(root, "apps/hedgeschool/tests")).filter(name => name.endsWith(".spec.ts"));
/** The values that the workflow gives a variable of its env: one for each place that sets it, with the deeper lines
 *  under it, also after an empty line. A value in double quotes can go over several lines, each with a \ at its end and
 *  four spaces before the next: YAML joins them. Another form over several lines keeps a \, a quote or a line's end,
 *  which no spec file's name has. */
const envValues = name => [...workflow.matchAll(new RegExp(`^( *)${name}: *(.*(?:\\s*\\n\\1 .*)*)$`, "gm"))]
  .map(([, , value]) => value.replace(/^"([^"]*)"$/, (_, text) => text.replace(/\\\n {4}/g, "")));
/** The workflow's lists of spec files, by the part that takes each one. */
const LISTS = { long: "LONG_SPECS", recovery: "RECOVERY_SPECS" };
const PARTS = ["layout", ...Object.keys(LISTS), "other"];
const namesOf = part => envValues(LISTS[part])[0].split("|");

/** The text of each job, by its name. */
const jobs = Object.fromEntries(workflow.slice(workflow.indexOf("\njobs:\n")).split(/^(?= {2}[\w-]+:$)/m).slice(1)
  .map(text => [text.match(/^ {2}([\w-]+):/)[1], text]));
const WAIT = "after-deploy"; // the one job that runs no test
const testJobs = Object.keys(jobs).filter(job => job !== WAIT);

/** The parts of a job: the names in its matrix, and the option and the pattern that its command gives each name. */
function partsOf(job) {
  const text = jobs[job];
  assert.ok(text, `tests.yml has the job ${job}`);
  assert.ok(text.includes('npx playwright test --project=chromium "${part[@]}"'), `${job}'s command takes its part`);
  const arms = [...text.matchAll(/^ *(\w+)\) part=\((--grep|--grep-invert) "([^"]+)"\) ;;$/gm)];
  return {
    matrix: text.match(/^ *part: \[(.+)\]$/m)?.[1].split(", "),
    arms: arms.map(([, name, option, pattern]) =>
      ({ name, option, pattern: pattern.replace(/\$(\w+)/g, (_, list) => envValues(list)[0]) })),
  };
}
const takersOf = (arms, file, title = "a title") => arms
  .filter(({ option, pattern }) => new RegExp(pattern).test(`chromium ${file} ${title}`) === (option === "--grep"))
  .map(({ name }) => name);

test("one list of each named part serves both systems, and each name is a spec file, named once in all lists", () => {
  for (const list of Object.values(LISTS)) assert.equal(envValues(list).length, 1, list);
  const names = Object.keys(LISTS).flatMap(namesOf);
  assert.deepEqual(names.filter(name => !specs.includes(`${name}.spec.ts`)), []);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
});

for (const job of ["test", "test-windows"]) {
  test(`the parts of the job ${job} take each spec file once, and a new one goes into "other"`, () => {
    const { matrix, arms } = partsOf(job);
    assert.deepEqual(matrix, PARTS);
    assert.deepEqual(arms.map(({ name }) => name), matrix);
    const taken = Object.fromEntries(specs.map(file => [file, takersOf(arms, file)]));
    assert.deepEqual(Object.entries(taken).filter(([, parts]) => parts.length !== 1), []);
    assert.deepEqual(taken["layout.spec.ts"], ["layout"]);
    for (const part of Object.keys(LISTS))
      for (const name of namesOf(part)) assert.deepEqual(taken[`${name}.spec.ts`], [part], name);
    assert.deepEqual(takersOf(arms, "a-new-page.spec.ts"), ["other"]);
    assert.deepEqual(takersOf(arms, "review-layout.spec.ts"), ["other"]);
  });
}

// Playwright adds a case's tags after its title. Only "test (long)" makes the builds of the cases with this tag.
test("the cases that need a partners' test build run in test (long), and in no part on Windows", () => {
  const files = specs.filter(name => readFileSync(join(root, "apps/hedgeschool/tests", name), "utf8")
    .includes('from "./partner-build.ts"'));
  assert.ok(files.length > 0, "a spec file takes partner-build.ts");
  const title = `a title ${partnerTag(CYANOTYPE_BUILD)}`;
  const parts = job => files.map(file => [file, takersOf(partsOf(job).arms, file, title)]);
  assert.deepEqual(parts("test"), files.map(file => [file, ["long"]]));
  assert.deepEqual(parts("test-windows"), files.map(file => [file, []]));
});

/** A job's steps, in order: each one's lines without the comments. */
const stepsOf = job => jobs[job].replace(/^ *#.*\n/gm, "").split(/^ {6}- /m).slice(1);
/** The value of a step's key, or undefined. */
const valueOf = (step, key) => step.match(new RegExp(`^ *${key}: (.+)$`, "m"))?.[1];
/** Whether a step runs the script that waits for the Deploy. */
const isWait = step => valueOf(step, "run")?.startsWith("node scripts/after-deploy.mjs ");

test("each test job starts after the job after-deploy, unless that job's output names a covering run", () => {
  assert.ok(jobs[WAIT], `tests.yml has the job ${WAIT}`);
  for (const job of testJobs) {
    assert.deepEqual(jobs[job].match(/^ {4}(needs|if|continue-on-error): .+$/gm),
      [`    needs: ${WAIT}`, "    if: ${{ !cancelled() && !needs.after-deploy.outputs.covered }}"], job);
  }
  assert.doesNotMatch(jobs[WAIT], /^ {4}(needs|if):/m);
  const steps = stepsOf(WAIT);
  for (const step of steps) {
    assert.equal(valueOf(step, "if"), "github.event_name == 'push'"); // a run by hand waits for nothing
    assert.equal(valueOf(step, "continue-on-error"), "true");
  }
  const wait = steps.findIndex(isWait);
  const node = steps.findIndex(step => valueOf(step, "node-version-file") === ".node-version");
  assert.ok(node >= 0 && node < wait, "the script runs in the Node of .node-version");
  // The output is the script's own, so it is empty when the step was left out, failed or was stopped
  assert.deepEqual(jobs[WAIT].match(/^ {4}outputs:\n(?: {6}.+\n)+/m)?.[0].trim().split(/\n */),
    ["outputs:", `covered: \${{ steps.${valueOf(steps[wait], "id")}.outputs.covered }}`]);
});

test("after-deploy.mjs looks for each test job of the workflow in a run, by the name that GitHub gives it", () => {
  const names = testJobs.flatMap(job => {
    const name = jobs[job].match(/^ {4}name: (.+)$/m)?.[1] ?? job;
    const matrix = jobs[job].match(/^ {6}matrix:\n((?: {8,}.+\n)+)/m)?.[1].replace(/^ *#.*\n/gm, "");
    if (!matrix) return [name];
    // Only a matrix of parts alone can be read here. Another one needs its names worked out
    const parts = matrix.match(/^ {8}part: \[(.+)\]\n$/)?.[1].split(", ");
    assert.ok(parts && name.includes("${{ matrix.part }}"), `${job}: its matrix has the parts alone, and its name them`);
    return parts.map(part => name.replace("${{ matrix.part }}", part));
  });
  assert.deepEqual([...TEST_JOBS].sort(), names.sort());
});

test("the wait for the Deploy ends before its step's limit, and the steps' limits before the job's", () => {
  const minutes = text => Number(valueOf(text, "timeout-minutes")); // NaN with no limit, which fails each comparison
  const steps = stepsOf(WAIT);
  const wait = steps.find(isWait);
  assert.ok((LIMIT + EVERY + CALL) / 60_000 < minutes(wait), "the script says why it ended before its step is stopped");
  const together = steps.reduce((sum, step) => sum + minutes(step), 0);
  assert.ok(together < minutes(jobs[WAIT]), `${together} minutes of steps: the job's limit would leave the job red`);
});

test("test (long) runs the whole check:all, and each other test job its engine and build steps", () => {
  const whole = "npm run check:all";
  const builds = "npm run check:all -- --only ${{ env.BUILD_STEPS }}";
  const expected = {
    test: [["matrix.part == 'long'", whole], ["matrix.part != 'long'", builds]],
    "test-webkit": [[undefined, builds]],
    "test-windows": [[undefined, builds]],
  };
  assert.deepEqual(testJobs, Object.keys(expected));
  for (const [job, runs] of Object.entries(expected)) {
    const steps = stepsOf(job);
    const checks = steps.filter(step => step.includes("check:all"));
    assert.deepEqual(checks.map(step => [valueOf(step, "if"), valueOf(step, "run")]), runs, job);
    // A failed check fails its job, before the browser tests.
    for (const step of checks) assert.equal(valueOf(step, "continue-on-error"), undefined, job);
    assert.ok(steps.indexOf(checks.at(-1)) < steps.findIndex(step => valueOf(step, "id") === "browser"), job);
  }
  assert.ok(partsOf("test").matrix.includes("long"));
  // check:all's step engine-paths reads the whole history.
  assert.equal(valueOf(stepsOf("test").find(step => step.includes("actions/checkout@")), "fetch-depth"), "0");
});

test("test (long) runs each test file of the Git hooks, before check:all", () => {
  const files = readdirSync(join(root, "scripts")).filter(name => name.endsWith(".test.sh")).sort();
  assert.ok(files.length > 0, "scripts/ has the tests of the hooks");
  const steps = stepsOf("test");
  const hooks = steps.findIndex(step => step.includes(".test.sh"));
  assert.ok(hooks >= 0, "the job test has a step that runs them");
  assert.deepEqual(steps[hooks].match(/^ *sh scripts\/\S+$/gm)?.map(line => line.trim()).sort(),
    files.map(name => `sh scripts/${name}`));
  assert.equal(valueOf(steps[hooks], "if"), "matrix.part == 'long'");
  assert.equal(valueOf(steps[hooks], "working-directory"), ".");
  assert.equal(valueOf(steps[hooks], "continue-on-error"), undefined); // a red one fails the job
  assert.ok(hooks < steps.findIndex(step => step.includes("check:all")));
});

test("BUILD_STEPS holds each engine and build step of check:all that the browser tests need", () => {
  const checkAll = readFileSync(join(root, "scripts/check-all.mjs"), "utf8");
  const names = [...checkAll.matchAll(/\bname: "([\w-]+)"/g)].map(match => match[1]);
  // A site's name can hold a hyphen too.
  assert.deepEqual(envValues("BUILD_STEPS"), [names.filter(name => /(^|-)(engine|build)$/.test(name)).join(",")]);
});

test("the parts of a job share one cache of Playwright's browsers, and no two jobs do", () => {
  const keys = testJobs.map(job => jobs[job].match(/^ *echo "playwright=(.+)"$/m)?.[1]);
  for (const key of keys) assert.match(key ?? "no key", /^playwright-[a-z]+-\$\{\{ hashFiles\([^)]+\) \}\}$/);
  assert.equal(new Set(keys).size, keys.length);
});
