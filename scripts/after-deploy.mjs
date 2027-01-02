// The job after-deploy of .github/workflows/tests.yml, which the test jobs of a push's run need. It asks GitHub for a
// run that covers this one (coveringRun). With one, the test jobs stay out. Without one, it waits until the commit's
// Deploy has ended, so that the Deploy gets GitHub's places before the Tests do.
//   node scripts/after-deploy.mjs COMMIT BRANCH
// COMMIT is the full hash. The branch counts too, because a stage branch at the same commit has a Deploy of its own.
// It only reads, with gh, so it also runs on a person's machine.
// Its last line is "after-deploy: covered by run ID, attempt N: URL", which merge-site (in hearth) reads, or it says
// why the Tests start: the Deploy ended (green or not), no Deploy showed in the first minutes, or the limit passed. The
// exit code is 0 for each of them. Only a wrong call gives 2. Only the step output `covered` keeps the Tests out.
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const SECOND = 1000, MINUTE = 60 * SECOND;
export const EVERY = 15 * SECOND; // between two looks
export const NONE_AFTER = 3 * MINUTE; // no Deploy in the list by then: none comes. A push starts both in one second.
export const LIMIT = 15 * MINUTE; // the slowest Deploy of ten pushes to dev on 2026-12-26 ended after 12.5 minutes
export const CALL = MINUTE; // one call of gh. The last look can start EVERY after the limit and take this long.

/** The names of the test jobs, as GitHub lists them. scripts/test-parts.test.mjs compares them with tests.yml. */
export const TEST_JOBS = ["test (layout)", "test (long)", "test (recovery)", "test (other)", "test-webkit",
  "test-windows (layout)", "test-windows (long)", "test-windows (recovery)", "test-windows (other)"];

/**
 * The run that covers a push's Tests: the run with the newest result at the commit, if each of its test jobs is green.
 * A red or cancelled run that is newer than a green one is a doubt, and so is one that was started again and has not
 * ended: the Tests run. Two kinds of run have no result of their own and are passed over: one in its first attempt that
 * has not ended, such as the run that asks, and one that was covered itself, which is green with its test jobs left
 * out. A call that fails ends the search, so it meets one call's time limit at most.
 */
export function coveringRun(commit, { gh, say }) {
  const none = why => say(`after-deploy: no covering run: ${why}`);
  const ask = (path, key) => {
    const { list, fault } = listIn(gh(["api", `repos/{owner}/{repo}/actions/${path}`]), key);
    if (fault) none(`GitHub gave no answer: ${fault}`);
    return list;
  };
  const runs = ask(`workflows/tests.yml/runs?head_sha=${commit}&per_page=100`, "workflow_runs") ?? [];
  // GitHub lists them by their first start. A run that was started again has its newest result from its newest start
  for (const run of runs.sort((a, b) => b.run_started_at.localeCompare(a.run_started_at))) {
    if (run.head_sha !== commit || (run.status !== "completed" && run.run_attempt === 1)) continue;
    const state = run.conclusion ?? run.status;
    if (state !== "success") return void none(`the newest run that counts is ${state}: ${run.html_url}`);
    const jobs = ask(`runs/${run.id}/jobs?filter=latest&per_page=100`, "jobs"); // the newest attempt's
    if (!jobs) return;
    if (TEST_JOBS.every(name => jobs.some(job => job.name === name && job.conclusion === "success"))) return run;
  }
}

/** Waits, says each change, and returns why the wait ended. elapsed() gives the time since the script's start. */
export async function afterDeploy(commit, branch, { gh, wait, elapsed, say }) {
  const query = new URLSearchParams({ head_sha: commit, branch, per_page: "1" }); // the newest run comes first
  const path = `repos/{owner}/{repo}/actions/workflows/deploy.yml/runs?${query}`; // gh fills in the repository
  const passed = () => `${(elapsed() / MINUTE).toFixed(1)} min`;
  let told;
  for (;;) {
    const { list, fault } = listIn(gh(["api", path]), "workflow_runs");
    const run = list?.[0];
    if (run?.status === "completed") return `the Deploy ended as ${run.conclusion} after ${passed()}: ${run.html_url}`;
    const state = fault ? `GitHub gave no answer: ${fault}` : run ? `the Deploy is ${run.status}` : "no Deploy yet";
    if (state !== told) say(`after-deploy: ${told = state}`);
    // A failed call does not say that there is no Deploy, so it only counts towards the limit
    if (!fault && !run && elapsed() >= NONE_AFTER) return `no Deploy of this commit after ${passed()}`;
    if (elapsed() >= LIMIT) return `the limit passed after ${passed()}, and the last look said: ${state}`;
    await wait(EVERY);
  }
}

/** The list under this key in gh's answer, or why the answer cannot be read. */
function listIn({ status, stdout, stderr }, key) {
  if (status !== 0) return { fault: (stderr || stdout || "no message").trim().split("\n").at(-1) };
  try {
    const list = JSON.parse(stdout)[key];
    if (Array.isArray(list)) return { list };
  } catch {} // no JSON, or null
  return { fault: "it holds no list" };
}

if (import.meta.main) {
  const [commit, branch, ...more] = process.argv.slice(2);
  if (!/^[0-9a-f]{40}$/.test(commit ?? "") || !branch || more.length) {
    console.error("after-deploy: refused: give a commit's full hash and a branch");
    process.exit(2);
  }
  const gh = args => {
    const result = spawnSync("gh", args, { encoding: "utf8", windowsHide: true, timeout: CALL });
    return result.error ? { status: 1, stdout: "", stderr: result.error.message } : result;
  };
  const { GITHUB_RUN_ATTEMPT, GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env; // not set on a person's machine
  const start = Date.now(), elapsed = () => Date.now() - start, say = console.log;
  // Who starts a run again wants its tests. A cover would also turn a red run green with no test
  const run = GITHUB_RUN_ATTEMPT > 1 ? undefined : coveringRun(commit, { gh, say });
  if (run) {
    const line = `after-deploy: covered by run ${run.id}, attempt ${run.run_attempt}: ${run.html_url}`;
    // The log's line comes last: it is there only when the output, which keeps the Tests out, is there too
    if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${line}\n`);
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `covered=${run.id}\n`);
    say(line);
  } else {
    const why = await afterDeploy(commit, branch, { gh, wait: sleep, elapsed, say });
    say(`after-deploy: the Tests start: ${why}`);
  }
}
