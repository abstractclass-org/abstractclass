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
//   must     a text of the line where the case must fail, which one line of the case holds, or "passes".
//            "FILE:LINE:" names a line of a helper, or one of two equal lines, as the run's edits leave the file
//   minutes  the case's time limit (5 when left out), of each repeat with `times`
//   times    how often the case runs on the run's build, 2 or more (once when left out). The run is as it must only
//            when each repeat is. Its line says how many were, and what each other repeat did. A repeat with no result
//            (it passed its minutes or the case's own time limit, or it left no report) ends the run's repeats
// scripts/flips-github.mjs runs a table on GitHub, out of this machine's queue.
// Before any run it reads the files at REV, with each run's edits, and refuses a table with a run that cannot come out
// right: a file or an edit's text is not there, two titles hold the `case` text, or `must` is not in one line of the
// case. A title can be built when the spec runs. What the text of the spec then leaves open is not refused: the run
// goes on, and a line "flips: not checked before the start: <the runs>: <why>" says so (lookAhead).
// It works in a worktree of its own at REV (HEAD of the current folder when left out), so a change that is not
// committed is not in it. Runs with the same edits outside the specs share one build, whose time counts in the first of
// them. The sites' previews take the ports N, N+1 and so on, or free ones. FOLDER holds the logs.
// Its last line is the result: "flips: PASS (N of N as they must)" (exit 0), "flips: FAIL (<the runs>)" (exit 1) or
// "flips: refused: <why>" (exit 2, before any run). PASS also names the runs whose case has no control in this call (a
// run of the same case with no edits that passes), and how many runs --only left out.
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
import { basename, dirname, join, resolve } from "node:path";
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
    const other = otherKey(run, "name sites edits spec case must minutes times");
    if (other) return fault(`"${other}" is not a key of a run`);
    const lacks = ["spec", "case", "must"].find(key => !isText(run[key]));
    if (lacks) return fault(`no text in "${lacks}"`);
    const named = [run.sites].flat(), isSite = site => sites.includes(site) && site in ADDRESS;
    if (!named.length || !named.every(isSite)) return fault(`"sites" names ${JSON.stringify(run.sites)}`);
    if (run.minutes !== undefined && !(run.minutes > 0)) return fault('"minutes" is not a number over 0');
    if (run.times !== undefined && !(Number.isSafeInteger(run.times) && run.times > 1)) {
      return fault('"times" is not a whole number of 2 or more');
    }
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

/** The files that a run changes, as `edited` gives them. It throws why the run cannot start: `read` throws when a file
 *  is not there. */
export function filesOf({ spec, edits = [] }, read) {
  read(TESTS + spec);
  return edited(edits, read);
}

/** The last line of the case that starts at `line` (both from 1). The case ends before the next line that is indented
 *  no more than its first. */
function caseEnd(lines, line) {
  const indent = text => text.search(/\S/), own = indent(lines[line - 1]);
  const next = lines.findIndex((text, i) => i >= line && text.trim() && indent(text) <= own);
  return next < 0 ? lines.length : next;
}

const NAMED = /^([^:]+):(\d+):/; // a `must` that names a line by its file and number
/** A line as such a `must` names it. */
const placeOf = (file, lines, line) => `${basename(file)}:${line}: ${(lines[line - 1] ?? "").trim()}`;

/** Whether a run's case did what it must, by Playwright's JSON report, and the words for it. `linesOf` gives a source
 *  file's lines. A failure outside the case (in a beforeEach or a helper) or at one of several lines with the text
 *  proves nothing, so `must` has to name such a line by its file and number. A case that passed its own time limit has
 *  no result, and this throws. */
export function verdict(report, must, linesOf) {
  const specsOf = suite => [...suite.specs ?? [], ...(suite.suites ?? []).flatMap(specsOf)];
  const specs = report.suites.flatMap(specsOf), [spec] = specs;
  const first = error => stripVTControlCharacters(error?.message ?? "").split("\n")[0];
  if (!spec) {
    const why = first(report.errors?.[0]);
    return [false, !why || why.includes("No tests found") ? "case not found" : `the spec did not load: ${why}`];
  }
  if (specs.length > 1) return [false, `${specs.length} cases have this title`];
  const result = spec.tests[0].results.at(-1), status = result?.status ?? "not run";
  if (status === "passed") return [must === "passes", "passed"];
  if (status === "timedOut") throw new Error("timeout of the case");
  if (status !== "failed") return [false, status];
  const [error] = result.errors, { file, line: at } = error?.location ?? {};
  if (!file) return [false, `failed with no line: ${first(error)}`];
  const lines = linesOf(file), text = lines[at - 1] ?? "", where = placeOf(file, lines, at);
  const words = `failed at ${where.slice(0, 180)}`;
  if (NAMED.test(must)) return [where.startsWith(must), words];
  const end = caseEnd(lines, spec.line);
  const inCase = basename(file) === basename(spec.file) && at >= spec.line && at <= end;
  if (!inCase) return [false, `${words} (outside the case)`];
  const times = lines.slice(spec.line - 1, end).filter(line => line.includes(must)).length;
  if (times > 1) return [false, `${words} (${times} lines of the case hold ${JSON.stringify(must)})`];
  return [must !== "passes" && text.includes(must), words];
}

/** The cases in the text of a spec, by TypeScript's parser `ts`: each one's line and its title as --grep reads it, with
 *  the project, the file and the describes before it. `parts` are the pieces of the title that the text holds: what
 *  stands between two of them is known only when the spec runs. `gate` is the body of the loop, the branch or the
 *  function around the case, or the case's own statement where a `continue` or a `return` can pass it over. Cases with
 *  one gate run together or not at all, and a case with none always runs. */
function casesOf(ts, spec, text) {
  const source = ts.createSourceFile(spec, text, ts.ScriptTarget.Latest, true), cases = [];
  const join = (a, b) => [...a.slice(0, -1), a.at(-1) + b[0], ...b.slice(1)];
  const partsOf = node => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map(span => span.literal.text)];
    const isSum = ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
    return isSum ? join(partsOf(node.left), partsOf(node.right)) : ["", ""];
  };
  const isFunction = node => ts.isArrowFunction(node) || ts.isFunctionExpression(node);
  const callee = node => ts.isCallExpression(node) ? node.expression.getText(source) : "";
  const isSuite = node => /^test\.describe\b/.test(callee(node)) && node.arguments.some(isFunction);
  // test.skip(condition, reason) in a case is no case
  const isCase = node => callee(node) === "test" ? node.arguments.length > 0
    : /^test\.(skip|fixme|fail)$/.test(callee(node)) && !isFunction(node.arguments[0] ?? node)
      && isFunction(node.arguments.at(-1));
  const exits = node => ts.isReturnStatement(node) || ts.isBreakOrContinueStatement(node)
    || (!ts.isFunctionLike(node) && ts.forEachChild(node, exits));
  /** Whether `node` runs whenever what holds it does. */
  const always = (node, holder) => ts.isSourceFile(holder) || ts.isExpressionStatement(holder)
    || (ts.isBlock(holder) && !exits(holder))
    || (isFunction(holder) && isSuite(holder.parent)) || (isFunction(node) && isSuite(holder));
  let only = false;
  const visit = node => {
    only ||= /^test\b.*\.only$/.test(callee(node));
    if (isCase(node)) {
      let parts = partsOf(node.arguments[0]), gate;
      for (let at = node, up = at.parent; up; at = up, up = up.parent) {
        if (!always(at, up)) gate ??= at;
        if (isFunction(at) && isSuite(up) && up.arguments[0] !== at) {
          parts = join(join(partsOf(up.arguments[0]), [" "]), parts);
        }
      }
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      cases.push({ line, gate, title: parts.join("${...}"), parts: join([`chromium ${spec} `], parts) });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return only ? [] : cases; // a test.only takes the other cases away
}

/** How a title with these known `parts` can hold `text`: the text starts at the end of one part or in the gap after it,
 *  holds the next ones, and ends in the same way. `chars` are the characters of it that are in the parts, as many as
 *  can be. The title is `open` when it has a gap outside the text, so that more cases can hold the text. */
function fitOf(text, parts) {
  let best = { chars: 0, open: false };
  for (const i of parts.keys()) {
    let at = parts[i].length;
    while (!text.startsWith(parts[i].slice(-at || Infinity))) at--;
    for (let k = i + 1, sum = at; k < parts.length; k++) {
      let end = Math.min(parts[k].length, text.length - at);
      while (!text.endsWith(parts[k].slice(0, end))) end--;
      const fit = { chars: sum + end, open: i > 0 || k < parts.length - 1 };
      if (fit.chars > best.chars || (fit.chars === best.chars && !fit.open)) best = fit;
      const next = text.indexOf(parts[k], at);
      if (next < 0) break;
      at = next + parts[k].length;
      sum += parts[k].length;
    }
  }
  return best;
}

/** What the text of a run's spec says of its `case` and `must`: a `fault` when the run cannot come out right, whatever
 *  the spec does when it runs, or a `note` with what the text leaves open. */
function caseFault({ spec, case: words, must }, text, cases) {
  const file = basename(spec), lines = text.split("\n"), wanted = words.toLowerCase(), quoted = JSON.stringify(words);
  const places = numbers => numbers.map(number => `${file}:${number}`).join(", ");
  const low = cases.map(one => {
    const parts = one.parts.map(part => part.toLowerCase()); // as --grep reads
    return { ...one, parts, ...fitOf(wanted, parts) };
  });
  const holders = low.filter(({ parts }) => parts.some(part => part.includes(wanted)));
  const both = [...Map.groupBy(holders, ({ gate }) => gate).values()].find(same => same.length > 1);
  if (both) {
    const named = both.slice(0, 5).map(({ line, title }) => `${file}:${line} ${JSON.stringify(title)}`).join(", ");
    const more = both.length > 5 ? ` and ${both.length - 5} more` : "";
    return { fault: `${both.length} titles hold ${quoted}, and --grep finds each: ${named}${more}` };
  }
  const sure = holders.find(({ gate }) => !gate);
  // The titles that most of the text fits. One word's length is no fit
  const most = Math.max(5, ...low.map(({ chars }) => chars));
  const fits = holders.length ? holders : low.filter(({ chars }) => chars === most);
  const byText = must !== "passes" && !NAMED.test(must);
  const times = ({ line }) => lines.slice(line - 1, caseEnd(lines, line)).filter(one => one.includes(must)).length;
  if (byText) {
    // Any title with a part that is not known can be the case's
    const could = sure ? [sure] : low.filter(one => holders.includes(one) || one.parts.length > 1);
    if (could.length && could.every(one => times(one) !== 1)) {
      const [one] = sure ? could : [...fits, ...could];
      const held = lines.flatMap((line, i) => line.includes(must) ? i + 1 : []);
      const cure = held.length ? `it is at ${places(held)}, and a must like "${file}:${held[0]}:" names one line`
        : `no line of ${file} holds it, and a must like "FILE:LINE:" names a line of another file`;
      return { fault: `${JSON.stringify(must)} stands in ${times(one)} lines of the case `
        + `(${file}:${one.line}-${caseEnd(lines, one.line)}), not in one: ${cure}` };
    }
  }
  if (!fits.length) return { note: `no title in the text of ${file} holds ${quoted}` };
  const at = places(fits.map(({ line }) => line));
  if (fits.length > 1) return { note: `which of the titles at ${at} hold ${quoted} shows only when the spec runs` };
  if (holders.length && !sure) return { note: `the case at ${at} is in a loop, a branch or a function` };
  if (!holders.length && fits[0].open) return { note: `the title at ${at} has a part that ${quoted} does not give` };
  if (byText && times(fits[0]) !== 1) {
    return { note: `the title at ${at} fits best, and the line of "must" is in a case with another title that is built `
      + "when the spec runs" };
  }
  return {};
}

/** Looks at the runs before any of them starts, in the files at `commit` with each run's edits. It throws why the table
 *  is refused, with the faults of all runs, and gives the lines about the runs that the text does not settle. `git`
 *  runs a Git command in the repository. */
export async function lookAhead(runs, commit, git) {
  const texts = new Map(), parsed = new Map(), faults = [], notes = new Map();
  const read = file => {
    if (!texts.has(file)) {
      const { status, stdout } = git("show", `${commit}:${file}`);
      if (status) throw new Error(`no file ${file}`);
      texts.set(file, stdout);
    }
    return texts.get(file);
  };
  let all;
  /** Why no line is the one that `must` names, or undefined. */
  const lineFault = (must, now) => {
    const [, name, number] = must.match(NAMED), line = Number(number);
    all ??= git("ls-tree", "-r", "--name-only", "--full-tree", commit).stdout.split("\n");
    const files = all.filter(file => basename(file) === name).map(file => now(file).replace(/\n$/, "").split("\n"));
    if (!files.length) return `no file ${name}, which "must" names`;
    const there = files.filter(lines => line > 0 && line <= lines.length);
    if (!there.length) {
      return `${name} has ${files.map(lines => lines.length).join(" or ")} lines, and "must" names line ${line}`;
    }
    const found = there.map(lines => placeOf(name, lines, line));
    if (!found.some(place => place.startsWith(must))) {
      return `"must" is ${JSON.stringify(must)}, and the line is ${JSON.stringify(found[0])}`;
    }
  };
  // GitHub's runner has no packages here. flips-github.mjs has looked at the table before
  const ts = await import("typescript").then(module => module.default, () => undefined);
  for (const run of runs) {
    const add = why => faults.push(`${run.name} cannot start at ${commit.slice(0, 8)}: ${why}`);
    const leave = why => notes.set(why, [...notes.get(why) ?? [], run.name]);
    let files;
    try { files = filesOf(run, read); } catch (error) { add(error.message); continue; }
    const now = file => files.get(file) ?? read(file), text = now(TESTS + run.spec);
    const named = NAMED.test(run.must) && lineFault(run.must, now);
    if (named) add(named);
    if (!ts) { leave("the package typescript, which reads the spec, is not installed"); continue; }
    const key = `${run.spec}\n${text}`;
    if (!parsed.has(key)) parsed.set(key, casesOf(ts, run.spec, text));
    const { fault, note } = caseFault(run, text, parsed.get(key));
    if (fault) add(fault);
    if (note) leave(note);
  }
  if (faults.length) throw new Error(faults.join("; "));
  return [...notes].map(([why, names]) => `not checked before the start: ${names.join(", ")}: ${why}`);
}

/** The verdict on a run with `times`, from the verdicts on its repeats. There are fewer of them when one ended the
 *  repeats. */
export function tally(verdicts, times) {
  const good = verdicts.filter(([ok]) => ok).length;
  if (good === times) return [true, `${good} of ${times}: ${verdicts[0][1]}`];
  const misses = verdicts.map(([ok, words], i) => ({ ok, words, number: i + 1 })).filter(({ ok }) => !ok);
  const others = [...Map.groupBy(misses, ({ words }) => words)].map(([words, same]) =>
    `; repeat${same.length > 1 ? "s" : ""} ${same.map(({ number }) => number).join(", ")}: ${words}`);
  const left = times - verdicts.length;
  return [false, `${good} of ${times} did${others.join("")}${left ? `; ${left} not run` : ""}`];
}

const git = (root, ...args) =>
  spawnSync("git", ["-C", root, ...args], { encoding: "utf8", windowsHide: true, maxBuffer: 2 ** 28 });

/** Removes a worktree and its entry in Git. `rm` takes a link away and leaves what it points to. */
export async function removeTree(root, tree) {
  await rm(tree, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  git(root, "worktree", "remove", "--force", "--force", tree);
}

/** Ends the processes `roots` (pairs of an id and the time before its start) and all that they started. On Windows a
 *  parent can be gone before its children (Node's own children end with it, theirs do not), and taskkill then finds no
 *  tree. So this goes by the parents' ids. Windows gives the id of an ended process to another program: so a root, or a
 *  child of one that has ended, counts only when it started between the root's time and this call. An id whose handle
 *  is held is not given again, so the handles of the ended processes are held to the end. */
export function endAll(roots) {
  if (!WINDOWS) {
    for (const [pid] of roots) try { process.kill(-pid, "SIGKILL"); } catch { /* it has ended */ }
  } else if (roots.length) {
    spawnSync("powershell", ["-NoProfile", "-Command", `$ErrorActionPreference = "Stop"
      function Ms($date) { ([DateTimeOffset]$date).ToUnixTimeMilliseconds() }
      $roots = @{ ${roots.map(([pid, since]) => `${pid} = ${since}`).join("; ")} }; $held = @{}
      foreach ($i in 1..20) {
        $more = $false
        foreach ($p in Get-CimInstance Win32_Process) { try {
          $id = [int]$p.ProcessId; $from = [int]$p.ParentProcessId; $parent = $held[$from]
          $since = if ($parent) { Ms $parent.StartTime } elseif ($roots[$id]) { $roots[$id] } else { $roots[$from] }
          if ($held[$id] -or !$since) { continue }
          $at = Ms $p.CreationDate
          if ($at -lt $since -or (!$parent -and $at -gt ${Date.now()})) { continue }
          $process = Get-Process -Id $id
          if (!$process.Handle -or [Math]::Abs((Ms $process.StartTime) - $at) -gt 1) { continue }
          $held[$id] = $process; $more = $true; $process.Kill()
        } catch { <# it has ended #> } }
        if (!$more) { break }
      }`], { stdio: "ignore", windowsHide: true, timeout: 120_000 });
  }
}

/** The guard: it reads the processes that run (+pid time, -pid) until the runner's end closes its input. */
async function guardTree(root, tree) {
  const live = new Map();
  try {
    for await (const line of createInterface({ input: process.stdin })) {
      const [pid, since] = line.slice(1).split(" ").map(Number);
      if (line[0] === "+") live.set(pid, since); else live.delete(pid);
    }
  } catch { /* the runner was killed */ }
  endAll([...live]);
  await removeTree(root, tree);
}

let guard;

/** Starts a command with its output in `log`. The promise `over` of the child gives its exit code. */
function start(command, args, { log, ...options }) {
  const out = openSync(log, "w"), since = Date.now();
  const child = spawn(command, args,
    { ...options, stdio: ["ignore", out, out], detached: !WINDOWS, windowsHide: true });
  closeSync(out);
  child.since = since;
  if (child.pid) guard.stdin.write(`+${child.pid} ${since}\n`);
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
  const end = () => { late = true; endAll([[child.pid, child.since]]); child.kill("SIGKILL"); };
  const timer = setTimeout(end, minutes * 60_000);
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
  const bad = [], files = new Map(), log = name => join(out, `${name}.log`);
  let since = Date.now();
  const tell = (run, [ok, words]) => {
    const seconds = Math.round((Date.now() - since) / 1000);
    if (!ok) bad.push(run.name);
    console.log(`flips: ${run.name}: ${ok ? "as it must" : "NOT as it must"}, ${seconds} s: ${words}`);
    since = Date.now();
  };
  const put = run => {
    const { status, stderr } = git(tree, "checkout", "-q", "--", ".");
    if (status) throw new Error(`the last run's edits stay: ${stderr}`);
    for (const [file, text] of files.get(run)) writeFileSync(join(tree, file), text);
  };

  /** Runs a site's step of check:all, and gives its environment. */
  async function siteStep(site, kind, name) {
    const { allSteps } = await import(pathToFileURL(join(tree, "scripts/check-all.mjs")));
    const { cwd, command, env } = allSteps.find(s => s.name === (site === "hedgeschool" ? kind : `${site}-${kind}`));
    await step(`${site}'s ${kind}`, 10, command, [],
      { cwd, shell: true, env: { ...process.env, ...env }, log: log(name) });
    return env;
  }

  /** What every build needs, once, while the tree has no edit. */
  async function setUp() {
    await step("npm ci", 15, "npm ci --no-audit --no-fund", [], { cwd: tree, shell: true, log: log("npm") });
    const sites = new Set([...files.keys()].flatMap(run => run.sites));
    for (const site of sites) await siteStep(site, "engine", `${site}-engine`);
  }

  /** Builds a site from the tree as it is and starts its preview on `asked`, or on a free port. It gives the
   *  environment of the cases. */
  async function serve(site, asked, name, previews) {
    const env = await siteStep(site, "build", `${name}-${site}-build`), file = log(`${name}-${site}-preview`);
    const at = asked || await freePort();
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

  /** Runs a run's case once. `name` is for its files in the logs' folder. It throws when there is no result. */
  async function runCase(run, env, name) {
    const cwd = join(tree, "apps/hedgeschool"), file = log(`${name}-case`);
    const report = join(out, `${name}-report.json`);
    await rm(report, { force: true });
    const playwright = [join(tree, "node_modules/@playwright/test/cli.js"), "test", `tests/${run.spec}`,
      `--grep=${RegExp.escape(run.case)}`, "--project=chromium", "--workers=1", "--retries=0", "--reporter=list,json",
      `--output=${join(out, `${name}-results`)}`];
    await step("the case", run.minutes ?? 5, process.execPath, playwright,
      { cwd, env: { ...process.env, ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: report }, log: file, mayFail: true });
    if (!existsSync(report)) throw new Error(`no report (${file})`);
    return verdict(JSON.parse(readFileSync(report, "utf8")), run.must,
      source => readFileSync(resolve(cwd, source), "utf8").split("\n"));
  }

  /** Runs a run's case as often as its `times` says, and gives the verdict. Each repeat is a start of its own and not
   *  Playwright's --repeat-each: there a repeat that hangs takes the one report with it, and the repeats share a
   *  browser. No run's name holds an "@", so the files of a repeat are no other run's. */
  async function judge(run, env) {
    put(run);
    if (!run.times) return runCase(run, env, run.name);
    const verdicts = [];
    try {
      while (verdicts.length < run.times) {
        verdicts.push(await runCase(run, env, `${run.name}@${verdicts.length + 1}`));
      }
    } catch (error) { verdicts.push([false, error.message]); }
    return tally(verdicts, run.times);
  }

  const add = ["-C", root, "worktree", "add", "--detach", tree, commit];
  await step("git worktree add", 5, "git", add, { log: log("worktree") });
  for (const run of runs) files.set(run, filesOf(run, file => readFileSync(join(tree, file), "utf8")));
  const build = run => JSON.stringify([run.sites, run.edits.filter(({ file }) => !file.startsWith(TESTS))]);
  let ready;
  for (const group of Map.groupBy(files.keys(), build).values()) {
    // A site that the runs do not name has no address: never a preview that stands on a default port
    const env = Object.fromEntries(Object.values(ADDRESS).map(name => [name, ""])), previews = [];
    env.BASE_URL = "http://127.0.0.1:1";
    let fault;
    try {
      await (ready ??= setUp());
      put(group[0]);
      for (const [i, site] of group[0].sites.entries()) {
        Object.assign(env, await serve(site, port && port + i, group[0].name, previews));
      }
    } catch (error) { fault = [false, error.message]; }
    for (const run of group) tell(run, fault ?? await judge(run, env).catch(error => [false, error.message]));
    for (const child of previews) child.kill("SIGKILL");
    await Promise.all(previews.map(child => child.over));
  }
  return bad;
}

/** The runs of a table file, for the sites of the repository at `root`. It throws the reason of a refusal. */
export async function readTable(table, root) {
  const all = table.endsWith(".mjs") ? (await import(pathToFileURL(resolve(table)))).default
    : JSON.parse(readFileSync(table, "utf8"));
  const fault = tableFault(all, gameSites(root).map(({ folder }) => folder));
  if (fault) throw new Error(fault);
  return all;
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
  const all = await readTable(table, root);
  const only = values.only?.split(","), unknown = only?.find(name => !all.some(run => run.name === name));
  if (unknown !== undefined) throw new Error(`no run has the name "${unknown}"`);
  const runs = all.filter(run => only?.includes(run.name) ?? true)
    .map(run => ({ ...run, sites: [run.sites].flat(), edits: run.edits ?? [] }));
  const notes = await lookAhead(runs, commit, (...words) => git(root, ...words));
  const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), "flips-logs-"));
  mkdirSync(out, { recursive: true });
  return { runs, notes, left: all.length - runs.length, root, commit, out, port: Number(values.port ?? 0) };
}

async function main() {
  let call;
  try { call = await readCall(process.argv.slice(2)); } catch (error) {
    console.log(`flips: refused: ${error.message}`);
    return 2;
  }
  const { runs, notes: open, left, root, commit, out } = call, temp = realpathSync.native(tmpdir());
  const tree = join(temp, `flips-tree-${process.pid}`);
  // The worktrees of earlier calls in this temporary folder whose process is gone
  const gone = pid => { try { return !process.kill(pid, 0); } catch (error) { return error.code === "ESRCH"; } };
  const worktrees = git(root, "worktree", "list", "--porcelain").stdout;
  for (const [, old, pid] of worktrees.matchAll(/^worktree (.*\/flips-tree-(\d+))$/gm)) {
    if (dirname(resolve(old)) !== temp || (Number(pid) !== process.pid && !gone(Number(pid)))) continue;
    await removeTree(root, old).catch(error => console.log(`flips: an earlier worktree stays: ${error.message}`));
  }
  // Detached, or Node ends it with this process on Windows
  guard = spawn(process.execPath, [import.meta.filename, "--guard", root, tree],
    { stdio: ["pipe", "inherit", "inherit"], cwd: tmpdir(), detached: true, windowsHide: true });
  guard.stdin.on("error", () => {});
  const over = new Promise(done => guard.on("exit", done));
  const count = runs.length;
  console.log(`flips: ${count} runs at ${commit.slice(0, 8)}, logs in ${out}`);
  for (const note of open) console.log(`flips: ${note}`);
  const bad = await flip(runs, { ...call, tree }).catch(error => [error.message]);
  guard.stdin.end();
  await over;
  if (existsSync(tree)) bad.push(`the worktree ${tree} stays`);
  const controls = runs.filter(run => run.must === "passes" && !run.edits.length);
  const bare = runs.filter(run => run.must !== "passes"
    && !controls.some(control => control.spec === run.spec && control.case === run.case)).map(run => run.name);
  const notes = `${bare.length ? `; no control: ${bare.join(", ")}` : ""}${left ? `; ${left} left out by --only` : ""}`;
  console.log(`flips: ${bad.length ? `FAIL (${bad.join(", ")})` : `PASS (${count} of ${count} as they must${notes})`}`);
  return bad.length ? 1 : 0;
}

if (import.meta.main) {
  if (process.argv[2] === "--guard") await guardTree(...process.argv.slice(3));
  else process.exit(await main());
}
