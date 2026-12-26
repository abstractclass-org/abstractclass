// The wait of a push's Tests for its Deploy (after-deploy.mjs), on made-up answers of GitHub and a made-up clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { afterDeploy, EVERY, LIMIT, NONE_AFTER } from "./after-deploy.mjs";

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
    now: () => time,
    say: line => said.push(line),
  });
  return { why, asked, said, time };
}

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
    assert.match((await call(odd)).why, /GitHub gave no answer: it is no list of runs$/);
  }
});

// The call as the workflow makes it, with a gh that answers at once. In a Node without import.meta.main (older than
// 22.18) the script does nothing and exits with 0: this case fails there.
test("a call ends with the line that says why the wait ended", () => {
  const fake = `import child from "node:child_process";
    import { syncBuiltinESMExports } from "node:module";
    child.spawnSync = () => (${JSON.stringify(deploy("completed", "success"))});
    syncBuiltinESMExports();`;
  const { status, stdout, stderr } = spawnSync(process.execPath,
    ["--import", `data:text/javascript,${encodeURIComponent(fake)}`, script, COMMIT, "dev"], { encoding: "utf8" });
  assert.equal(stdout, "after-deploy: the Tests start: the Deploy ended as success after 0.0 min: https://run/5\n",
    stderr);
  assert.equal(status, 0);
});

test("a wrong call is refused before it asks GitHub", () => {
  for (const args of [[], ["0123456", "dev"], [COMMIT], [COMMIT, "dev", "more"]]) {
    const { status, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    assert.equal(status, 2);
    assert.match(stderr, /^after-deploy: refused: /);
  }
});
