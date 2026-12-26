// The start of a flips table on GitHub (flips-github.mjs), with stand-ins for gh, git and private-check: no run starts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, resultOf, textsOf, VARIABLES, variablesFault } from "./flips-github.mjs";

const root = join(import.meta.dirname, "..");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const TABLE = [
  { name: "red", sites: "mistak", spec: "a.spec.ts", case: "a game", must: "toBe(1)",
    edits: [{ file: "apps/mistak/a.ts", text: "x\nhome", to: "y" }] },
  { name: "control", sites: "mistak", spec: "a.spec.ts", case: "a game", must: "passes" },
];
const stamped = (...lines) => lines.map(line => `2026-12-26T05:00:00.1234567Z ${line}`).join("\n");
const START = "flips: 2 runs at 01234567, logs in /tmp/x", PASS = "flips: PASS (2 of 2 as they must)";

/** Calls main with stand-ins. `answers` replaces gh's answers, each by the end of its path. */
async function call(t, { args = [], answers = {}, table = TABLE, check = () => ({ status: 0 }), commit = COMMIT } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "flips-github-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "table.json"), said = [], asked = [];
  writeFileSync(file, JSON.stringify(table));
  const ok = value => ({ status: 0, stdout: typeof value === "string" ? value : JSON.stringify(value), stderr: "" });
  const at = time => `2026-12-26T${time}Z`;
  const times = { created_at: at("05:00:00"), started_at: at("05:01:00"), completed_at: at("05:07:30") };
  const all = {
    [`commits/${COMMIT}`]: ok(COMMIT),
    "flips.yml/dispatches": ok({ workflow_run_id: 77 }),
    "runs/77": ok({ status: "completed", conclusion: "success", html_url: "https://run/77", ...times }),
    "runs/77/jobs": ok({ jobs: [{ id: 5, name: "flips", ...times }] }),
    "jobs/5/logs": ok(stamped(START, "flips: red: as it must, 9 s: failed at a", PASS)),
    ...answers,
  };
  const code = await main([file, "--commit", "HEAD", ...args], {
    git: (...words) => ok(words.includes("--show-toplevel") ? root : commit),
    gh: (words, input) => {
      asked.push({ words, input });
      const path = words.find(word => word.startsWith("repos/"));
      const [, answer] = Object.entries(all).find(([end]) => path.endsWith(`/${end}`));
      return Array.isArray(answer) ? answer.length > 1 ? answer.shift() : answer[0] : answer;
    },
    check, wait: async () => {}, say: line => said.push(line),
  });
  return { code, said, last: said.at(-1), asked, started: asked.filter(({ words }) => words.includes("POST")) };
}
const failed = (stderr = "gh: HTTP 502") => ({ status: 1, stdout: "", stderr });

test("a green run gives flips.mjs's own PASS with the run's number", async t => {
  const { code, last, said, started } = await call(t);
  assert.equal(last, `${PASS}, GitHub run 77`);
  assert.equal(code, 0);
  assert.ok(said.includes("flips: red: as it must, 9 s: failed at a"));
  assert.ok(said.includes("flips-github: 1.0 min of waiting, 6.5 min of work"));
  assert.equal(started.length, 1);
  assert.deepEqual(JSON.parse(started[0].input), {
    ref: "dev", inputs: { table: JSON.stringify(TABLE), commit: COMMIT, variables: VARIABLES }, return_run_details: true,
  });
});

test("the branch and the variables of the call reach GitHub", async t => {
  const { started } = await call(t, { args: ["--ref", "b", "--variables", "VITE_PARTNER_TEST=1"] });
  const { ref, inputs } = JSON.parse(started[0].input);
  assert.deepEqual([ref, inputs.variables], ["b", "VITE_PARTNER_TEST=1"]);
});

test("--run starts no run, and gives the result of that one", async t => {
  const { code, last, started } = await call(t, { args: ["--run", "77"] });
  assert.deepEqual([code, last, started.length], [0, `${PASS}, GitHub run 77`, 0]);
  assert.match((await call(t, { args: ["--run", "x"] })).last, /refused: x is no run's number/);
});

test("the call waits for the run's end, over gh calls that fail", async t => {
  const { code, said } = await call(t, { answers: { "runs/77": [
    { status: 0, stdout: '{"status":"queued"}' }, failed(), { status: 0, stdout: '{"status":"in_progress"}' },
    { status: 0, stdout: '{"status":"completed","conclusion":"success"}' },
  ] } });
  assert.equal(code, 0);
  assert.deepEqual(said.slice(0, 3).map(line => line.split(": ")[1]), ["queued", "in_progress", "completed"]);
});

test("a run that was not read to its end is a FAIL", async t => {
  const completed = conclusion => ({ status: 0, stdout: JSON.stringify({ status: "completed", conclusion }) });
  for (const [answers, why] of [
    [{ "runs/77": failed() }, "gh could not read the run"],
    [{ "runs/77/jobs": failed() }, 'no job "flips": the run ended as success'],
    [{ "jobs/5/logs": failed() }, "no result line: the run ended as success"],
    [{ "runs/77": completed("cancelled"), "jobs/5/logs": failed() }, "no result line: the run ended as cancelled"],
  ]) {
    const { code, last } = await call(t, { answers });
    assert.deepEqual([code, last], [1, `flips: FAIL (${why}), GitHub run 77`]);
  }
  const { code, last } = await call(t, { answers: { "flips.yml/dispatches": { status: 0, stdout: "" } } });
  assert.deepEqual([code, last], [1, "flips: FAIL (GitHub started a run and did not give its id), GitHub run unknown"]);
});

test("what cannot start is refused with its reason, and starts no run", async t => {
  const refused = async (options, why) => {
    const { code, last, started } = await call(t, options);
    assert.equal(code, 2);
    assert.match(last, why);
    assert.equal(started.length, 0);
  };
  const missing = failed("gh: No commit found for SHA: 0 (HTTP 422)");
  await refused({ answers: { [`commits/${COMMIT}`]: missing } }, new RegExp(`git push origin ${COMMIT}:refs/heads/`));
  await refused({ answers: { [`commits/${COMMIT}`]: failed() } }, /did not say whether it has .*HTTP 502/);
  await refused({ commit: "" }, /HEAD is no commit/);
  await refused({ table: [] }, /not an array of runs/);
  await refused({ table: [{ ...TABLE[0], case: "x".repeat(65_535) }] }, /GitHub takes 65535/);
  await refused({ args: ["--variables", "VITE_EDITION=late"] }, /VITE_EDITION=early/);
  await refused({ check: () => ({ status: 1, stdout: "1: <private>", stderr: "" }) }, /private-check .*\n1: <private>/);
  const { code, last } = await call(t, { answers: { "flips.yml/dispatches": failed("gh: Not Found (HTTP 404)") } });
  assert.deepEqual([code, last], [2, "flips: refused: GitHub did not start the run on dev: gh: Not Found (HTTP 404)"]);
});

test("private-check reads each text as it is, so a word after a line's end stands alone", async t => {
  let read;
  await call(t, { check: text => { read = text; return { status: 0 }; } });
  assert.ok(read.split("\n").includes("home"));
  assert.deepEqual(textsOf([{ a: "x", b: ["y", 1, null, { c: "z" }] }]), ["x", "y", "z"]);
});

test("a result counts only from a run that ended with it, for this table and commit", () => {
  const of = (conclusion, ...lines) => resultOf({ conclusion, log: stamped(...lines), count: 2, commit: COMMIT });
  assert.deepEqual(of("success", START, PASS), { line: PASS, code: 0 });
  const note = "flips: PASS (2 of 2 as they must; no control: red)";
  assert.deepEqual(of("success", START, note), { line: note, code: 0 });
  assert.deepEqual(of("failure", START, "flips: FAIL (red)"), { line: "flips: FAIL (red)", code: 1 });
  assert.deepEqual(of("failure", "flips: refused: why"), { line: "flips: refused: why", code: 2 });
  for (const [conclusion, ...lines] of [
    ["cancelled", START], ["cancelled", START, PASS], ["failure", START, PASS], ["success"],
    ["success", START, "flips: PASS (1 of 1 as they must)"], ["success", "flips: 2 runs at 89abcdef, logs in x", PASS],
    ["success", START, `echo "${PASS}"`],
  ]) assert.equal(of(conclusion, ...lines).code, 1, lines.join());
});

test("a variable is VITE_NAME=value, and does not differ from check:all's own", () => {
  assert.equal(variablesFault(VARIABLES), undefined);
  assert.equal(variablesFault(""), undefined);
  for (const bad of ["NODE_OPTIONS=x", "VITE_A", "VITE_A=$(id)", "VITE_A=1;id"]) assert.match(variablesFault(bad), /is not/);
  assert.match(variablesFault("VITE_STORE_PRACTICE_GAMES=off"), /=on, and that value wins/);
});

test("flips.yml has the same variables, and no expression inside a shell step", () => {
  const workflow = readFileSync(join(root, ".github/workflows/flips.yml"), "utf8").replaceAll("\r\n", "\n");
  assert.ok(workflow.includes(`default: ${VARIABLES}\n`));
  const steps = workflow.split(/^ {6}(?=- )/m).slice(1).filter(step => step.includes("run: |"));
  assert.ok(steps.length > 2);
  for (const step of steps) assert.doesNotMatch(step.slice(step.indexOf("run: |")).replace(/^ *#.*$/gm, ""), /\$\{\{/);
});
