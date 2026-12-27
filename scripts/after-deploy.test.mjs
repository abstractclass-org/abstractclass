// The run that covers a push's Tests, and their wait for the Deploy (after-deploy.mjs), on made-up answers of GitHub and
// a made-up clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterDeploy, coveringRun, EVERY, LIMIT, NONE_AFTER, TEST_JOBS } from "./after-deploy.mjs";

const script = join(import.meta.dirname, "after-deploy.mjs");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const answer = value => ({ status: 0, stdout: JSON.stringify(value), stderr: "" });
const none = answer({ workflow_runs: [] });
const deploy = (status, conclusion = null) =>
  answer({ workflow_runs: [{ status, conclusion, html_url: "https://run/5" }] });
const failed = { status: 1, stdout: "", stderr: "warning\ngh: HTTP 502\n" };

/** Calls afterDeploy with these answers, one for each look. The last one repeats. */
async function call(...answers) {
  let time = 0;
  const asked = [], said = [];
  const why = await afterDeploy(COMMIT, "dev", {
    gh: args => { asked.push(args); return answers.length > 1 ? answers.shift() : answers[0]; },
    wait: async ms => { time += ms; },
    elapsed: () => time,
    say: line => said.push(line),
  });
  return { why, asked, said, time };
}

// Each run started at the hour of its number, and GitHub lists the newest first
const run = (id, more) => ({ id, head_sha: COMMIT, status: "completed", conclusion: "success", run_attempt: 1,
  run_started_at: `2026-12-27T0${id}:00:00Z`, html_url: `https://run/${id}`, ...more });
const asking = run(9, { status: "in_progress", conclusion: null }); // the list holds the run that asks too
const green = ["after-deploy", ...TEST_JOBS].map(name => ({ name, conclusion: "success" }));
/** The green jobs, with this conclusion for the one with this name. */
const but = (name, conclusion) => green.map(job => job.name === name ? { name, conclusion } : job);
// GitHub reads a job's `if` before its matrix. So it lists a job that was left out once, by the text of its `name:`
const covered = [green[0], ...["test (${{ matrix.part }})", "test-webkit", "test-windows (${{ matrix.part }})"]
  .map(name => ({ name, conclusion: "skipped" }))];

/** Calls coveringRun with these runs in GitHub's list, and the jobs of each by its id. A string is a raw answer. */
function cover(runs, jobs = {}) {
  const asked = [], said = [];
  const raw = value => typeof value === "string" ? { status: 0, stdout: value, stderr: "" } : value;
  const found = coveringRun(COMMIT, {
    gh: ([, path]) => {
      asked.push(path);
      const id = path.match(/runs\/(\d+)\/jobs/)?.[1];
      const [value, key] = id ? [jobs[id] ?? green, "jobs"] : [runs, "workflow_runs"];
      return Array.isArray(value) ? answer({ [key]: value }) : raw(value);
    },
    say: line => said.push(line),
  });
  return { id: found?.id, asked, said };
}

test("a green run at the commit covers the push, when each test job of its newest attempt is green", () => {
  const { id, asked } = cover([asking, run(5, { run_attempt: 2 })]);
  assert.equal(id, 5);
  assert.deepEqual(asked, [
    `repos/{owner}/{repo}/actions/workflows/tests.yml/runs?head_sha=${COMMIT}&per_page=100`,
    "repos/{owner}/{repo}/actions/runs/5/jobs?filter=latest&per_page=100",
  ]);
});

for (const [name, runs] of Object.entries({
  "no run": [],
  "a red run": [run(5, { conclusion: "failure" })],
  "an unfinished run": [asking],
  "a run at another commit": [run(5, { head_sha: "f".repeat(40) })],
})) test(`${name} covers nothing, and its jobs are not read`, () => {
  const { id, asked } = cover(runs);
  assert.equal(id, undefined);
  assert.equal(asked.length, 1);
});

for (const conclusion of ["failure", "cancelled"]) test(`the newest result decides, beside a ${conclusion}`, () => {
  const { id, said } = cover([asking, run(6, { conclusion }), run(5)]);
  assert.equal(id, undefined);
  assert.deepEqual(said, [`after-deploy: no covering run: the newest run that counts is ${conclusion}: https://run/6`]);
  assert.equal(cover([run(6), run(5, { conclusion })]).id, 6);
  // A run that was started again keeps its place in the list
  const again = run(5, { conclusion, run_attempt: 2, run_started_at: run(7).run_started_at });
  assert.equal(cover([run(6), again]).id, undefined);
});

test("a newer run that has not ended hides no green one, unless it was started again after a result", () => {
  const waiting = { status: "queued", conclusion: null };
  assert.equal(cover([asking, run(6, waiting), run(5)]).id, 5);
  assert.equal(cover([asking, run(6, { ...waiting, run_attempt: 2 }), run(5)]).id, undefined);
});

test("a run without each test job green covers nothing", () => {
  for (const name of TEST_JOBS) {
    assert.equal(cover([run(5)], { 5: green.filter(job => job.name !== name) }).id, undefined, name);
  }
  for (const conclusion of ["failure", "cancelled", "skipped", null]) {
    assert.equal(cover([run(5)], { 5: but(TEST_JOBS[0], conclusion) }).id, undefined, `${conclusion}`);
  }
});

test("a run that was itself covered covers nothing, and the run behind it still does", () => {
  assert.equal(cover([run(6)], { 6: covered }).id, undefined);
  assert.equal(cover([run(6), run(5)], { 6: covered }).id, 5);
});

test("a call that fails or gives no list covers nothing, and the log says why", () => {
  for (const [odd, why] of [[failed, "gh: HTTP 502"], ["<html>", "it holds no list"], ["null", "it holds no list"],
    ['{"message":"Not Found"}', "it holds no list"]]) {
    for (const { id, said } of [cover(odd), cover([run(6), run(5)], { 6: odd })]) {
      assert.equal(id, undefined);
      assert.deepEqual(said, [`after-deploy: no covering run: GitHub gave no answer: ${why}`]);
    }
  }
});

test("one look at the newest Deploy of the commit on the branch ends the wait when that Deploy has ended", async () => {
  const { why, asked, time } = await call(deploy("completed", "success"));
  assert.deepEqual(asked, [["api",
    `repos/{owner}/{repo}/actions/workflows/deploy.yml/runs?head_sha=${COMMIT}&branch=dev&per_page=1`]]);
  assert.equal(why, "the Deploy ended as success after 0.0 min: https://run/5");
  assert.equal(time, 0);
});

test("it waits for a Deploy that is queued and then runs, and says each state once", async () => {
  const { why, said, time } = await call(deploy("queued"), deploy("queued"), deploy("in_progress"),
    deploy("in_progress"), deploy("completed", "success"));
  assert.equal(why, "the Deploy ended as success after 1.0 min: https://run/5");
  assert.deepEqual(said, ["after-deploy: the Deploy is queued", "after-deploy: the Deploy is in_progress"]);
  assert.equal(time, 4 * EVERY);
});

for (const conclusion of ["failure", "cancelled"]) {
  test(`a Deploy that ended as ${conclusion} ends the wait too`, async () => {
    const { why } = await call(deploy("in_progress"), deploy("completed", conclusion));
    assert.equal(why, `the Deploy ended as ${conclusion} after 0.3 min: https://run/5`);
  });
}

test("a Deploy that is not in the list yet is waited for", async () => {
  const { why, said } = await call(none, none, deploy("in_progress"), deploy("completed", "success"));
  assert.match(why, /^the Deploy ended as success/);
  assert.deepEqual(said, ["after-deploy: no Deploy yet", "after-deploy: the Deploy is in_progress"]);
});

test("a Deploy that never shows ends the wait after 3 minutes", async () => {
  const { why, time } = await call(none);
  assert.equal(why, "no Deploy of this commit after 3.0 min");
  assert.equal(time, NONE_AFTER);
});

test("a Deploy that does not end stops the wait at the limit", async () => {
  const { why, time } = await call(deploy("in_progress"));
  assert.equal(why, "the limit passed after 15.0 min, and the last look said: the Deploy is in_progress");
  assert.equal(time, LIMIT);
});

test("a call that fails is asked again, and is no missing Deploy", async () => {
  const { why, said } = await call(...Array(20).fill(failed), deploy("completed", "success"));
  assert.equal(why, "the Deploy ended as success after 5.0 min: https://run/5");
  assert.deepEqual(said, ["after-deploy: GitHub gave no answer: gh: HTTP 502"]);
});

test("calls that all fail, or that give no list, stop the wait at the limit", async () => {
  const always = await call(failed);
  assert.equal(always.why,
    "the limit passed after 15.0 min, and the last look said: GitHub gave no answer: gh: HTTP 502");
  assert.equal(always.time, LIMIT);
  for (const odd of [{ status: 0, stdout: "<html>", stderr: "" }, answer({ message: "Not Found" })]) {
    assert.match((await call(odd)).why, /GitHub gave no answer: it holds no list$/);
  }
});

/** Calls the script as the workflow does, with a gh that gives the first answer whose key is in the path. */
function callScript(answers, attempt = 1) {
  const fake = `import child from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    const answers = ${JSON.stringify(Object.entries(answers))};
    let time = 0;
    Date.now = () => time;
    child.spawnSync = (gh, [, path]) => {
      time += 60_000; // each call takes a minute
      return answers.find(([part]) => path.includes(part))[1];
    };
    syncBuiltinESMExports();`;
  const folder = mkdtempSync(join(tmpdir(), "after-deploy-"));
  try {
    const files = { GITHUB_OUTPUT: join(folder, "output"), GITHUB_STEP_SUMMARY: join(folder, "summary") };
    for (const file of Object.values(files)) writeFileSync(file, "");
    const { status, stdout, stderr } = spawnSync(process.execPath,
      ["--import", `data:text/javascript,${encodeURIComponent(fake)}`, script, COMMIT, "dev"],
      { encoding: "utf8", env: { ...process.env, ...files, GITHUB_RUN_ATTEMPT: `${attempt}` } });
    assert.equal(status, 0, stderr);
    return { stdout, output: readFileSync(files.GITHUB_OUTPUT, "utf8"),
      summary: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8") };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

// In a Node without import.meta.main (older than 22.18) the script does nothing and exits with 0: these three fail
// there.
const covering = {
  "/tests.yml/": answer({ workflow_runs: [asking, run(5, { run_attempt: 2 })] }),
  "/runs/5/jobs": answer({ jobs: green }),
  "/deploy.yml/": deploy("completed", "success"),
};
test("a covered call names the run in its last line, the summary and the output, and waits for no Deploy", () => {
  const line = "after-deploy: covered by run 5, attempt 2: https://run/5\n";
  assert.deepEqual(callScript(covering), { stdout: line, output: "covered=5\n", summary: line });
});

test("a run that is started again is not covered, so a red run turns green by its tests alone", () => {
  assert.deepEqual(callScript(covering, 2), {
    stdout: "after-deploy: the Tests start: the Deploy ended as success after 1.0 min: https://run/5\n",
    output: "", summary: "",
  });
});

test("any other call ends with the line that says why the wait ended, and gives no output", () => {
  assert.deepEqual(callScript({ "/tests.yml/": none, "/deploy.yml/": deploy("completed", "success") }), {
    stdout: "after-deploy: the Tests start: the Deploy ended as success after 2.0 min: https://run/5\n",
    output: "", summary: "",
  });
});

test("a wrong call is refused before it asks GitHub", () => {
  for (const args of [[], ["0123456", "dev"], [COMMIT], [COMMIT, "dev", "more"]]) {
    const { status, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(status, 2);
    assert.match(stderr, /^after-deploy: refused: /);
  }
});
