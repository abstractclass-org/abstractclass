// Shows that a browser case of a site can fail. For each run of a table it changes the code as the run says, builds the
// sites that the run names, and checks that the case fails at the line that the run names, or passes (a control).
//   node scripts/flips.mjs TABLE [--commit REV] [--only NAME,...] [--out FOLDER] [--port N]
// TABLE is a JSON file, or an .mjs file with a default export: an array of runs, each with these keys.
//   name     a word for the output and the logs
//   sites    the folders in apps/ of the sites that the case opens ("mistak", or an array)
//   edits    an array of { file, text, to, after }: `text` stands in `file` once, and `to` replaces it. With `after`,
//            the search starts at the first `after`. A control can leave `edits` out
//   spec     the spec file in apps/hedgeschool/tests
//   case     a text of one case's title there. A run with no `case` is the whole spec: see below
//   must     a text of the line where the case must fail, which one line of the case holds, or "passes".
//            "FILE:LINE:" names a line of a helper, or one of two equal lines, as the run's edits leave the file. A
//            wrong value in a check of several lines fails at the matcher's name, such as "}).toEqual(board)"
//   minutes  the case's time limit (5 when left out), of each repeat with `times`
//   times    how often the case runs on the run's build, 2 or more (once when left out). The run is as it must only
//            when each repeat is. Its line says how many were, and what each other repeat did. A repeat with no result
//            (it passed its minutes or the case's own time limit, or it left no report) ends the run's repeats
// A run with no `case` runs each case of its spec, as the Tests workflow does: with CI set, in Chromium, and in WebKit
// where playwright.config.ts gives the spec that project. Its `must` is "passes", and it takes no `times`. `minutes`
// is the limit of the whole spec (15 when left out). With CI set, playwright.config.ts wants the address of each site,
// so `sites` names them all. The run is as it must only when each case passed: a skipped case tests nothing. Its line
// gives the counts and the time of the spec. The lines after it name each red case, with its error's first lines, and
// each reason of a skip. A spec with cases for the partners' test builds (tests/partner-build.ts) is refused, as no run
// makes those builds.
// --only takes the runs with these names alone, and refuses a name that no run has.
// scripts/flips-github.mjs runs a table on GitHub, out of this machine's queue, and takes --only too.
// Before any run it reads the files at REV, with each run's edits, and refuses a table with a run that cannot come out
// right: a file is not there, an edit's text is not there once, two titles hold the `case` text, or `must` is in a
// helper or not in one line of the case. A title can be built when the spec runs, and a case can run only sometimes.
// What the text of the spec leaves open is not refused: the run goes on, and a line "flips: not checked before the
// start: <the runs>: <why>" says so (lookAhead). This needs no package, so GitHub's runner does the same before its
// npm ci.
// It also refuses a "FILE:LINE:" in a statement whose matcher is at another line, and names that line (failingLine). A
// line of such a statement that can fail itself, such as a call in a poll's callback, is left open, and the "not
// checked" line names the matcher's. A statement of several lines with no matcher is left open too. A `must` that is a
// text is not looked at for this.
// An edit that leaves a syntax error in a .ts, .mjs, .js or .svelte file is not refused. A line "flips: a syntax error
// by the edit: <the runs>: FILE:LINE: <why>" names it. The parsers are those of the builds, in this checkout's
// node_modules, and failingLine reads with them too. GitHub's runner has none at that point, and a "not checked" line
// says so: scripts/flips-github.mjs has looked before, on the machine that starts the run.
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
const PARTNER = 'from "./partner-build.ts"'; // a spec with it has cases that need a partners' test build
const ADDRESS = { hedgeschool: "BASE_URL", cyanotype: "CYANOTYPE_BASE_URL", mistak: "MISTAK_BASE_URL" };
/** The sites that a run can name, which a whole spec needs all. */
export const SITES = Object.keys(ADDRESS);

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
    const whole = run.case === undefined;
    const lacks = ["spec", ...whole ? [] : ["case"], "must"].find(key => !isText(run[key]));
    if (lacks) return fault(`no text in "${lacks}"`);
    if (whole && (run.must !== "passes" || run.times !== undefined)) {
      return fault('with no "case" it is a whole spec, whose "must" is "passes", with no "times"');
    }
    const named = [run.sites].flat(), isSite = site => sites.includes(site) && site in ADDRESS;
    if (!named.length || !named.every(isSite)) return fault(`"sites" names ${JSON.stringify(run.sites)}`);
    const missing = SITES.filter(site => sites.includes(site) && !named.includes(site));
    if (whole && missing.length) return fault(`a whole spec needs each site, and "sites" lacks ${missing.join(", ")}`);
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

const indent = line => line.search(/\S/);

/** The last line of the case that starts at `line` (both from 1). The case ends before the next line that is indented
 *  no more than its first. */
function caseEnd(lines, line) {
  const next = lines.findIndex((text, i) => i >= line && text.trim() && indent(text) <= indent(lines[line - 1]));
  return next < 0 ? lines.length : next;
}

/** How many lines of the case that starts at `line` hold `must`. A run comes out right only when it is one. */
const holding = (lines, line, must) =>
  lines.slice(line - 1, caseEnd(lines, line)).filter(text => text.includes(must)).length;

const NAMED = /^([^:]+):(\d+):/; // a `must` that names a line by its file and number
/** A line as such a `must` names it. */
const placeOf = (file, lines, line) => `${basename(file)}:${line}: ${(lines[line - 1] ?? "").trim()}`;

/** The cases of a part of Playwright's JSON report. */
const specsOf = suite => [...suite.specs ?? [], ...(suite.suites ?? []).flatMap(specsOf)];
const plainLines = error => stripVTControlCharacters(error?.message ?? "").split("\n");

/** Whether a run's case did what it must, by Playwright's JSON report, and the words for it. `linesOf` gives a source
 *  file's lines. A failure outside the case (in a beforeEach or a helper) or at one of several lines with the text
 *  proves nothing, so `must` has to name such a line by its file and number. A case that passed its own time limit has
 *  no result, and this throws. */
export function verdict(report, must, linesOf) {
  const specs = report.suites.flatMap(specsOf), [spec] = specs, first = error => plainLines(error)[0];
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
  const inCase = basename(file) === basename(spec.file) && at >= spec.line && at <= caseEnd(lines, spec.line);
  if (!inCase) return [false, `${words} (outside the case)`];
  const times = holding(lines, spec.line, must);
  if (times > 1) return [false, `${words} (${times} lines of the case hold ${JSON.stringify(must)})`];
  return [must !== "passes" && text.includes(must), words];
}

/** The first lines of an error's message, without the source that Playwright puts after them. */
function firstLines(error) {
  const lines = plainLines(error), source = lines.findIndex(line => /^\s*>?\s*\d+ \|/.test(line));
  return lines.slice(0, source < 0 ? undefined : source).filter(line => line.trim()).slice(0, 5);
}

/** Whether each case of a whole spec passed, by Playwright's JSON report and its exit code, the words for it, and the
 *  lines on each red case and each reason of a skip. The exit code counts too: a check of playwright.config.ts can fail
 *  a run whose cases all passed. */
export function specVerdict({ suites, errors = [], stats }, code) {
  const casesIn = (suite, outer) => [
    ...(suite.specs ?? []).flatMap(({ file, line, title, tests }) => tests.map(one =>
      ({ ...one, name: `${one.projectName} ${file}:${line} ${JSON.stringify([...outer, title].join(" "))}` }))),
    ...(suite.suites ?? []).flatMap(inner => casesIn(inner, [...outer, inner.title])),
  ];
  const cases = suites.flatMap(suite => casesIn(suite, [])); // a suite at the top is a file
  const { expected: passed = [], skipped = [], ...others } = Object.groupBy(cases, ({ status }) => status);
  const failed = Object.values(others).flat(), ok = !code && !errors.length && passed.length === cases.length;
  const why = ({ expectedStatus, annotations = [] }) => {
    if (expectedStatus !== "skipped") return "not run after a failure"; // as tests/skip-reporter.ts tells the two apart
    return annotations.find(({ type }) => /^(skip|fixme)$/.test(type))?.description || "the skip gives no reason";
  };
  const lines = [
    ...errors.flatMap(error => ["an error outside the cases", ...firstLines(error).map(line => `  ${line}`)]),
    ...failed.flatMap(({ name, results }) => [`red: ${name}`,
      ...(results.at(-1)?.errors ?? []).slice(0, 1).flatMap(firstLines).map(line => `  ${line}`)]),
    ...[...Map.groupBy(skipped, why)].map(([reason, { length }]) => `skipped, so not tested: ${length}: ${reason}`),
  ];
  const words = `${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped, `
    + `in ${Math.round(stats.duration / 1000)} s`;
  const alone = code && !lines.length ? `, and Playwright ended with exit code ${code}` : "";
  return [ok && cases.length > 0, cases.length ? words + alone : "no case ran", lines];
}

/** A line and the lines around it by the indents, the outermost first. */
function around(lines, line) {
  const found = [lines[line - 1]];
  for (let i = line - 2; i >= 0 && indent(found[0]) > 0; i--) {
    if (lines[i].trim() && indent(lines[i]) < indent(found[0])) found.unshift(lines[i]);
  }
  return found.map(text => text.trim());
}

const TITLE = /^test(?:\.describe)?\((["'`])((?:(?!\1|\\|\$\{).)+)\1, (?:async )?\(/;

/** The cases of a spec whose own title is one plain string. A case is `sure` to run, once, when it is in nothing but
 *  describes with such titles, and no ".only(" is in the spec. */
function casesOf(text) {
  const lines = text.split("\n");
  return lines.flatMap((line, i) => {
    // The case's function can start on the line after the title
    const own = line.trim().startsWith("test(") && `${line.trim()} ${lines[i + 1]?.trim()}`.match(TITLE)?.[2];
    if (!own) return [];
    const before = lines.slice(0, i).join("\n"); // a comment or a string can hold the text of a case
    if (before.lastIndexOf("/*") > before.lastIndexOf("*/") || before.split("`").length % 2 === 0) return [];
    const outer = around(lines, i + 1).slice(0, -1)
      .map(one => one.endsWith("=> {") ? one.match(TITLE)?.[2] : undefined);
    const sure = !outer.includes(undefined) && !text.includes(".only(");
    return { line: i + 1, title: [...outer.filter(Boolean), own].join(" "), sure };
  });
}

/** Whether a line is in a helper and in no case. The first line around it that is no describe has to open a function or
 *  a constant. Anything else there can be a case, whose function can have another name than `test`. A helper can make
 *  cases too, so no line from there on has "test", and none between the two opens a function. */
function inHelper(lines, line) {
  const near = around(lines, line), own = near.slice(near.findIndex(text => !text.startsWith("test.describe(")));
  return /^(export )?(async )?(const|function)\b/.test(own[0]) && !own.some(text => /test\b/i.test(text))
    && !own.slice(1, -1).some(text => /=>|\bfunction\b/.test(text));
}

/** What the text of a run's spec says of its `case` and `must`: a `fault` when the run cannot come out right, or that
 *  the text leaves it `open`. */
function caseFault({ spec, case: words, must }, text) {
  const file = basename(spec), lines = text.split("\n"), what = JSON.stringify(must);
  // As the --grep of runCase reads it: the project, the file and the titles, whatever the capitals
  const holders = casesOf(text).filter(({ title }) =>
    `chromium ${spec} ${title}`.toLowerCase().includes(words.toLowerCase()));
  const sure = holders.filter(one => one.sure), [one] = sure;
  if (sure.length > 1) {
    const named = sure.map(({ line, title }) => `${file}:${line} ${JSON.stringify(title)}`).join(", ");
    return { fault: `${sure.length} titles hold ${JSON.stringify(words)}, and --grep finds each: ${named}` };
  }
  if (must !== "passes" && !NAMED.test(must)) {
    const at = lines.flatMap((line, i) => line.includes(must) ? i + 1 : []);
    const there = at.length
      ? `it is at ${at.map(line => `${file}:${line}`).join(", ")}, and a must like "${file}:${at[0]}:" names one line`
      : `no line of ${file} has it, and a must like "FILE:LINE:" names a line of another file`;
    const count = one && holding(lines, one.line, must), last = one && caseEnd(lines, one.line);
    if (one && count !== 1) {
      return { fault: `${what} stands in ${count} lines of the case (${file}:${one.line}-${last}): ${there}` };
    }
    if (!one && at.length && at.every(line => inHelper(lines, line))) {
      return { fault: `${what} stands in a helper, and in no case: ${there}` };
    }
  }
  return { open: holders.length !== 1 || !one };
}

const SCRIPT = /\.(ts|mjs|js)$/; // what rolldown's parser reads
const lineAt = (text, at) => text.slice(0, at).split("\n").length;

/** The first syntax error of a file's text as "FILE:LINE: words", or undefined. `load` imports a parser, and it throws
 *  when the parser is not there. */
async function syntaxFault(file, text, load) {
  if (file.endsWith(".svelte")) {
    const { parse } = await load("svelte/compiler");
    try { parse(text, { modern: true }); } catch (error) {
      if (!error.start) throw error; // no fault of the text
      return `${file}:${error.start.line}: ${error.message.split("\n")[0]}`;
    }
  } else if (SCRIPT.test(file)) {
    const { parseSync } = await load("rolldown/utils"); // Vite builds with it
    const [error] = parseSync(file, text).errors, at = error?.labels?.[0]?.start;
    if (error) return `${file}:${at === undefined ? "?" : lineAt(text, at)}: ${error.message}`;
  }
}

// The nodes that no failure is at: their parts can fail, not they. (A name that is not declared, or a symbol in a
// template text, is a fault of the spec itself.) A node that is not here can fail
const HARMLESS = new RegExp(`^(${[
  "Program", "TS.*", "(Block|Empty|Expression|Return|If|Try)Statement", "CatchClause", "VariableDeclarat(ion|or)",
  "(ArrowFunction|Function|Object|Array|Conditional|Logical|Unary|Parenthesized)Expression", "Property", "Identifier",
  "Literal", "TemplateLiteral", "TemplateElement",
].join("|")})$`);

/** The matcher that a node of a syntax tree calls, or undefined: its `name`, the function that toPass calls again
 *  (`retried`), whether it is `soft`, and the `own` nodes of `expect(a).not.toBe(b)`: all but `a` and `b`. */
function matcherOf(node) {
  if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression") return undefined;
  let head = node.callee.object;
  while (head.type === "MemberExpression") head = head.object;
  const name = node.callee.property, own = [], words = [];
  for (let part = head.callee; part; part = part.object) words.unshift((part.property ?? part).name);
  if (!/^expect( soft| poll)*$/.test(words.join(" "))) return undefined;
  for (let part = node; part; part = part.callee ?? part.object) own.push(part);
  return { name, own, soft: words.includes("soft"), retried: name.name === "toPass" && head.arguments[0] };
}

/** Where the statement at `line` of a script fails, by the script's syntax tree: the line `at`, and whether the text
 *  makes that `sure`. `at` is undefined for a statement of several lines with no matcher. Playwright 1.63 gives a
 *  failure the place of the innermost call in the tests' own files, which is the called name: `toBe` in
 *  `expect(a).toBe(b)`. So a line that can fail itself is not sure to be wrong: what a poll's callback throws keeps its
 *  own line. toPass takes what its callback throws, but not a soft expect, nor what the callback does not wait for. */
function failingLine(program, text, line) {
  const lines = text.split("\n"), start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
  const end = start + lines[line - 1].length, on = at => at >= start && at <= end;
  const touches = node => node?.start <= end && node.end >= start;
  const matchers = [], own = new Set(); // no own node of a matcher fails but at the matcher's name
  let open = false, whole = true;
  const visit = node => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node?.type !== "string" || !touches(node)) return undefined;
    const matcher = matcherOf(node);
    if (matcher) {
      matcher.own.forEach(part => own.add(part));
      matchers.push(matcher);
    }
    if (/(Statement|Declaration)$/.test(node.type)) whole = on(node.start) && on(node.end);
    const waits = node.type === "AwaitExpression" && matcherOf(node.argument);
    const at = node.type === "CallExpression" ? node.callee.end : (node.property ?? node).start;
    if (!own.has(node) && !waits && !HARMLESS.test(node.type) && on(at)) open = true;
    // `a[b]` fails at its brackets, and a pattern at one of its names or at its value
    if (node.computed && node.object && touches({ start: node.object.end, end: node.end })) open = true;
    if (/Pattern$/.test((node.id ?? node).type)) open = true;
    return Object.values(node).forEach(visit);
  };
  visit(program);
  const last = matchers.at(-1), here = matchers.some(({ name }) => on(name.start));
  const retry = !last?.soft && matchers.find(({ name, retried }) => touches(retried) && !on(name.start));
  if (retry) return { at: lineAt(text, retry.name.start), sure: !here && !open };
  if (here) return { at: line, sure: true };
  if (last) return { at: lineAt(text, last.name.start), sure: !open };
  return whole ? { at: line, sure: true } : { sure: false };
}

/** Looks at the runs before any of them starts, in the files at `commit` with each run's edits. It throws why the table
 *  is refused, with the faults of all runs, and gives the lines about the runs that the text does not settle, and about
 *  the edits that leave a syntax error. `git` runs a Git command in the repository, and `load` imports a parser. */
export async function lookAhead(runs, commit, git, load = name => import(name)) {
  const texts = new Map(), faults = [], open = [], broken = []; // pairs of a run's name and why
  const read = file => {
    if (!texts.has(file)) {
      const { status, stdout } = git("show", `${commit}:${file}`);
      if (status) throw new Error(`no file ${file}`);
      texts.set(file, stdout);
    }
    return texts.get(file);
  };
  let paths;
  const noParser = error => `as a parser does not work here (${error.code ?? error.message})`;
  /** Why the line that `must` names is not there, or is not where its statement fails. It is a `fault`, or what stays
   *  `open`. One right line, in one of the files with the name, is enough. */
  const lineFault = async (must, now) => {
    const [, name, number] = must.match(NAMED), line = Number(number);
    paths ??= git("ls-tree", "-r", "--name-only", "--full-tree", commit).stdout.split("\n");
    const files = paths.filter(file => basename(file) === name)
      .map(file => ({ file, lines: now(file).replace(/\n$/, "").split("\n") }));
    if (!files.length) return { fault: `no file ${name}, which "must" names` };
    const found = files.filter(({ lines }) => line > 0 && line <= lines.length)
      .map(({ file, lines }) => ({ file, place: placeOf(name, lines, line) }));
    if (!found.length) {
      const counts = files.map(({ lines }) => lines.length).join(" or ");
      return { fault: `${name} has ${counts} lines, and "must" names line ${line}` };
    }
    const right = found.filter(({ place }) => place.startsWith(must)), what = JSON.stringify(must);
    if (!right.length) return { fault: `"must" is ${what}, and the line is ${JSON.stringify(found[0].place)}` };
    if (right.some(({ file }) => !SCRIPT.test(file))) return {};
    const fails = [];
    try {
      const { parseSync } = await load("rolldown/utils");
      for (const { file } of right) {
        const { program, errors } = parseSync(file, now(file));
        fails.push(errors.length ? { sure: false } : failingLine(program, now(file), line));
      }
    } catch (error) { return { open: `where the statement of "must" fails, ${noParser(error)}` }; }
    if (fails.some(({ at }) => at === line)) return {};
    const places = fails.flatMap(({ at }) => at ? `${name}:${at}:` : []).join(" or ");
    if (fails.every(({ sure }) => sure)) return { fault: `${what} is in a statement that fails at ${places}` };
    const why = places ? `its statement can fail at ${places}` : "the text does not show where its statement fails";
    return { open: `whether ${what} is right, as ${why}` };
  };
  /** Names each file that parses without the run's edits and not with them. */
  const lookAtSyntax = async (name, files) => {
    try {
      for (const [file, text] of files) {
        const why = await syntaxFault(file, text, load);
        if (why && !await syntaxFault(file, read(file), load)) broken.push([name, why]);
      }
    } catch (error) {
      open.push([name, `the syntax of the edited files, ${noParser(error)}`]);
    }
  };
  for (const run of runs) {
    const { name, must, edits = [] } = run, spec = TESTS + run.spec;
    try {
      const whole = run.case === undefined;
      if (whole && read(spec).includes(PARTNER)) {
        throw new Error(`${run.spec} has cases for the partners' test builds, which only the Tests workflow makes`);
      }
      read(spec);
      const files = edited(edits, read), now = file => files.get(file) ?? read(file);
      const look = whole ? {} : caseFault(run, now(spec)), named = NAMED.test(must) ? await lineFault(must, now) : {};
      for (const why of [named.fault, look.fault]) if (why) faults.push([name, why]);
      const why = `the text of ${run.spec} does not show for sure which one case has the title`;
      if (look.open) open.push([name, why]);
      if (named.open) open.push([name, named.open]);
      await lookAtSyntax(name, files);
    } catch (error) { faults.push([name, error.message]); }
  }
  /** One text for the runs that have the same reason. */
  const tell = (pairs, words) => [...Map.groupBy(pairs, ([, why]) => why)]
    .map(([why, same]) => words(same.map(([name]) => name).join(", "), why));
  if (faults.length) {
    throw new Error(tell(faults, (names, why) => `${names} cannot start at ${commit.slice(0, 8)}: ${why}`).join("; "));
  }
  return [...tell(open, (names, why) => `not checked before the start: ${names}: ${why}`),
    ...tell(broken, (names, why) => `a syntax error by the edit: ${names}: ${why}`)];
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

/** Runs a command to its end and gives its exit code. A time over its minutes throws, and so does a failure, but with
 *  `mayFail`. */
async function step(what, minutes, command, args, { mayFail, ...options }) {
  const child = start(command, args, options);
  let late = false;
  const end = () => { late = true; endAll([[child.pid, child.since]]); child.kill("SIGKILL"); };
  const timer = setTimeout(end, minutes * 60_000);
  const code = await child.over;
  clearTimeout(timer);
  if (late) throw new Error(`timeout: ${what} passed ${minutes} minutes (${options.log})`);
  if (code && !mayFail) throw new Error(`${what} failed (${options.log})`);
  return code;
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
  const tell = (run, [ok, words, lines = []]) => {
    const seconds = Math.round((Date.now() - since) / 1000);
    if (!ok) bad.push(run.name);
    console.log(`flips: ${run.name}: ${ok ? "as it must" : "NOT as it must"}, ${seconds} s: ${words}`);
    for (const line of lines) console.log(`flips: ${run.name}: ${line}`);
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

  /** Runs a run's case, or its whole spec, once. `name` is for its files in the logs' folder. It throws when there is
   *  no result. A whole spec keeps the reporters of playwright.config.ts, whose checks can fail a run. */
  async function runCase(run, env, name) {
    const cwd = join(tree, "apps/hedgeschool"), file = log(`${name}-case`);
    const report = join(out, `${name}-report.json`), whole = run.case === undefined;
    await rm(report, { force: true });
    const playwright = [join(tree, "node_modules/@playwright/test/cli.js"), "test", `tests/${run.spec}`,
      "--project=chromium", "--workers=1", "--retries=0", `--output=${join(out, `${name}-results`)}`,
      ...whole ? ["--project=webkit"] : [`--grep=${RegExp.escape(run.case)}`, "--reporter=list,json"]];
    const own = { ...process.env, ...env, ...whole && { CI: "1" }, PLAYWRIGHT_JSON_OUTPUT_FILE: report };
    const code = await step(whole ? "the spec" : "the case", run.minutes ?? (whole ? 15 : 5), process.execPath,
      playwright, { cwd, env: own, log: file, mayFail: true });
    if (!existsSync(report)) throw new Error(`no report (${file})`);
    const result = JSON.parse(readFileSync(report, "utf8"));
    if (whole) return specVerdict(result, code);
    return verdict(result, run.must,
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
  for (const run of runs) files.set(run, edited(run.edits, file => readFileSync(join(tree, file), "utf8")));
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

/** The runs of a table that --only names, or all when it is left out, and how many are `left` out. It throws the reason
 *  of a refusal. */
export function chosenRuns(all, only) {
  const names = only?.split(","), unknown = names?.find(name => !all.some(run => run.name === name));
  if (unknown !== undefined) throw new Error(`no run has the name "${unknown}"`);
  const runs = all.filter(run => names?.includes(run.name) ?? true);
  return { runs, left: all.length - runs.length };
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
  const { runs: chosen, left } = chosenRuns(await readTable(table, root), values.only);
  const runs = chosen.map(run => ({ ...run, sites: [run.sites].flat(), edits: run.edits ?? [] }));
  const notes = await lookAhead(runs, commit, (...words) => git(root, ...words));
  const out = values.out ? resolve(values.out) : mkdtempSync(join(tmpdir(), "flips-logs-"));
  mkdirSync(out, { recursive: true });
  return { runs, notes, left, root, commit, out, port: Number(values.port ?? 0) };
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
    && !controls.some(control => control.spec === run.spec && [run.case, undefined].includes(control.case)))
    .map(run => run.name);
  const notes = `${bare.length ? `; no control: ${bare.join(", ")}` : ""}${left ? `; ${left} left out by --only` : ""}`;
  console.log(`flips: ${bad.length ? `FAIL (${bad.join(", ")})` : `PASS (${count} of ${count} as they must${notes})`}`);
  return bad.length ? 1 : 0;
}

if (import.meta.main) {
  if (process.argv[2] === "--guard") await guardTree(...process.argv.slice(3));
  else process.exit(await main());
}
