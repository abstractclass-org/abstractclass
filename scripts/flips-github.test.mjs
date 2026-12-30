// The start of a flips table on GitHub (flips-github.mjs), with stand-ins for gh, git and private-check: no run starts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, MOST, resultOf, textsOf, variablesFault } from "./flips-github.mjs";

const root = join(import.meta.dirname, "..");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
// The edited file is of a kind that no parser reads, as the packages can be missing here
const TABLE = [
  { name: "red", sites: "mistak", spec: "a.spec.ts", case: "a game", must: "toBe(1)",
    edits: [{ file: "apps/mistak/a.css", text: "x\nhome", to: "y" }] },
  { name: "control", sites: "mistak", spec: "a.spec.ts", case: "a game", must: "passes" },
];
const stamped = (...lines) => lines.map(line => `2026-12-26T05:00:00.1234567Z ${line}`).join("\n");
const START = "flips: 2 runs at 01234567, logs in /tmp/x", PASS = "flips: PASS (2 of 2 as they must)";
/** The environment of the step that runs the table, as the log shows it. */
const given = ({ table = TABLE, commit = COMMIT, variables = "" } = {}) =>
  [`  COMMIT: ${commit}`, "  CI: ", `  TABLE: ${JSON.stringify(table)}`, `  VARIABLES: ${variables}`];
const ok = value => ({ status: 0, stdout: typeof value === "string" ? value : JSON.stringify(value), stderr: "" });
const failed = (stderr = "gh: HTTP 502") => ({ status: 1, stdout: "", stderr });
const none = failed("gh: Not Found (HTTP 404)");
const SPEC = `test("a game", () => {
  expect(sent).toBe(1);
  helper();
});
const helper = () => expect(kept).toBe(2);
test(NAME, () => {
  expect(named).toBe(3);
});
`;
const FILES = { "apps/hedgeschool/tests/a.spec.ts": SPEC, "apps/mistak/a.css": "x\nhome",
  "apps/hedgeschool/tests/d.spec.ts": SPEC, "apps/hedgeschool/tests/layout.spec.ts": SPEC,
  "apps/hedgeschool/tests/partner.spec.ts": 'import { partnerBuild } from "./partner-build.ts";\n' };
/** The run that --specs makes of a spec's name. */
const whole = spec => ({ name: spec, sites: ["hedgeschool", "cyanotype", "mistak"], spec, must: "passes" });

const at = time => `2026-12-26T${time}Z`;
const times = { run_started_at: at("05:00:00"), started_at: at("05:01:00"), completed_at: at("05:07:30") };
const ended = (conclusion, more) => ok({
  status: "completed", conclusion, run_attempt: 1, head_branch: "dev", head_sha: COMMIT, html_url: "https://run/77",
  ...times, ...more,
});

/** Calls main with stand-ins. `answers` replaces gh's answers, each by the end of its path. A `table` of null is a
 *  call with no table file. */
async function call(t, { args = [], answers = {}, table = TABLE, check = () => ({ status: 0 }), commit = COMMIT } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "flips-github-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "table.json"), said = [], asked = [];
  writeFileSync(file, typeof table === "string" ? table : JSON.stringify(table));
  const all = {
    [`commits/${COMMIT}`]: ok(COMMIT),
    "flips.yml/dispatches": ok({ workflow_run_id: 77 }),
    "runs/77": ended("success"),
    "attempts/1/jobs": ok({ jobs: [{ id: 5, name: "flips", ...times }] }),
    "jobs/5/logs": ok(stamped(...given(), START, "flips: red: as it must, 9 s: failed at a", PASS)),
    ...answers,
  };
  const code = await main([...table ? [file] : [], "--commit", "HEAD", ...args], {
    git: (command, ...words) => {
      if (command === "ls-tree") return ok(Object.keys(FILES).join("\n"));
      if (command !== "show") return ok(words.includes("--show-toplevel") ? root : commit);
      const text = FILES[words[0].slice(COMMIT.length + 1)];
      return text === undefined ? failed("fatal: path does not exist") : ok(text);
    },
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

test("a green run gives flips.mjs's own PASS with the run's number", async t => {
  const { code, last, said, started } = await call(t);
  assert.equal(last, `${PASS}, GitHub run 77`);
  assert.equal(code, 0);
  assert.ok(said.includes("flips: red: as it must, 9 s: failed at a"));
  assert.ok(said.includes("flips-github: 1.0 min of waiting, 6.5 min of work"));
  assert.equal(started.length, 1);
  assert.deepEqual(JSON.parse(started[0].input), {
    ref: "dev", inputs: { table: JSON.stringify(TABLE), commit: COMMIT, variables: "" }, return_run_details: true,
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
    none, ok({ status: "queued" }), failed(), ok({ status: "in_progress" }), ended("success"),
  ] } });
  assert.equal(code, 0);
  assert.deepEqual(said.slice(0, 3).map(line => line.split(": ")[1]), ["queued", "in_progress", "completed"]);
});

test("a run that was not read to its end is a FAIL", async t => {
  const again = "and the same call with --run 77 asks again", noJob = ok({ jobs: [] }), cut = ended("cancelled");
  const part = ok(stamped(...given(), START));
  for (const [answers, why, looks] of [
    [{ "runs/77": failed() }, `GitHub did not give the run, ${again}`, 30],
    [{ "runs/77": none }, `GitHub did not give the run, ${again}`, 4],
    [{ "attempts/1/jobs": failed() }, `GitHub did not give the run's jobs, ${again}`, 30],
    [{ "attempts/1/jobs": noJob }, 'no job "flips": the run ended as success', 1],
    [{ "jobs/5/logs": failed() }, `GitHub did not give the run's log, ${again}`, 30],
    [{ "runs/77": cut, "jobs/5/logs": none }, "no result line: the run ended as cancelled", 4],
    [{ "runs/77": cut, "jobs/5/logs": part }, "no result line: the run ended as cancelled", 4],
  ]) {
    const { code, last, asked } = await call(t, { answers });
    assert.deepEqual([code, last], [1, `flips: FAIL (${why}), GitHub run 77`]);
    const path = asked.at(-1).words.at(-1);
    assert.equal(asked.filter(({ words }) => words.at(-1) === path).length, looks, why);
  }
  const { code, last } = await call(t, { answers: { "flips.yml/dispatches": ok("") } });
  assert.deepEqual([code, last], [1, "flips: FAIL (GitHub started a run and did not give its id), GitHub run unknown"]);
});

test("a log that GitHub gives late or in part is read again", async t => {
  const whole = stamped(...given(), START, PASS);
  const part = stamped(...given(), START);
  const { code, last } = await call(t, { answers: { "jobs/5/logs": [none, ok(part), ok(whole)] } });
  assert.deepEqual([code, last], [0, `${PASS}, GitHub run 77`]);
});

test("the last line names a later attempt, and a branch whose flips.mjs is not dev's", async t => {
  const run = ended("success", { run_attempt: 2, head_branch: "b" });
  const { asked, last } = await call(t, { answers: {
    "runs/77": run, "attempts/2/jobs": ok({ jobs: [{ id: 6, name: "flips", ...times }] }),
    "jobs/6/logs": ok(stamped(...given(), START, "flips: FAIL (red)")),
  } });
  assert.equal(last, "flips: FAIL (red), GitHub run 77, attempt 2, flips.mjs of b (01234567)");
  assert.ok(!asked.some(({ words }) => words.at(-1).endsWith("jobs/5/logs")));
});

test("--run with a run of another table, commit or variables is refused", async t => {
  const of = async inputs => {
    const answers = { "jobs/5/logs": ok(stamped(...given(inputs), START, PASS)) };
    const { code, last } = await call(t, { args: ["--run", "77"], answers });
    return [code, last];
  };
  const refused = what => [2, `flips: refused: the run does not have this call's ${what}, GitHub run 77`];
  assert.deepEqual(await of({}), [0, `${PASS}, GitHub run 77`]);
  assert.deepEqual(await of({ table: [{ ...TABLE[0], must: "toBe(2)" }, TABLE[1]] }), refused("table"));
  assert.deepEqual(await of({ variables: "VITE_PARTNER_TEST=1" }), refused("variables"));
  assert.deepEqual(await of({ commit: COMMIT.replace(/.$/, "8"), table: [] }), refused("table and commit"));
});

test("--only sends the chosen runs alone, and the last line counts the others", async t => {
  // GitHub, the look ahead and private-check would each refuse the third run
  const three = [...TABLE, { ...TABLE[0], name: "bad", case: "x".repeat(65_535), must: "nowhere" }], [red] = TABLE;
  const start = "flips: 1 runs at 01234567, logs in /tmp/x";
  const pass = "flips: PASS (1 of 1 as they must; no control: red)";
  const answers = { "jobs/5/logs": ok(stamped(...given({ table: [red] }), start, pass)) };
  const check = text => ({ status: Number(text.includes("nowhere")), stdout: "", stderr: "" });
  const { code, last, started } = await call(t, { table: three, args: ["--only", "red"], answers, check });
  assert.equal(last, "flips: PASS (1 of 1 as they must; no control: red; 2 left out by --only), GitHub run 77");
  assert.equal(code, 0);
  assert.equal(JSON.parse(started[0].input).inputs.table, JSON.stringify([red]));

  const both = await call(t, { table: three, args: ["--only", "control,red"], check });
  assert.equal(both.last, "flips: PASS (2 of 2 as they must; 1 left out by --only), GitHub run 77");
});

test("--only with a name that no run has, or with none, is refused before GitHub is asked", async t => {
  for (const [only, name] of [["red,other", "other"], ["", ""]]) {
    const { code, last, asked } = await call(t, { args: ["--only", only] });
    assert.deepEqual([code, last, asked.length], [2, `flips: refused: no run has the name "${name}"`, 0]);
  }
});

test("--run with another --only than the run had is refused", async t => {
  const start = "flips: 1 runs at 01234567, logs in /tmp/x", pass = "flips: PASS (1 of 1 as they must)";
  const answers = { "jobs/5/logs": ok(stamped(...given({ table: [TABLE[1]] }), start, pass)) };
  const of = async (...only) => {
    const { code, last, started } = await call(t, { args: ["--run", "77", ...only], answers });
    assert.equal(started.length, 0);
    return [code, last];
  };
  const refused = [2, "flips: refused: the run does not have this call's table, GitHub run 77"];
  assert.deepEqual(await of("--only", "control"),
    [0, "flips: PASS (1 of 1 as they must; 1 left out by --only), GitHub run 77"]);
  assert.deepEqual(await of("--only", "red"), refused);
  assert.deepEqual(await of(), refused);
});

test("--specs sends a run for each whole spec, and shows each line on it", async t => {
  const table = [whole("a.spec.ts"), whole("d.spec.ts")], args = ["--specs", "a.spec.ts,d.spec.ts"];
  const told = ["flips: a.spec.ts: as it must, 9 s: 4 passed, 0 failed, 0 skipped, in 8 s",
    "flips: d.spec.ts: NOT as it must, 9 s: 1 passed, 1 failed, 1 skipped, in 8 s",
    'flips: d.spec.ts: red: webkit d.spec.ts:4 "a game"', "flips: d.spec.ts:   Error: no",
    "flips: d.spec.ts: skipped, so not tested: 1: no preview"];
  const log = stamped(...given({ table }), START, "npm notice", ...told, "flips: FAIL (d.spec.ts)");
  const red = await call(t, { table: null, args, answers: { "jobs/5/logs": ok(log), "runs/77": ended("failure") } });
  assert.deepEqual([red.code, red.last], [1, "flips: FAIL (d.spec.ts), GitHub run 77"]);
  assert.deepEqual(red.said.filter(line => /^flips: |^npm/.test(line)), [...told, red.last]);
  assert.equal(JSON.parse(red.started[0].input).inputs.table, JSON.stringify(table));
});

test("--specs goes beside a table, and --only chooses from the table alone", async t => {
  const table = [TABLE[1], whole("d.spec.ts")], args = ["--specs", "d.spec.ts", "--only", "control"];
  const answers = { "jobs/5/logs": ok(stamped(...given({ table }), START, PASS)) };
  const { code, last, started } = await call(t, { args, answers });
  assert.deepEqual([code, last], [0, "flips: PASS (2 of 2 as they must; 1 left out by --only), GitHub run 77"]);
  assert.equal(JSON.parse(started[0].input).inputs.table, JSON.stringify(table));
});

test("--specs refuses a name that is no spec, a spec that cannot run whole there, and too long a list", async t => {
  const many = count => Array.from({ length: count }, (_, i) => `s${i}.spec.ts`).join();
  for (const [specs, why, more] of [
    ["", /"" is no spec's file name/], ["a.spec.ts,", /"" is no spec's file name/],
    ["touch.ts", /"touch\.ts" is no spec's file name/], ["tests/a.spec.ts", /"tests\/a\.spec\.ts" is no spec's/],
    ["a", /"a" is no spec's file name/], ["a.spec.ts,c.spec.ts", /: c\.spec\.ts cannot start .*no file .*c\.spec\.ts$/],
    ["a.spec.ts,a.spec.ts", /run 2 \(a\.spec\.ts\): another run has its name/],
    ["partner.spec.ts", /has cases for the partners' test builds/],
    ["layout.spec.ts", /layout\.spec\.ts is a part of the Tests/],
    [many(MOST + 1), /21 whole specs can take as long as a part of the Tests run: name 20 at the most$/],
    [many(MOST), /no file .*s19\.spec\.ts$/], // the list is not too long, and its files are not there
    ["d.spec.ts", /--only chooses runs of a table, and the call has none/, ["--only", "red"]],
  ]) {
    const { code, last, asked } = await call(t, { table: null, args: ["--specs", specs, ...more ?? []] });
    assert.deepEqual([code, asked.length], [2, 0], specs);
    assert.match(last, why);
  }
  assert.match((await call(t, { table: null })).last, /give one table file, or --specs, or both$/);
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
  await refused({ table: '[\n  {"name"\n x' }, /^flips: refused: .*JSON/);
  const change = more => ({ table: [{ ...TABLE[0], ...more }] }), [edit] = TABLE[0].edits;
  await refused(change({ spec: "tests/a.spec.ts" }), /red cannot start at 01234567: no file .*\/tests\/tests\/a\.spec\.ts$/);
  await refused(change({ edits: [{ ...edit, file: "apps/mistak/b.ts" }] }), /: no file apps\/mistak\/b\.ts$/);
  await refused(change({ edits: [{ ...edit, text: "z" }] }), /a\.css holds the text 0 times, not once: "z"$/);
  await refused(change({ must: "toBe(2)" }), /red cannot start at 01234567: .* in 0 lines of the case .*"a\.spec\.ts:5:"/);
  await refused(change({ must: "a.spec.ts:99:" }), /a\.spec\.ts has 8 lines, and "must" names line 99$/);
  const two = [{ ...TABLE[0], must: "toBe(2)" }, { ...TABLE[1], spec: "b.spec.ts" }];
  await refused({ table: two }, /red cannot start .*; control cannot start .*no file .*b\.spec\.ts$/);
  await refused({ table: [{ ...TABLE[0], case: "x".repeat(65_535) }] }, /GitHub takes 65535/);
  await refused({ args: ["--variables", "VITE_EDITION=late"] }, /VITE_EDITION=early/);
  await refused({ check: () => ({ status: 1, stdout: "1: <private>\n", stderr: "" }) }, /private-check .*: 1: <private>$/);
  const { code, last } = await call(t, { answers: { "flips.yml/dispatches": none } });
  assert.deepEqual([code, last], [2, "flips: refused: GitHub did not start the run on dev: gh: Not Found (HTTP 404)"]);
});

test("a run whose title is built when the spec runs starts, and a line says that it was not checked", async t => {
  const { code, said, started } = await call(t, { table: [{ ...TABLE[0], case: "other", must: "toBe(3)" }, TABLE[1]] });
  assert.match(said[0], /^flips-github: not checked before the start: red: /);
  assert.equal(started.length, 1);
  assert.equal(code, 2); // the stand-in's log is of another table
  assert.ok(!(await call(t)).said.some(line => line.includes("not checked")));
});

test("private-check reads each text as it is, so a word after a line's end stands alone", async t => {
  let read;
  await call(t, { check: text => { read = text; return { status: 0 }; } });
  assert.ok(read.split("\n").includes("home"));
  assert.deepEqual(textsOf([{ a: "x", b: ["y", 1, null, { c: "z" }] }]), ["x", "y", "z"]);
});

test("a result counts only from a run that ended with it, for this table and commit", () => {
  const inputs = { table: JSON.stringify(TABLE), commit: COMMIT, variables: "" };
  const of = (conclusion, ...lines) =>
    resultOf({ conclusion, log: stamped(...given(), ...lines), count: 2, commit: COMMIT, inputs });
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
  assert.equal(variablesFault("VITE_EDITION=early  VITE_PARTNER_TEST=1"), undefined);
  assert.equal(variablesFault(""), undefined);
  for (const bad of ["NODE_OPTIONS=x", "VITE_A", "VITE_A=$(id)", "VITE_A=1;id"]) assert.match(variablesFault(bad), /is not/);
  assert.match(variablesFault("VITE_STORE_PRACTICE_GAMES=off"), /=on, and that value wins/);
});

test("flips.yml gives each input to a step's environment by its name, and no expression to a shell", () => {
  const workflow = readFileSync(join(root, ".github/workflows/flips.yml"), "utf8").replaceAll("\r\n", "\n");
  for (const name of ["table", "commit", "variables"]) {
    assert.ok(workflow.includes(` ${name.toUpperCase()}: \${{ inputs.${name} }}\n`), name);
  }
  const steps = workflow.split(/^ {6}(?=- )/m).slice(1).filter(step => step.includes("run: |"));
  assert.ok(steps.length > 2);
  for (const step of steps) assert.doesNotMatch(step.slice(step.indexOf("run: |")).replace(/^ *#.*$/gm, ""), /\$\{\{/);
});

test("flips.yml finds the specs that playwright.config.ts gives the project webkit", () => {
  const read = file => readFileSync(join(root, file), "utf8").replaceAll("\r\n", "\n");
  const [, start, end] = read(".github/workflows/flips.yml").match(/sed -n 's\|\.\*(.*)\\\((?:\.\*)\\\)(.*?)\.\*\|/);
  const lines = read("apps/hedgeschool/playwright.config.ts").split("\n").filter(line => line.includes(start));
  assert.equal(lines.length, 1);
  const pattern = lines[0].slice(lines[0].indexOf(start) + start.length, lines[0].lastIndexOf(end));
  assert.match("load-notice.spec.ts", new RegExp(pattern));
  assert.doesNotMatch("learn.spec.ts", new RegExp(pattern));
});
