// Waits until the Deploy of a commit has ended, so that a push's Deploy gets GitHub's places before its Tests do: the
// job after-deploy of .github/workflows/tests.yml, which the other jobs of a run need.
//   node scripts/after-deploy.mjs COMMIT BRANCH
// COMMIT is the full hash. The branch counts too, because a stage branch at the same commit has a Deploy of its own.
// It only reads, with gh, so it also runs on a person's machine.
// Its last line says why the wait ended: the Deploy ended (green or not), no Deploy showed in the first minutes, or the
// limit passed. The exit code is 0 for each of them: the Tests run whatever the Deploy did. Only a wrong call gives 2.
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const SECOND = 1000, MINUTE = 60 * SECOND;
export const EVERY = 15 * SECOND; // between two looks
export const NONE_AFTER = 3 * MINUTE; // no Deploy in the list by then: none comes. A push starts both in one second.
export const LIMIT = 15 * MINUTE; // the slowest Deploy of ten pushes to dev on 2026-12-26 ended after 12.5 minutes
export const CALL = MINUTE; // one call of gh. The last look can start EVERY after the limit and take this long.

/** Waits, says each change that it sees, and returns the reason why the wait ended. */
export async function afterDeploy(commit, branch, { gh, wait, now, say }) {
  const query = new URLSearchParams({ head_sha: commit, branch, per_page: "1" }); // the newest run comes first
  const path = `repos/{owner}/{repo}/actions/workflows/deploy.yml/runs?${query}`; // gh fills in the repository
  const start = now();
  const passed = () => `${((now() - start) / MINUTE).toFixed(1)} min`;
  let told;
  for (;;) {
    const { run, fault } = look(gh(["api", path]));
    if (run?.status === "completed") return `the Deploy ended as ${run.conclusion} after ${passed()}: ${run.html_url}`;
    const state = fault ? `GitHub gave no answer: ${fault}` : run ? `the Deploy is ${run.status}` : "no Deploy yet";
    if (state !== told) say(`after-deploy: ${told = state}`);
    // A failed call does not say that there is no Deploy, so it only counts towards the limit
    if (!fault && !run && now() - start >= NONE_AFTER) return `no Deploy of this commit after ${passed()}`;
    if (now() - start >= LIMIT) return `the limit passed after ${passed()}, and the last look said: ${state}`;
    await wait(EVERY);
  }
}

/** The newest run in gh's answer, or why the answer cannot be read. */
function look({ status, stdout, stderr }) {
  if (status !== 0) return { fault: (stderr || stdout || "no message").trim().split("\n").at(-1) };
  try {
    return { run: JSON.parse(stdout).workflow_runs[0] };
  } catch {
    return { fault: "it is no list of runs" };
  }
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
  const why = await afterDeploy(commit, branch, { gh, wait: sleep, now: Date.now, say: console.log });
  console.log(`after-deploy: the Tests start: ${why}`);
}
