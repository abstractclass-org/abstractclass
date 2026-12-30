// Runs a flips table or whole specs on GitHub's runner (.github/workflows/flips.yml), and not in this machine's queue:
// the proof that a browser case can fail (scripts/flips.mjs, whose header gives a table's keys), and the browser specs
// that a review names, before the merge run of an hour.
//   node scripts/flips-github.mjs TABLE --commit REV [--only NAME,...] [--ref BRANCH] [--variables "NAME=value ..."]
//     [--run ID]
//   node scripts/flips-github.mjs [TABLE] --specs a.spec.ts,b.spec.ts --commit REV [the same options]
// TABLE is flips.mjs's: a JSON file, or an .mjs file with a default export. It goes to GitHub as JSON, so what an .mjs
// table imports or reads is read here, from the current folder, and not at REV. Before the start it looks at the table
// as flips.mjs does (that header says what is refused), with the files at REV. Here alone it names an edit that leaves
// a syntax error, and refuses a `must` inside a statement that fails at another line: GitHub's runner has no parser
// before its npm ci. With no node_modules here, a "not checked" line says so.
// --only is flips.mjs's too. GitHub gets the chosen runs alone, and what this header says of the table is about them.
// It chooses from TABLE, never from --specs.
// --specs adds a run for each named spec: flips.mjs's run with no `case`, which has the spec's file name as its name.
// The specs share one build of each site, and one runner with the table. Its answer has the counts and the time of each
// spec, each red case with its error's first lines, and each skip. A red or a skipped case makes the call a FAIL. A
// call takes up to MOST specs, and never tests/layout.spec.ts. The table's own runs with no `case` count too. A name
// that is no spec at REV is refused, as a table's is, and so is a spec that needs the partners' test builds.
// REV is the commit under test. GitHub must have it: this script pushes nothing, and names the push that is missing.
// BRANCH (dev when left out) is a branch of origin that has flips.yml. Its flips.mjs is the one that runs.
// The variables are for the builds, beside check:all's own.
// The table, the run and its log are public. So planning's scripts/private-check reads the table's texts first.
// Its last line is flips.mjs's own result with the run's number: "flips: PASS (N of N as they must), GitHub run ID"
// (exit 0), "flips: FAIL (...), GitHub run ID" (exit 1) or "flips: refused: <why>" (exit 2). PASS also says how many
// runs --only left out, which the run's own log does not know. After the number it names
// the attempt of a run that was started again, and the branch whose flips.mjs ran when that is not dev. A run that was
// cut, that gave no result or that GitHub did not give is a FAIL, and its reason says so. A call that is stopped leaves
// its run going on GitHub: the same call with --run ID starts none, and waits for that one. A run of another table,
// commit or variables is refused, so a call with --only needs the same --only again.
// The runner is Linux. What stays in this machine's queue (node scripts/flips.mjs in scripts/machine run) is a case
// whose fault shows on Windows or in Segoe UI alone.
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { allSteps } from "./check-all.mjs";
import { chosenRuns, lookAhead, readTable, SITES, tableFault } from "./flips.mjs";

const LIMIT = 65_535; // characters of a run's inputs, by GitHub's workflow syntax
/** The most whole specs of a call. By the times of two green runs of Tests on Linux (2026-12-30), the 20 longest that a
 *  call takes need 38 and 45 minutes of tests, as long as a part of that run, and 20 of the median length need 5. For
 *  the last 20 issues on dev, specs-for.mjs named up to 20 such specs, which need up to 16 minutes. A limit of 8 would
 *  have refused six of those lists. */
export const MOST = 20;
const API = "repos/{owner}/{repo}"; // gh fills these in from the current folder's origin
const WAIT = 20_000; // ms between two looks at the run
const TRIES = 30, LATE = 4; // the looks after which the call ends: gh failed, or GitHub had no answer or a part of it

/** Why the builds cannot take these variables, or undefined. flips.mjs gives each build check:all's own environment, so
 *  another value for one of those would change nothing, and the table would pass for a build that nobody made. */
export function variablesFault(variables) {
  const builds = allSteps.filter(({ name }) => /(^|-)build$/.test(name));
  for (const variable of variables.split(" ").filter(Boolean)) {
    const [, name, value] = variable.match(/^(VITE_[A-Z0-9_]+)=([\w.:/-]*)$/) ?? [];
    if (!name) return `${JSON.stringify(variable)} is not VITE_NAME=value`;
    const set = builds.map(({ env }) => env[name]).find(own => own !== undefined && own !== value);
    if (set !== undefined) return `check:all builds with ${name}=${set}, and that value wins`;
  }
}

/** Why the whole specs among `runs` are too many for one runner, or undefined. */
function specsFault(runs) {
  const whole = runs.filter(run => run.case === undefined);
  if (whole.some(({ spec }) => spec === "layout.spec.ts")) {
    return "layout.spec.ts is a part of the Tests run by itself, and takes 42 minutes: let that run answer";
  }
  if (whole.length > MOST) {
    return `${whole.length} whole specs can take as long as a part of the Tests run: name ${MOST} at the most`;
  }
}

/** Every text in a value: its strings as they are. JSON's \n would join a letter to the word after it. */
export const textsOf = value => typeof value === "string" ? [value]
  : value && typeof value === "object" ? Object.values(value).flatMap(textsOf) : [];

/** The lines of a job's log, without GitHub's times and colours. */
const linesOf = log => stripVTControlCharacters(log).split(/\r?\n/).map(line => line.replace(/^\uFEFF?\S+Z /, ""));
const resultIn = lines => lines.findLast(line => /^flips: (PASS|FAIL|refused)\b/.test(line));
const fail = why => ({ line: `flips: FAIL (${why})`, code: 1 });

/** The result line of a run and its exit code, by the run's conclusion and its job's log. A PASS also names the runs
 *  that --only `left` out of the call, as GitHub's flips.mjs had only the others. The log shows the run's
 *  inputs in the environment of the step that runs the table (flips.yml), and they must be the call's. */
export function resultOf({ conclusion, log, count, left, commit, inputs }) {
  const lines = linesOf(log), result = resultIn(lines);
  if (!result) return fail(`no result line: the run ended as ${conclusion}`);
  const other = Object.keys(inputs).filter(name => !lines.includes(`  ${name.toUpperCase()}: ${inputs[name]}`));
  if (other.length) return { line: `flips: refused: the run does not have this call's ${other.join(" and ")}`, code: 2 };
  if (result.startsWith("flips: refused")) return { line: result, code: 2 };
  if (result.startsWith("flips: FAIL")) return { line: result, code: 1 };
  if (conclusion !== "success") return fail(`the run ended as ${conclusion} after "${result}"`);
  const fits = lines.some(line => line.startsWith(`flips: ${count} runs at ${commit.slice(0, 8)},`))
    && result.startsWith(`flips: PASS (${count} of ${count} as they must`);
  const line = left ? result.replace(/\)$/, `; ${left} left out by --only)`) : result;
  return fits ? { line, code: 0 } : fail(`the log is not of ${count} runs at ${commit.slice(0, 8)}`);
}

const words = ({ stderr, stdout }) => (stderr || stdout || "no answer").trim().split("\n").at(-1);

/** What the run needs. It throws the reason of a refusal. */
async function readCall(args, { git, gh, check }) {
  const known = ["commit", "only", "ref", "variables", "run", "specs"];
  const options = Object.fromEntries(known.map(name => [name, { type: "string" }]));
  const { values, positionals: [file, ...more] } = parseArgs({ args, allowPositionals: true, options });
  const { ref = "dev", variables = "", run, only } = values, specs = values.specs?.split(",") ?? [];
  if (!(file || specs.length) || more.length) throw new Error("give one table file, or --specs, or both");
  if (only !== undefined && !file) throw new Error("--only chooses runs of a table, and the call has none");
  const other = specs.find(spec => !/^[\w-]+\.spec\.ts$/.test(spec));
  if (other !== undefined) throw new Error(`"${other}" is no spec's file name, such as review-walk.spec.ts`);
  if (!values.commit) throw new Error("give the commit under test: --commit REV");
  if (!/^\d+$/.test(run ?? "1")) throw new Error(`${run} is no run's number`);
  const fault = variablesFault(variables);
  if (fault) throw new Error(fault);
  const root = git("rev-parse", "--show-toplevel").stdout.trim();
  const commit = git("rev-parse", "--verify", "--quiet", `${values.commit}^{commit}`).stdout.trim();
  if (!commit) throw new Error(`${values.commit} is no commit of this repository`);
  const { runs: chosen, left } = file ? chosenRuns(await readTable(file, root), only) : { runs: [], left: 0 };
  const runs = [...chosen, ...specs.map(spec => ({ name: spec, sites: SITES, spec, must: "passes" }))];
  const wrong = tableFault(runs, SITES) ?? specsFault(runs), table = JSON.stringify(runs);
  if (wrong) throw new Error(wrong);
  if (table.length + variables.length + commit.length > LIMIT) {
    throw new Error(`the table has ${table.length} characters, and GitHub takes ${LIMIT} for all inputs`);
  }
  const notes = await lookAhead(runs, commit, git);
  const found = check(textsOf(runs).join("\n"));
  if (found.status) throw new Error(`private-check does not pass the table:\n${found.stdout}${found.stderr}`.trim());
  const there = gh(["api", `${API}/commits/${commit}`, "--jq", ".sha"]);
  if (/HTTP 4(04|22)/.test(there.stderr)) {
    throw new Error(`GitHub does not have ${commit}. This push sends it: git push origin ${commit}:refs/heads/BRANCH`);
  }
  if (there.stdout.trim() !== commit) throw new Error(`GitHub did not say whether it has ${commit}: ${words(there)}`);
  const names = runs.map(({ name }) => name);
  return { ref, run, notes, names, count: runs.length, left, commit, inputs: { table, commit, variables } };
}

/** Runs the call and gives its exit code. `tools` are the programs it starts, so that a test can stand in for them. */
export async function main(args, tools) {
  const { gh, say, wait } = tools;
  let call, id, run, told;
  try {
    call = await readCall(args, tools);
    for (const note of call.notes) say(`flips-github: ${note}`);
    id = call.run;
    if (!id) {
      // With return_run_details, GitHub answers with the id of the run that this call started, so no other run can
      // stand in for it. Without, it answers with nothing
      const start = gh(["api", "-X", "POST", `${API}/actions/workflows/flips.yml/dispatches`, "--input", "-"],
        JSON.stringify({ ref: call.ref, inputs: call.inputs, return_run_details: true }));
      if (start.status) throw new Error(`GitHub did not start the run on ${call.ref}: ${words(start)}`);
      try { id = JSON.parse(start.stdout).workflow_run_id; } catch { /* no id */ }
    }
  } catch (error) {
    // On one line, as the last line is the result
    say(`flips: refused: ${error.message.replace(/\s*\n\s*/g, " ")}`);
    return 2;
  }
  const end = ({ line, code }) => {
    const again = run?.run_attempt > 1 ? `, attempt ${run.run_attempt}` : "";
    const branch = run?.head_branch ?? "dev";
    const other = branch === "dev" ? "" : `, flips.mjs of ${branch} (${run.head_sha.slice(0, 8)})`;
    say(`${line}, GitHub run ${id ?? "unknown"}${again}${other}`);
    return code;
  };
  if (!id) return end(fail("GitHub started a run and did not give its id"));
  const unread = what => end(fail(`GitHub did not give ${what}, and the same call with --run ${id} asks again`));

  /** gh's answer for a path, or undefined. It asks again while gh fails, and some times while GitHub has nothing there
   *  or not yet the whole of it. */
  async function ask(path, isWhole = Boolean) {
    for (let failed = 0, late = 0; ; await wait(WAIT)) {
      const { status, stdout, stderr } = gh(["api", "--allow-escape-sequences", path]);
      if (!status && isWhole(stdout)) return stdout;
      if (status && !/HTTP 404/.test(stderr)) {
        if (++failed === TRIES) return;
      } else if (++late === LATE) return status ? undefined : stdout;
    }
  }
  while (run?.status !== "completed") {
    if (run) await wait(WAIT);
    const answer = await ask(`${API}/actions/runs/${id}`);
    if (!answer) return unread("the run");
    run = JSON.parse(answer);
    if (run.status !== told) say(`flips-github: ${told = run.status}: ${run.html_url}`);
  }
  // The jobs of the attempt that ended: a run that is started again gets new ones
  const jobs = await ask(`${API}/actions/runs/${id}/attempts/${run.run_attempt}/jobs`);
  if (!jobs) return unread("the run's jobs");
  const job = JSON.parse(jobs).jobs.find(({ name }) => name === "flips");
  if (!job) return end(fail(`no job "flips": the run ended as ${run.conclusion}`));
  // A run that was cut before a place was free has no log
  const cut = run.conclusion === "cancelled" ? "" : undefined;
  const log = await ask(`${API}/actions/jobs/${job.id}/logs`, text => resultIn(linesOf(text))) ?? cut;
  if (log === undefined) return unread("the run's log");
  // The line of each run, and those of a whole spec's red cases and skips
  for (const line of linesOf(log)) if (call.names.some(name => line.startsWith(`flips: ${name}: `))) say(line);
  const minutes = (from, to) => ((Date.parse(to) - Date.parse(from)) / 60_000).toFixed(1);
  say(`flips-github: ${minutes(run.run_started_at, job.started_at)} min of waiting, `
    + `${minutes(job.started_at, job.completed_at)} min of work`);
  return end(resultOf({ conclusion: run.conclusion, log, ...call }));
}

if (import.meta.main) {
  const run = (command, args, input) => {
    const result = spawnSync(command, args, { encoding: "utf8", input, windowsHide: true, maxBuffer: 2 ** 28 });
    return result.error ? { status: 1, stdout: "", stderr: result.error.message } : result;
  };
  const git = (...args) => run("git", args);
  // The planning folder holds this repository's main checkout
  const planning = dirname(dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir").stdout.trim()));
  const checker = join(planning, "scripts/private-check");
  process.exitCode = await main(process.argv.slice(2), {
    git,
    gh: (args, input) => run("gh", args, input),
    check: text => existsSync(checker) ? run(process.platform === "win32" ? "python" : "python3", [checker], text)
      : { status: 1, stdout: "", stderr: `${checker} is not there` },
    wait: sleep,
    say: console.log,
  });
}
