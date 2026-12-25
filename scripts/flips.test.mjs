// The runner of the proofs that a browser case can fail (flips.mjs). It runs whole on a made-up repository, whose
// packages stand in for vite and Playwright: no browser and no build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { edited, removeTree, tableFault, verdict } from "./flips.mjs";

const RUNNER = join(import.meta.dirname, "flips.mjs");
const RUN = {
  name: "one", sites: "mistak", edits: [{ file: "apps/mistak/a.ts", text: "x", to: "y" }], spec: "a.spec.ts",
  case: "a game", must: "toBe(1)",
};

function folder(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "flips-test-")));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  return dir;
}

function write(root, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), typeof text === "string" ? text : JSON.stringify(text));
  }
}

test("a table's faults are each refused with their reason", () => {
  const fault = change => tableFault([{ ...RUN, ...change }], ["mistak", "hub2"]);
  assert.equal(fault({}), undefined);
  assert.equal(fault({ edits: undefined, must: "passes", minutes: 1 }), undefined);
  assert.match(tableFault({}, []), /not an array/);
  assert.match(tableFault([RUN, { ...RUN, name: "ONE" }], ["mistak"]), /run 2 \(ONE\): another run has its name/);
  assert.match(fault({ name: "a b" }), /its name/);
  assert.match(fault({ name: undefined }), /its name/);
  assert.match(fault({ must: "" }), /no text in "must"/);
  assert.match(fault({ sites: undefined }), /"sites" names undefined/);
  assert.match(fault({ sites: ["mistak", "hub2"] }), /"sites" names \["mistak","hub2"\]/);
  assert.match(fault({ edit: [] }), /"edit" is not a key/);
  assert.match(fault({ minutes: -1 }), /"minutes"/);
  assert.match(fault({ edits: [{ file: "a.ts", text: "", to: "" }] }), /an edit is not/);
  assert.match(fault({ edits: [{ file: "a.ts", text: "x", to: "", afer: "z" }] }), /an edit is not/);
  for (const file of ["../a.ts", "apps/../../a.ts", "/a.ts", "C:/a.ts", "apps\\a.ts"]) {
    assert.match(fault({ edits: [{ file, text: "x", to: "" }] }), /not a path from the root/, file);
  }
});

test("a text is replaced when it stands there once, and the replacement is taken as it is", () => {
  const read = () => "one two\nfunction f() {\n  two\n}\n";
  const texts = (...edits) => edited(edits.map(edit => ({ file: "a", ...edit })), read).get("a");
  assert.equal(texts({ text: "one", to: "$& $1" }), "$& $1 two\nfunction f() {\n  two\n}\n");
  assert.equal(texts({ text: "two", to: "2", after: "function f" }), "one two\nfunction f() {\n  2\n}\n");
  assert.equal(texts({ text: "one", to: "1" }, { text: "1 two", to: "" }), "\nfunction f() {\n  two\n}\n");
  assert.throws(() => texts({ text: "two", to: "" }), /a holds the text 2 times, not once: "two"/);
  assert.throws(() => texts({ text: "three", to: "" }), /holds the text 0 times/);
  assert.throws(() => texts({ text: "two", to: "", after: "function g" }), /does not hold "function g"/);
});

const reportOf = (...results) => ({
  suites: [{ specs: [], suites: [{ specs: results.map(r => ({ tests: [{ results: [r] }] })) }] }], errors: [],
});
const FAILED = { status: "failed", errors: [{ message: "\u001b[31mError: no", location: { file: "/t/a.spec.ts", line: 7 } }] };

test("the verdict comes from the report's case, its status and the source of its failing line", () => {
  const of = (report, must) => verdict(report, must, at => (at.line === 7 ? "  expect(sent).toBe(1);" : ""));
  assert.deepEqual(of(reportOf(FAILED), "toBe(1)"), [true, "failed at a.spec.ts:7: expect(sent).toBe(1);"]);
  assert.deepEqual(of(reportOf(FAILED), "toBe(2)"), [false, "failed at a.spec.ts:7: expect(sent).toBe(1);"]);
  assert.equal(of(reportOf(FAILED), "passes")[0], false);
  assert.deepEqual(of(reportOf({ status: "passed", errors: [] }), "passes"), [true, "passed"]);
  assert.deepEqual(of(reportOf({ status: "passed", errors: [] }), "toBe(1)"), [false, "passed"]);
  for (const must of ["passes", "toBe(1)"]) {
    assert.deepEqual(of(reportOf({ ...FAILED, status: "timedOut" }), must), [false, "timeout of the case"]);
    assert.deepEqual(of(reportOf({ status: "skipped", errors: [] }), must), [false, "skipped"]);
    assert.deepEqual(of(reportOf(), must), [false, "case not found"]);
    const empty = message => of({ suites: [], errors: [{ message }] }, must);
    assert.deepEqual(empty("Error: No tests found"), [false, "case not found"]);
    assert.deepEqual(empty("SyntaxError: x\n at y"), [false, "the spec did not load: SyntaxError: x"]);
    assert.deepEqual(of(reportOf(FAILED, FAILED), must), [false, "2 cases have this title"]);
    const lineless = reportOf({ status: "failed", errors: [{ message: "Error: no" }] });
    assert.deepEqual(of(lineless, must), [false, "failed with no line: Error: no"]);
  }
});

const git = (cwd, ...args) => {
  const own = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=none"];
  const { status, stdout, stderr } = spawnSync("git", [...own, ...args], { cwd, encoding: "utf8" });
  assert.equal(status, 0, stderr);
  return stdout;
};

test("a worktree goes with its links, and what they point to stays", async t => {
  const dir = folder(t), root = join(dir, "repo"), tree = join(dir, "tree");
  write(dir, { "repo/a.txt": "a", "kept/b.txt": "b" });
  git(root, "init", "-q");
  git(root, "add", "a.txt");
  git(root, "commit", "-qm", "a");
  git(root, "worktree", "add", "-q", "--detach", tree);
  mkdirSync(join(tree, "node_modules"));
  symlinkSync(join(dir, "kept"), join(tree, "node_modules/kept"), "junction");
  await removeTree(root, tree);
  assert.ok(!existsSync(tree));
  assert.deepEqual(readdirSync(join(dir, "kept")), ["b.txt"]);
  assert.equal(git(root, "worktree", "list").trim().split("\n").length, 1);
});

// The stand-ins. The build copies a.txt, fails at "bad" and hangs at "stuck". The preview serves nothing but its port.
// The case hangs when "hang" was built, passes when "good" was, and fails at line 2 of the spec for any other text.
const VITE = `import { createServer } from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
createServer((_, answer) => answer.end()).listen(port, "127.0.0.1", () => console.log("Local: http://127.0.0.1:" + port + "/"));`;
const PLAYWRIGHT = `import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const built = readFileSync("../mistak/built.txt", "utf8");
if (!process.env.MISTAK_BASE_URL) throw new Error("no address");
if (built === "hang") setInterval(() => {}, 1000);
else {
  const errors = built === "good" ? [] : [{ message: "no", location: { file: resolve("tests/a.spec.ts"), line: 2 } }];
  const result = { status: errors.length ? "failed" : "passed", errors };
  writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({ suites: [{ specs: [{ tests: [{ results: [result] }] }] }] }));
}`;

function madeUpRepository(t) {
  const dir = folder(t), root = join(dir, "repo");
  const linked = {
    "packages/vite": { name: "vite", version: "1.0.0" },
    "packages/playwright": { name: "@playwright/test", version: "1.0.0" },
  };
  const locked = { "": { name: "made-up", workspaces: ["packages/*"] }, ...linked };
  for (const [at, { name }] of Object.entries(linked)) locked[`node_modules/${name}`] = { resolved: at, link: true };
  write(root, {
    "package.json": { name: "made-up", private: true, type: "module", workspaces: ["packages/*"] },
    "package-lock.json": { name: "made-up", lockfileVersion: 3, requires: true, packages: locked },
    ".gitignore": "node_modules\nbuilt.txt\n",
    "packages/vite/package.json": { ...linked["packages/vite"], type: "module" },
    "packages/vite/bin/vite.js": VITE,
    "packages/playwright/package.json": { ...linked["packages/playwright"], type: "module" },
    "packages/playwright/cli.js": PLAYWRIGHT,
    "scripts/check-all.mjs": `import { join } from "node:path";
const cwd = join(import.meta.dirname, "../apps/mistak");
export const allSteps = [
  { name: "mistak-engine", cwd, command: "node -v" }, { name: "mistak-build", cwd, command: "node build.mjs" },
];`,
    "apps/mistak/package.json": { name: "mistak" }, "apps/mistak/a.txt": "good",
    "apps/mistak/build.mjs": `import { readFileSync, writeFileSync } from "node:fs";
const text = readFileSync("a.txt", "utf8");
if (text === "bad") process.exit(1);
if (text === "stuck") { writeFileSync(process.env.STUCK_PID, String(process.pid)); setInterval(() => {}, 1000); }
else writeFileSync("built.txt", text);`,
    "apps/hedgeschool/tests/a.spec.ts": "test('a game', () => {\n  expect(sent).toBe(1);\n});\n",
  });
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "a");
  return { dir, root };
}

const edit = { file: "apps/mistak/a.txt", text: "good" };
const run = (name, to, must, more) => ({ ...RUN, name, edits: to ? [{ ...edit, to }] : [], must, ...more });

test("the runner builds, serves and judges each run, and removes its worktree and an earlier call's", async t => {
  const { dir, root } = madeUpRepository(t), old = join(dir, "flips-tree-999999999"), out = join(dir, "out");
  git(root, "worktree", "add", "-q", "--detach", old);
  const flips = (table, ...more) => {
    write(dir, { "table.json": table });
    const { status, stdout } = spawnSync(process.execPath, [RUNNER, join(dir, "table.json"), "--out", out, ...more],
      { cwd: root, encoding: "utf8" });
    return { status, stdout, last: stdout.trim().split("\n").at(-1) };
  };
  const good = [run("fault", "broken", "toBe(1)"), run("control", "", "passes")];
  const pass = flips(good);
  assert.equal(pass.last, "flips: PASS (2 of 2 as they must)", pass.stdout);
  assert.equal(pass.status, 0);
  assert.match(pass.stdout, /^flips: fault: as it must, \d+ s: failed at a\.spec\.ts:2: expect\(sent\)\.toBe\(1\);$/m);
  assert.ok(!existsSync(old));

  const fail = flips([run("twice", "", "passes", { edits: [{ ...edit, text: "o", to: "" }] }),
    run("no-build", "bad", "toBe(1)"), run("late", "hang", "toBe(1)", { minutes: 0.01 }), ...good], "--only", "twice,no-build,late,control");
  assert.equal(fail.last, "flips: FAIL (twice, no-build, late)", fail.stdout);
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /twice: NOT as it must, \d+ s: .*holds the text 2 times/);
  assert.match(fail.stdout, /no-build: NOT as it must, \d+ s: mistak's build failed/);
  assert.match(fail.stdout, /late: NOT as it must, \d+ s: timeout: the case passed 0\.01 minutes/);
  assert.equal(git(root, "worktree", "list").trim().split("\n").length, 1);

  for (const [args, why] of [[["--only", "other"], /no run has the name "other"/],
    [["--commit", "nothing"], /nothing is no commit/], [["--ports", "1"], /ports/]]) {
    const refused = flips(good, ...args);
    assert.match(refused.last, /^flips: refused: /);
    assert.match(refused.last, why);
    assert.equal(refused.status, 2);
  }
});

test("a killed runner leaves no build, which its shell started, and no worktree", async t => {
  const { dir, root } = madeUpRepository(t), pid = join(dir, "pid");
  write(dir, { "table.json": [run("stuck", "stuck", "toBe(1)")] });
  const child = spawn(process.execPath, [RUNNER, join(dir, "table.json"), "--out", join(dir, "out")],
    { cwd: root, env: { ...process.env, STUCK_PID: pid }, stdio: "ignore" });
  const until = async (what, check) => {
    for (const end = Date.now() + 30_000; !check(); await sleep(50)) assert.ok(Date.now() < end, what);
  };
  await until("the build never ran", () => existsSync(pid) && readFileSync(pid, "utf8") !== "");
  child.kill("SIGKILL");
  const build = Number(readFileSync(pid, "utf8"));
  const alive = () => { try { return process.kill(build, 0); } catch { return false; } };
  await until("the build still runs", () => !alive());
  await until("the worktree stays", () => git(root, "worktree", "list").trim().split("\n").length === 1);
});
