// Shows that a browser case of a site can fail. For each run of a table it changes the code as the run says, builds the
// sites that the run names, and checks that the case fails at the line that the run names, or passes (a control).
//   node scripts/flips.mjs TABLE [--commit REV] [--only NAME,...] [--out FOLDER] [--port N]
// TABLE is a JSON file, or an .mjs file with a default export: an array of runs, each with these keys.
//   name     a word for the output and the logs
//   sites    the folders in apps/ of the sites that the case opens ("mistak", or an array)
//   edits    an array of { file, text, to, after }: `text` stands in `file` once, and `to` replaces it. With `after`,
//            the search starts at the first `after`. A control can leave `edits` out
//   spec     the spec file in apps/hedgeschool/tests
//   case     a text of one case's title there
//   must     a text of the source line where the case must fail, or "passes"
//   minutes  the case's time limit (5 when left out)
// It works in a worktree of its own at REV (HEAD of the current folder when left out), so a change that is not
// committed is not in it. Runs with the same edits outside the specs share one build, whose time counts in the first of
// them. The sites' previews take the ports N, N+1 and so on, or free ones. FOLDER holds the logs.
// Its last line is the result: "flips: PASS (N of N as they must)" (exit 0), "flips: FAIL (<the runs>)" (exit 1) or
// "flips: refused: <why>" (exit 2, before any run).
// The clean-up: a second process, the guard, waits for this one's end, however it comes. It then ends the build, the
// preview and the browser, and removes the worktree. When both are ended at once (a machine job's stop), nothing
// removes the worktree until the next call. When the guard alone is ended, nothing cleans up after a kill.
// Tests: node --test "scripts/*.test.mjs"
import { spawn, spawnSync } from "node:child_process";
import {
  closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { gameSites } from "./sites.mjs";

const WINDOWS = process.platform === "win32";
const TESTS = "apps/hedgeschool/tests/";
const ADDRESS = { hedgeschool: "BASE_URL", cyanotype: "CYANOTYPE_BASE_URL", mistak: "MISTAK_BASE_URL" };

/** Why `table` is no table of runs, or undefined. `sites` are the folders of the game sites. */
export function tableFault(table, sites) {
  if (!Array.isArray(table) || !table.length) return "the table is not an array of runs";
  const isText = value => typeof value === "string" && value !== "", names = new Set();
  const otherKey = (value, keys) => Object.keys(value).find(key => !keys.split(" ").includes(key));
  for (const [i, run] of table.entries()) {
    const fault = why => `run ${i + 1} (${run?.name}): ${why}`;
    if (!isText(run?.name) || !/^[\w.-]+$/.test(run.name)) return fault("its name is not one word");
    if (names.size === names.add(run.name.toLowerCase()).size) return fault("another run has its name");
    const other = otherKey(run, "name sites edits spec case must minutes");
    if (other) return fault(`"${other}" is not a key of a run`);
    const lacks = ["spec", "case", "must"].find(key => !isText(run[key]));
    if (lacks) return fault(`no text in "${lacks}"`);
    const named = [run.sites].flat(), isSite = site => sites.includes(site) && site in ADDRESS;
    if (!named.length || !named.every(isSite)) return fault(`"sites" names ${JSON.stringify(run.sites)}`);
    if (run.minutes !== undefined && !(run.minutes > 0)) return fault('"minutes" is not a number over 0');
    if (!Array.isArray(run.edits ?? [])) return fault('"edits" is not an array');
    for (const edit of run.edits ?? []) {
      if (!isText(edit?.file) || !isText(edit.text) || typeof edit.to !== "string" || !isText(edit.after ?? "-")
        || otherKey(edit, "file text to after")) return fault("an edit is not { file, text, to, after }");
      if (/^\/|\\|:|(^|\/)\.\.?(\/|$)/.test(edit.file)) return fault(`${edit.file} is not a path from the root`);
    }
  }
}

/** The files of `edits` with their new texts (a Map). `read` gives a file's text. It throws when a text is not there
 *  once. */
export function edited(edits, read) {
  const files = new Map();
  for (const { file, text, to, after = "" } of edits) {
    const now = files.get(file) ?? read(file), from = now.indexOf(after);
    if (from < 0) throw new Error(`${file} does not hold ${JSON.stringify(after)}`);
    const parts = now.slice(from).split(text), times = parts.length - 1;
    if (times !== 1) throw new Error(`${file} holds the text ${times} times, not once: ${JSON.stringify(text)}`);
    files.set(file, now.slice(0, from) + parts.join(to));
  }
  return files;
}

/** Whether a run's case did what it must, by Playwright's JSON report, and the words for it. `lineAt` gives the source
 *  line of an error's location. */
export function verdict(report, must, lineAt) {
  const specsOf = suite => [...suite.specs ?? [], ...(suite.suites ?? []).flatMap(specsOf)];
  const specs = report.suites.flatMap(specsOf);
  const first = error => stripVTControlCharacters(error?.message ?? "").split("\n")[0];
  if (!specs.length) {
    const why = first(report.errors?.[0]);
    return [false, !why || why.includes("No tests found") ? "case not found" : `the spec did not load: ${why}`];
  }
  if (specs.length > 1) return [false, `${specs.length} cases have this title`];
  const result = specs[0].tests[0].results.at(-1), status = result?.status ?? "not run";
  if (status === "passed") return [must === "passes", "passed"];
  if (status !== "failed") return [false, status === "timedOut" ? "timeout of the case" : status];
  const [error] = result.errors, at = error?.location;
  if (!at) return [false, `failed with no line: ${first(error)}`];
  const line = lineAt(at).trim();
  return [must !== "passes" && line.includes(must), `failed at ${basename(at.file)}:${at.line}: ${line.slice(0, 150)}`];
}

const git = (root, ...args) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8", windowsHide: true });

/** Removes a worktree and its entry in Git. `rm` takes a link away and leaves what it points to. */
export async function removeTree(root, tree) {
  await rm(tree, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  git(root, "worktree", "remove", "--force", "--force", tree);
}

/** Ends the processes `pids` that `start` began, and all that they started. On Windows a parent can be gone before its
 *  children (Node's own children end with it, theirs do not), and taskkill then finds no tree. So this goes by the
 *  parents' ids, among the processes that are younger than this one. */
function endAll(pids) {
  if (!WINDOWS) {
    for (const pid of pids) try { process.kill(-pid, "SIGKILL"); } catch { /* it has ended */ }
  } else if (pids.length) {
    spawnSync("powershell", ["-NoProfile", "-Command", `$ids = @(${pids})
      $start = (Get-Process -Id ${process.pid}).StartTime
      foreach ($i in 1..20) {
        $found = @(Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -gt $start -and
          ($ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId) })
        if (!$found) { break }
        foreach ($p in $found) { $ids += $p.ProcessId; Stop-Process -Id $p.ProcessId -Force -ErrorAction Ignore }
      }`], { stdio: "ignore", windowsHide: true });
  }
}

/** The guard: it reads the processes that run (+pid, -pid) until the runner's end closes its input. */
async function guardTree(root, tree) {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => {});
  const live = new Set();
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      live[line[0] === "+" ? "add" : "delete"](Number(line.slice(1)));
    }
  } catch { /* the runner was killed */ }
  endAll([...live]);
  await removeTree(root, tree);
}

let guard;

/** Starts a command with its output in `log`. The promise `over` of the child gives its exit code. */
function start(command, args, { log, ...options }) {
  const out = openSync(log, "w");
  const child = spawn(command, args,
    { ...options, stdio: ["ignore", out, out], detached: !WINDOWS, windowsHide: true });
  closeSync(out);
  if (child.pid) guard.stdin.write(`+${child.pid}\n`);
  child.over = new Promise(done => child.on("error", () => done(1)).on("exit", code => {
    guard.stdin.write(`-${child.pid}\n`);
    done(code ?? 1);
  }));
  return child;
}

/** Runs a command to its end. A time over its minutes throws, and so does a failure, but with `mayFail`. */
async function step(what, minutes, command, args, { mayFail, ...options }) {
  const child = start(command, args, options);
  let late = false;
  const timer = setTimeout(() => { late = true; endAll([child.pid]); }, minutes * 60_000);
  const code = await child.over;
  clearTimeout(timer);
  if (late) throw new Error(`timeout: ${what} passed ${minutes} minutes (${options.log})`);
  if (code && !mayFail) throw new Error(`${what} failed (${options.log})`);
}

const answers = port => new Promise(done => {
  const socket = connect(port, "127.0.0.1", () => { socket.destroy(); done(true); }).on("error", () => done(false));
});

const freePort = () => new Promise(done => {
  const server = createServer().listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

/** Does the runs in the worktree `tree` and gives the names of those that did not do what they must. */
async function flip(runs, { root, tree, commit, out, port }) {
  const bad = [], done = {}, files = new Map(), log = name => join(out, `${name}.log`);
  let since = Date.now();
  const tell = (run, [ok, words]) => {
    const seconds = Math.round((Date.now() - since) / 1000);
    if (!ok) bad.push(run.name);
    console.log(`flips: ${run.name}: ${ok ? "as it must" : "NOT as it must"}, ${seconds} s: ${words}`);
    since = Date.now();
  };
  const put = run => {
    git(tree, "checkout", "-q", "--", ".");
    for (const [file, text] of files.get(run)) writeFileSync(join(tree, file), text);
  };

  /** Builds a site from the tree as it is and starts its preview on `at`. It gives the environment of the cases. */
  async function serve(site, at, name, previews) {
    const { allSteps } = await import(pathToFileURL(join(tree, "scripts/check-all.mjs")));
    const run = async (kind, logName) => {
      const { cwd, command, env } = allSteps.find(s => s.name === (site === "hedgeschool" ? kind : `${site}-${kind}`));
      await step(`${site}'s ${kind}`, 10, command, [],
        { cwd, shell: true, env: { ...process.env, ...env }, log: log(logName) });
      return env;
    };
    await (done[site] ??= run("engine", `${site}-engine`));
    const env = await run("build", `${name}-${site}-build`), file = log(`${name}-${site}-preview`);
    if (await answers(at)) throw new Error(`port ${at} is taken`);
    const child = start(process.execPath, [join(tree, "node_modules/vite/bin/vite.js"), "preview", "--strictPort",
      "--host", "127.0.0.1", "--port", String(at)], { cwd: join(tree, "apps", site), log: file });
    previews.push(child);
    // Its own log names the address, so another server on the port cannot stand in for it
    const up = () => stripVTControlCharacters(readFileSync(file, "utf8")).includes(`127.0.0.1:${at}`);
    for (const end = Date.now() + 60_000; !up() || !await answers(at); await sleep(250)) {
      if (child.exitCode !== null) throw new Error(`the preview of ${site} ended (${file})`);
      if (Date.now() > end) throw new Error(`the preview of ${site} did not answer in 60 s (${file})`);
    }
    return { ...env, [ADDRESS[site]]: `http://127.0.0.1:${at}` };
  }

  async function runCase(run, env) {
    const cwd = join(tree, "apps/hedgeschool"), file = log(`${run.name}-case`);
    const report = join(out, `${run.name}-report.json`);
    put(run);
    await rm(report, { force: true });
    const playwright = [join(tree, "node_modules/@playwright/test/cli.js"), "test", `tests/${run.spec}`,
      `--grep=${RegExp.escape(run.case)}`, "--project=chromium", "--workers=1", "--retries=0", "--reporter=list,json",
      `--output=${join(out, `${run.name}-results`)}`];
    await step("the case", run.minutes ?? 5, process.execPath, playwright,
      { cwd, env: { ...process.env, ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: report }, log: file, mayFail: true });
    if (!existsSync(report)) return [false, `no report (${file})`];
    return verdict(JSON.parse(readFileSync(report, "utf8")), run.must,
      at => readFileSync(resolve(cwd, at.file), "utf8").split("\n")[at.line - 1] ?? "");
  }

  const add = ["-C", root, "worktree", "add", "--detach", tree, commit];
  await step("git worktree add", 5, "git", add, { log: log("worktree") });
  for (const run of runs) {
    try {
      if (!existsSync(join(tree, TESTS, run.spec))) throw new Error(`no spec file ${TESTS}${run.spec}`);
      files.set(run, edited(run.edits, file => readFileSync(join(tree, file), "utf8")));
    } catch (error) { tell(run, [false, error.message]); }
  }
  const build = run => JSON.stringify([run.sites, run.edits.filter(({ file }) => !file.startsWith(TESTS))]);
  for (const group of Map.groupBy(files.keys(), build).values()) {
    // A site that the runs do not name has no address: never a preview that stands on a default port
    const env = { BASE_URL: "http://127.0.0.1:1", CYANOTYPE_BASE_URL: "", MISTAK_BASE_URL: "" }, previews = [];
    let fault;
    try {
      await (done.npm ??= step("npm ci", 15, "npm ci --no-audit --no-fund", [],
        { cwd: tree, shell: true, log: log("npm") }));
      put(group[0]);
      for (const [i, site] of group[0].sites.entries()) {
        Object.assign(env, await serve(site, port ? port + i : await freePort(), group[0].name, previews));
      }
    } catch (error) { fault = [false, error.message]; }
    for (const run of group) tell(run, fault ?? await runCase(run, env).catch(error => [false, error.message]));
    for (const child of previews) child.kill("SIGKILL");
    await Promise.all(previews.map(child => child.over));
  }
  return bad;
}

/** The call's runs and settings. It throws the reason of a refusal. */
async function readCall(args) {
  const options = Object.fromEntries(["commit", "only", "out", "port"].map(name => [name, { type: "string" }]));
  const { values, positionals: [table, ...more] } = parseArgs({ args, allowPositionals: true, options });
  if (!table || more.length) throw new Error("give one table file");
  const root = git(".", "rev-parse", "--show-toplevel").stdout.trim();
  if (!root) throw new Error("the current folder is in no repository");
  const commit = git(root, "rev-parse", "--verify", "--quiet", `${values.commit ?? "HEAD"}^{commit}`).stdout.trim();
  if (!commit) throw new Error(`${values.commit} is no commit`);
  if (!/^\d{4,5}$/.test(values.port ?? "4000")) throw new Error(`${values.port} is no port`);
  const all = table.endsWith(".mjs") ? (await import(pathToFileURL(resolve(table)))).default
    : JSON.parse(readFileSync(table, "utf8"));
  const fault = tableFault(all, gameSites(root).map(({ folder }) => folder));
  if (fault) throw new Error(fault);
  const only = values.only?.split(","), unknown = only?.find(name => !all.some(run => run.name === name));
  if (unknown !== undefined) throw new Error(`no run has the name "${unknown}"`);
  const runs = all.filter(run => only?.includes(run.name) ?? true)
    .map(run => ({ ...run, sites: [run.sites].flat(), edits: run.edits ?? [] }));
  const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), "flips-logs-"));
  mkdirSync(out, { recursive: true });
  return { runs, root, commit, out, port: Number(values.port ?? 0) };
}

async function main() {
  let call;
  try { call = await readCall(process.argv.slice(2)); } catch (error) {
    console.log(`flips: refused: ${error.message}`);
    return 2;
  }
  const { runs, root, commit, out } = call, tree = join(realpathSync(tmpdir()), `flips-tree-${process.pid}`);
  // The worktrees of earlier calls whose process is gone
  const worktrees = git(root, "worktree", "list", "--porcelain").stdout;
  for (const [, left, pid] of worktrees.matchAll(/^worktree (.*\/flips-tree-(\d+))$/gm)) {
    try { process.kill(Number(pid), 0); } catch (error) { if (error.code === "ESRCH") await removeTree(root, left); }
  }
  // Detached, or Node ends it with this process on Windows
  guard = spawn(process.execPath, [import.meta.filename, "--guard", root, tree],
    { stdio: ["pipe", "inherit", "inherit"], cwd: tmpdir(), detached: true, windowsHide: true });
  guard.stdin.on("error", () => {});
  const over = new Promise(done => guard.on("exit", done));
  const count = runs.length;
  console.log(`flips: ${count} runs at ${commit.slice(0, 8)}, logs in ${out}`);
  const bad = await flip(runs, { ...call, tree }).catch(error => [error.message]);
  guard.stdin.end();
  await over;
  if (existsSync(tree)) bad.push(`the worktree ${tree} stays`);
  console.log(`flips: ${bad.length ? `FAIL (${bad.join(", ")})` : `PASS (${count} of ${count} as they must)`}`);
  return bad.length ? 1 : 0;
}

if (import.meta.main) {
  if (process.argv[2] === "--guard") await guardTree(...process.argv.slice(3));
  else process.exit(await main());
}
