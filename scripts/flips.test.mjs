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
import { pathToFileURL } from "node:url";
import {
  chosenRuns, edited, endAll, lookAhead, removeTree, specVerdict, tableFault, tally, verdict,
} from "./flips.mjs";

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

test("--only takes the runs that it names, counts the others, and refuses a name that no run has", () => {
  const all = ["one", "two", "three"].map(name => ({ ...RUN, name }));
  assert.deepEqual(chosenRuns(all, "two"), { runs: [all[1]], left: 2 });
  assert.deepEqual(chosenRuns(all, "three,one"), { runs: [all[0], all[2]], left: 1 });
  assert.deepEqual(chosenRuns(all, undefined), { runs: all, left: 0 });
  for (const [only, name] of [["two,other", "other"], ["", ""], ["two,", ""], ["TWO", "TWO"]]) {
    assert.throws(() => chosenRuns(all, only), { message: `no run has the name "${name}"` });
  }
});

test("a table's faults are each refused with their reason", () => {
  const fault = change => tableFault([{ ...RUN, ...change }], ["mistak", "hub2"]);
  assert.equal(fault({}), undefined);
  assert.equal(fault({ edits: undefined, must: "passes", minutes: 1, times: 2 }), undefined);
  assert.match(tableFault({}, []), /not an array/);
  assert.match(tableFault([RUN, { ...RUN, name: "ONE" }], ["mistak"]), /run 2 \(ONE\): another run has its name/);
  assert.match(fault({ name: "a b" }), /its name/);
  assert.match(fault({ name: undefined }), /its name/);
  assert.match(fault({ must: "" }), /no text in "must"/);
  assert.match(fault({ sites: undefined }), /"sites" names undefined/);
  assert.match(fault({ sites: ["mistak", "hub2"] }), /"sites" names \["mistak","hub2"\]/);
  assert.match(fault({ edit: [] }), /"edit" is not a key/);
  assert.match(fault({ minutes: -1 }), /"minutes"/);
  for (const times of [0, 1, -2, 2.5, "5", null, Infinity]) {
    assert.match(fault({ times }), /run 1 \(one\): "times" is not a whole number of 2 or more/, String(times));
  }
  assert.match(fault({ edits: [{ file: "a.ts", text: "", to: "" }] }), /an edit is not/);
  assert.match(fault({ edits: [{ file: "a.ts", text: "x", to: "", afer: "z" }] }), /an edit is not/);
  for (const file of ["../a.ts", "apps/../../a.ts", "/a.ts", "C:/a.ts", "apps\\a.ts"]) {
    assert.match(fault({ edits: [{ file, text: "x", to: "" }] }), /not a path from the root/, file);
  }
});

test("a run with no case is a whole spec: it must pass, once, with each site", () => {
  const whole = { name: "a.spec.ts", sites: ["hedgeschool", "mistak"], spec: "a.spec.ts", must: "passes" };
  const fault = change => tableFault([{ ...whole, ...change }], ["hedgeschool", "mistak", "hub2"]);
  assert.equal(fault({}), undefined);
  assert.equal(fault({ minutes: 30, edits: RUN.edits }), undefined);
  for (const change of [{ must: "toBe(1)" }, { times: 2 }]) {
    assert.match(fault(change), /it is a whole spec, whose "must"/);
  }
  assert.match(fault({ must: undefined }), /no text in "must"/);
  assert.match(fault({ case: "" }), /no text in "case"/);
  assert.match(fault({ case: null }), /no text in "case"/);
  assert.match(fault({ sites: "mistak" }), /a whole spec needs each site, and "sites" lacks hedgeschool$/);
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

// The spec of the made-up reports: a beforeEach, two cases, the second at line 4, and a helper
const SPEC = `test.beforeEach(() => expect(sent).toBe(0));
test('other', () => {
});
test('a game', () => {
  expect(sent).toBe(1);
  expect(kept).toBe(2);
  expect(kept).toBe(2);
});
const sentOnce = () => expect(sent).toBe(1);`;
const reportOf = (...results) => {
  const specs = results.map(result => ({ file: "a.spec.ts", line: 4, tests: [{ results: [result] }] }));
  return { suites: [{ specs: [], suites: [{ specs }] }], errors: [] };
};
const failedAt = (line, file = "/t/a.spec.ts") =>
  ({ status: "failed", errors: [{ message: "\u001b[31mError: no", location: { file, line } }] });

test("the verdict comes from the report's case, its status and the source of its failing line", () => {
  const of = (report, must) => verdict(report, must, () => SPEC.split("\n"));
  const at = (line, must, file) => of(reportOf(failedAt(line, file)), must);
  assert.deepEqual(at(5, "toBe(1)"), [true, "failed at a.spec.ts:5: expect(sent).toBe(1);"]);
  assert.deepEqual(at(5, "toBe(3)"), [false, "failed at a.spec.ts:5: expect(sent).toBe(1);"]);
  assert.equal(at(5, "passes")[0], false);
  // No proof: a line before the case or after it, a helper's line, and one of two equal lines
  assert.deepEqual(at(1, "toBe("),
    [false, "failed at a.spec.ts:1: test.beforeEach(() => expect(sent).toBe(0)); (outside the case)"]);
  assert.match(at(9, "toBe(1)")[1], /outside the case/);
  assert.match(at(5, "toBe(1)", "/t/helper.ts")[1], /^failed at helper\.ts:5: .*outside the case/);
  assert.deepEqual(at(6, "toBe(2)"),
    [false, 'failed at a.spec.ts:6: expect(kept).toBe(2); (2 lines of the case hold "toBe(2)")']);
  // The line's file and number name it
  assert.equal(at(6, "a.spec.ts:6:")[0], true);
  assert.equal(at(7, "a.spec.ts:6:")[0], false);
  assert.equal(at(5, "helper.ts:5: expect(sent)", "/t/helper.ts")[0], true);
  assert.deepEqual(of(reportOf({ status: "passed", errors: [] }), "passes"), [true, "passed"]);
  assert.deepEqual(of(reportOf({ status: "passed", errors: [] }), "toBe(1)"), [false, "passed"]);
  for (const must of ["passes", "toBe(1)"]) {
    assert.throws(() => of(reportOf({ ...failedAt(5), status: "timedOut" }), must), /^Error: timeout of the case$/);
    assert.deepEqual(of(reportOf({ status: "skipped", errors: [] }), must), [false, "skipped"]);
    assert.deepEqual(of(reportOf(), must), [false, "case not found"]);
    const empty = message => of({ suites: [], errors: [{ message }] }, must);
    assert.deepEqual(empty("Error: No tests found"), [false, "case not found"]);
    assert.deepEqual(empty("SyntaxError: x\n at y"), [false, "the spec did not load: SyntaxError: x"]);
    assert.deepEqual(of(reportOf(failedAt(5), failedAt(5)), must), [false, "2 cases have this title"]);
    const lineless = reportOf({ status: "failed", errors: [{ message: "Error: no" }] });
    assert.deepEqual(of(lineless, must), [false, "failed with no line: Error: no"]);
  }
});

// A whole spec's report, in the form that Playwright 1.63 gave for such cases
const skip = description => ({ expectedStatus: "skipped", status: "skipped",
  annotations: [{ type: "skip", description }], results: [{ status: "skipped", errors: [] }] });
const wholeReport = (tests, errors = []) => ({
  errors, stats: { duration: 41_400 },
  suites: [{ title: "a.spec.ts", specs: tests.filter(one => !one.inside).map(specOf),
    suites: [{ title: "phone", specs: tests.filter(one => one.inside).map(specOf) }] }],
});
const PASSED = { projectName: "chromium", expectedStatus: "passed", status: "expected", annotations: [], results: [] };
const specOf = ({ title, line = 4, inside, ...one }) =>
  ({ title, file: "a.spec.ts", line, tests: [{ ...PASSED, ...one }] });
const red = { title: "a link", inside: true, line: 9, status: "unexpected", results: [{ status: "failed", errors: [
  { message: "\u001b[31mError: no\u001b[39m\n\nExpected: 2\nReceived: 1\n\n   8 | {\n>  9 | expect(1).toBe(2);\n" },
  { message: "Error: another" },
] }] };

test("a whole spec passes only when each case passed and Playwright ended well", () => {
  const good = { title: "a game" }, must = { title: "must fail", expectedStatus: "failed" };
  assert.deepEqual(specVerdict(wholeReport([good, must]), 0), [true, "2 passed, 0 failed, 0 skipped, in 41 s", []]);
  // A check of playwright.config.ts failed the run, with no red case
  assert.deepEqual(specVerdict(wholeReport([good]), 1),
    [false, "1 passed, 0 failed, 0 skipped, in 41 s, and Playwright ended with exit code 1", []]);
  assert.deepEqual(specVerdict(wholeReport([]), 0), [false, "no case ran", []]);
  assert.deepEqual(specVerdict(wholeReport([], [{ message: "SyntaxError: x\n at y" }]), 1),
    [false, "no case ran", ["an error outside the cases", "  SyntaxError: x", "   at y"]]);
});

test("a whole spec's red cases are named with their errors' first lines, and its skips with their reasons", () => {
  const slow = { title: "slow", projectName: "webkit", status: "unexpected",
    results: [{ status: "timedOut", errors: [{ message: "\u001b[31mTest timeout of 300ms exceeded.\u001b[39m" }] }] };
  assert.deepEqual(specVerdict(wholeReport([{ title: "a game" }, slow, red]), 1),
    [false, "1 passed, 2 failed, 0 skipped, in 41 s", [
      'red: webkit a.spec.ts:4 "slow"', "  Test timeout of 300ms exceeded.",
      'red: chromium a.spec.ts:9 "phone a link"', "  Error: no", "  Expected: 2", "  Received: 1",
    ]]);
  // A skip is no pass, whatever the exit code. A case after a failed one of its group has no reason of its own
  const after = { title: "two", status: "skipped", results: [{ status: "skipped", errors: [] }] };
  const [ok, words, lines] = specVerdict(wholeReport([{ title: "a game" }, { title: "b", ...skip("no preview") },
    { title: "c", ...skip("no preview") }, { title: "d", ...skip() }, after]), 0);
  assert.deepEqual([ok, words], [false, "1 passed, 0 failed, 4 skipped, in 41 s"]);
  assert.deepEqual(lines, ["2: no preview", "1: the skip gives no reason", "1: not run after a failure"]
    .map(line => `skipped, so not tested: ${line}`));
});

// What is seen of a table before any run. The spec: a helper, a case with two equal lines, a title that begins the next
// one, titles that a loop builds, and one title in each of two branches
const AHEAD = `const helper = () => expect(sent).toBe(1);
test("a game", async () => {
  expect(kept).toBe(2);
  expect(kept).toBe(2);
  expect(left).toBe(3);
});
test.describe("phone", () => {
  test("a link", () => {
    helper();
  });
  test('a link that waits', () => {
    helper();
  });
});
for (const name of NAMES) {
  test(\`\${name}: Back over \${place}\`, () => {
    expect(back).toBe(4);
  });
  test(\`\${name}: the list\`, () => {
    expect(list).toBe(5);
  });
}
if (WIDE) test("a board, wide", () => {
  expect(board).toBe(6);
}); else test("a board", () => {
  expect(board).toBe(6);
});
test(TITLE, () => {
  expect(title).toBe(7);
});
`;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
/** Looks at runs of a.spec.ts, each a change of a control, and gives the notes. `load` can stand in for the parsers. */
async function ahead(changes, files = {}, ...load) {
  const all = { "apps/hedgeschool/tests/a.spec.ts": AHEAD, "apps/mistak/b.ts": "one\ntwo\n", ...files };
  const git = (command, ...args) => {
    if (command === "ls-tree") return { status: 0, stdout: Object.keys(all).join("\n") };
    const text = all[args[0].slice(COMMIT.length + 1)];
    return text === undefined ? { status: 128, stdout: "" } : { status: 0, stdout: text };
  };
  const runs = changes.map((change, i) => ({ ...RUN, name: `r${i + 1}`, edits: [], must: "passes", ...change }));
  return lookAhead(runs, COMMIT, git, ...load);
}
const noErrors = async () => ({ parseSync: () => ({ errors: [], program: {} }) }); // the packages can be missing here
const none = async () => { throw Object.assign(new Error("Cannot find package"), { code: "ERR_MODULE_NOT_FOUND" }); };

test("a must that is not in one line of the case is refused, with the lines that hold it", async () => {
  await assert.rejects(ahead([{ must: "toBe(1)" }]), ({ message }) => {
    assert.match(message, /^r1 cannot start at 01234567: "toBe\(1\)" stands in 0 lines of the case /);
    assert.match(message, /\(a\.spec\.ts:2-5\)/);
    assert.match(message, /it is at a\.spec\.ts:1, .*"a\.spec\.ts:1:"/);
    return true;
  });
  await assert.rejects(ahead([{ must: "toBe(2)" }]),
    /in 2 lines of the case .*it is at a\.spec\.ts:3, a\.spec\.ts:4, .*"a\.spec\.ts:3:"/);
  await assert.rejects(ahead([{ must: "toBe(9)" }]), /in 0 lines of the case .*no line of a\.spec\.ts/);
  assert.deepEqual(await ahead([{ must: "toBe(3)" }]), []);
  // --grep reads no capitals, and the names of the describes too
  assert.deepEqual(await ahead([{ case: "A GAME", must: "toBe(3)" },
    { case: "phone a link that", must: "helper()" }]), []);
});

test("a must with a file and a line is refused when they are not there", async () => {
  const spec = "a.spec.ts:1: const helper";
  assert.deepEqual(await ahead([{ must: "a.spec.ts:1:" }, { must: spec }, { must: "b.ts:2:" }], {}, noErrors), []);
  await assert.rejects(ahead([{ must: "b.ts:3:" }]),
    /r1 cannot start at 01234567: b\.ts has 2 lines, and "must" names line 3$/);
  await assert.rejects(ahead([{ must: "b.ts:0:" }]), /names line 0$/);
  await assert.rejects(ahead([{ must: "c.ts:1:" }]), /no file c\.ts/);
  await assert.rejects(ahead([{ must: "b.ts:2: three" }]), /the line is "b\.ts:2: two"/);
  // One of two files with the name has the line
  assert.deepEqual(await ahead([{ must: "b.ts:3:" }], { "packages/b.ts": "1\n2\n3" }, noErrors), []);
});

test("a case text that two titles hold is refused with both, for a control too", async () => {
  for (const must of ["passes", "helper()", "a.spec.ts:1:"]) {
    await assert.rejects(ahead([{ case: "a link", must }]),
      /2 titles hold "a link".*a\.spec\.ts:8 "phone a link", a\.spec\.ts:11 "phone a link that waits"/);
  }
  // The name of the spec file is in each title that --grep reads
  await assert.rejects(ahead([{ case: "a.spec" }]), /titles hold "a\.spec"/);
  assert.deepEqual(await ahead([{ case: "a link that waits" }]), []);
});

test("a whole spec needs its file alone, and one with cases for the partners' test builds is refused", async () => {
  const whole = { case: undefined }, file = "apps/hedgeschool/tests/a.spec.ts";
  assert.deepEqual(await ahead([whole]), []); // two titles there hold "a link", and one is built when the spec runs
  await assert.rejects(ahead([{ ...whole, spec: "b.spec.ts" }]), /r1 cannot .*no file .*\/tests\/b\.spec\.ts/);
  const partner = { [file]: `import { partnerBuild } from "./partner-build.ts";\n${AHEAD}` };
  await assert.rejects(ahead([whole], partner), /a\.spec\.ts has cases for the partners' test builds, which only/);
  assert.deepEqual(await ahead([{ case: "a game" }], partner), []); // one case of it can still run
});

test("a run's own edits of the spec count", async () => {
  const file = "apps/hedgeschool/tests/a.spec.ts";
  const put = { file, text: "toBe(3);", to: "toBe(3);\n  expect(own).toBe(8);" };
  assert.deepEqual(await ahead([{ must: "toBe(8)", edits: [put] },
    { must: "a.spec.ts:6: expect(own)", edits: [put] }], {}, noErrors), []);
  await assert.rejects(ahead([{ must: "toBe(8)", edits: [put] }, { must: "toBe(8)" }]), /^Error: r2 cannot[^;]*$/);
});

test("what the text of the spec does not settle is not refused, and a line says so", async () => {
  const file = "apps/hedgeschool/tests/a.spec.ts";
  const open = async (change, files) => {
    const notes = await ahead([change], files);
    assert.equal(notes.length, 1, change.case);
    assert.match(notes[0], /^not checked before the start: r1: the text of a\.spec\.ts does not show/);
  };
  const back = { case: "Mistak: Back over a link" };
  for (const change of [
    back, { ...back, must: "toBe(4)" }, // a title that is built when the spec runs
    { ...back, must: "toBe(7)" }, // the line of another case, whose title is not known
    { case: "a board" }, { case: "a board, wide", must: "toBe(6)" }, // one of two branches
    { case: "zzz" },
  ]) await open(change);
  // A plain title in a loop, on a line of its own, in a describe with another title, and in a comment
  const inLoop = 'for (const name of NAMES) {\n  test("a", () => {});\n  test("a b", () => {});\n}\n';
  const below = 'test("a", () => {});\ntest(\n  "a b", () => {});\nfor (const name of NAMES) test("a c", () => {});\n';
  const inDescribe = 'test.describe(NAME, () => {\n  test("a", () => {});\n  test("a b", () => {});\n});\n';
  for (const text of [inLoop, inDescribe]) await open({ case: "a" }, { [file]: text.replaceAll('"a', '"zz') });
  for (const text of [below, 'test("a", () => {});\n/*\ntest("a b", () => {});\n*/\n']) {
    assert.deepEqual(await ahead([{ case: "zz" }], { [file]: text.replaceAll('"a', '"zz') }), []);
  }
  // A title with a tag, and a spec in which one case alone runs
  const tag = 'test("zz", { tag: "@b" }, () => {\n  toBe(1);\n});\ntest(NAME, () => {});\n';
  await open({ case: "zz @b", must: "toBe(1)" }, { [file]: tag });
  const only = 'test("zz", () => {});\ntest.only("zz b", () => {\n  toBe(1);\n});\ntest("zz c", () => {});\n';
  await open({ case: "zz", must: "toBe(1)" }, { [file]: only });
  // The case's function on the line after the title
  assert.deepEqual(await ahead([{ case: "zz", must: "toBe(1)" }],
    { [file]: 'test("zz",\n  async () => {\n    toBe(1);\n  });\n' }), []);
  // The line is in a helper: whichever the case is, the run cannot come out right
  await assert.rejects(ahead([{ ...back, must: "sent" }]), /"sent" stands in a helper, .*: it is at a\.spec\.ts:1, /);
  const kept = "  async function kept() {\n    if (WIDE) {\n      toBe(1);\n    }\n  }\n";
  const inside = `test.describe("phone", () => {\n${kept}  test(NAME, () => kept());\n});\n`;
  await assert.rejects(ahead([{ case: "zz", must: "toBe(1)" }], { [file]: inside }), /in a helper, .*a\.spec\.ts:4, /);
  // Runs with the same reason share its line
  assert.match((await ahead([{ case: "zzz" }, back]))[0], /: r1, r2: /);
});

test("a right run is not refused for a case that the look does not know", async () => {
  // Each of these runs came out right in Playwright 1.63, beside a case whose title is not known
  const body = '("zz", () => {\n  toBe(1);\n});\n', twice = 'test("zz b", () => {});\n';
  for (const text of [
    `phoneTest${body}`, `it${body}`, `(WIDE ? test : test.skip)${body}`, `test.fail.only${body}`, `test<Own>${body}`,
    `test\n  .fail${body}`, `test("a", () => {}); test("zz", () => { toBe(1); });\n`,
    'phone("zz", () => {\n  const check = () => {\n    toBe(1);\n  };\n  check();\n});\n',
    'const both = title => {\n  test(title, () => {\n    toBe(1);\n  });\n};\nboth("zz");\n',
    "function widths() {\n  it(NAME, () => {\n    toBe(1);\n  });\n}\nwidths();\n",
    'shared("zz");\n', // it makes its case in another file, which holds the line
    // The text of a second case, which does not run
    `const A = 1; /*\n${twice}*/\ntest${body}`, `const A = \`\n${twice}\`;\ntest${body}`,
    `test.describe("d", () => {\n\t/*\n\t${twice}\t*/\n\ttest("zz", () => toBe(1));\n});\n`,
    `test.describe("d", () => { if (!WIDE) {\n  ${twice}} });\ntest${body}`,
  ]) {
    const files = { "apps/hedgeschool/tests/a.spec.ts": `${text}test(NAME, () => {\n  toBe(9);\n});\n` };
    await assert.doesNotReject(ahead([{ case: "zz", must: "toBe(1)" }], files), text);
  }
});

// The files of the runs with a syntax error: `torn` has one without an edit too, and no parser reads `css`
const ts = "packages/a.svelte.ts", svelte = "packages/A.svelte", torn = "packages/torn.ts", css = "packages/a.css";
const PARSED = {
  [ts]: '// \u2014 \u{1F600}\nlet a = $state<string>("");\nexport function f(why: string) {\n  if (why) a = why;\n}\n',
  [svelte]: '<script lang="ts">\n  let { a }: { a: string } = $props();\n</script>\n\n{#if a}\n  <p>{a}</p>\n{/if}\n',
  [torn]: "const a = {;\nconst b = 1;\n", [css]: "p { color: red; }\n",
};
const editOf = (file, text, to) => ({ edits: [{ file, text, to }] });
const inTs = editOf(ts, "a = why;", ""), inSvelte = editOf(svelte, "{/if}", ""), inCss = editOf(css, "}", "");

const WITH_PARSERS = { skip: !existsSync(join(import.meta.dirname, "../node_modules")) && "no npm ci here" };

test("an edit that leaves a syntax error is named with its file, and not refused", WITH_PARSERS, async () => {
  const right = [editOf(ts, "a = why;", 'a = "";'), editOf(svelte, "{#if a}", "{#if !a}")];
  const notes = await ahead([inTs, inSvelte, ...right, editOf(torn, "b = 1;", ""), inCss, {},
    { ...inTs, must: "toBe(3)" }], PARSED);
  assert.equal(notes.length, 2, notes.join("\n"));
  assert.match(notes[0], /^a syntax error by the edit: r1, r8: packages\/a\.svelte\.ts:5: \w[^\n]*$/);
  assert.match(notes[1], /^a syntax error by the edit: r2: packages\/A\.svelte:5: \w[^\n]*$/);
});

test("with no packages the look goes on, and one line names the runs whose edits it did not parse", async () => {
  assert.deepEqual(await ahead([inTs, inSvelte, inCss, {}], PARSED, none), ["not checked before the start: "
    + "r1, r2: the syntax of the edited files, as a parser does not work here (ERR_MODULE_NOT_FOUND)"]);
  await assert.rejects(ahead([inTs, { must: "toBe(1)" }], PARSED, none), /^Error: r2 cannot start [^;]*$/);
});

// Statements of several lines. The mark at a line's end is what a must that names it gets: a number is a refusal with
// the line where the statement fails, "ok" passes, "?" is left open, and "?9" is left open with line 9 as the other
// one. The lines are those that Playwright 1.63 gave.
const FORMS = {
  "a value over several lines": `expect( // 3
  kept, // 3
).toBe(1); // ok`,
  "a matcher on a line of its own": `expect(kept) // 3
  .not // 3
  .toBe( // ok
    1, // 3
  ); // 3`,
  "an expected value over several lines": `expect(kept).toEqual({ // ok
  a: 1, // 1
}); // 1`,
  "a poll": `const board = page => // ?
  expect.poll(async () => { // 9
    try { // 9
      const b = await stored(page); // ?9
      return b && { start: 1 }; // 9
    } catch { // 9
      return "\u{1F600}"; // 9
    } // 9
  }, { timeout: 120_000 }).toEqual(board); // ok`,
  "a poll whose callback has a matcher": `await expect.poll(async () => { // 4
  expect(kept).toBe(1); // ok
  return kept; // 4
}).toBe(2); // ok`,
  "a poll whose callback takes a value apart": `await expect.poll(async () => { // 7
  const { // ?7
    a, // ?7
    b, // ?7
  } = kept; // ?7
  return a + // ?7
    b; }).toBe(2); // ok`,
  "toPass": `await expect(async () => { // 10
  await page.click(); // ?10
  expect(kept).toBe(1); // ?10
  expect.soft(kept).toBe(1); // ok
  setTimeout(() => kept(), 5); // ?10
  expect( // 10
    kept, // 10
  ).toBe(1); // ?10
  // 10
}).toPass({ timeout: 1000 }); // ok`,
  "toPass after its callback": `await expect(async () => expect(kept).toBe(1)) // ?2
  .toPass({ timeout: 1000 }); // ok`,
  "a soft one": `expect.soft( // 3
  kept, // 3
).toBe(1); // ok
await expect.soft.poll( // 6
  () => kept, // 6
).toBe(2); // ok`,
  "a value that can throw": `expect( // 5
  await page.title(), // ?5
  kept.title, // ?5
  [...kept], // ?5
).toBe(1); // ok`,
  "a value by its key": `expect(kept[ // ?3
  "key" // ?3
]).toBe(1); // ok`,
  "a chain from the first word": `expect // 4
  .soft(kept) // 4
  .not // 4
  .toBe( // ok
    1, // 4
  ); // 4`,
  "a call of what a call gives": `expect( // 5
  make( // ?5
    kept, // 5
  )(kept), // ?5
).toBe(1); // ok`,
  "two matchers in a callback": `await test.step("a", async () => { // ?
  expect(kept).toBe(1); // ok
  expect(kept) // 4
    .toBe(2); // ok
}); // ?`,
  "a chain of plain calls": `await page // ?
  .getByRole("button") // ?
  .click(); // ?
await page.click(); // ok`,
  "matchers in an array": `await Promise.all([ // ?
  expect(kept).toBe(1), // ok
  expect(kept) // 4
    .toBe(2), // ok
]); // ?`,
};

test("a must inside a statement that fails at another line is refused with that line", WITH_PARSERS, async t => {
  for (const [form, text] of Object.entries(FORMS)) {
    await t.test(form, async () => {
      for (const [i, line] of text.split("\n").entries()) {
        const [, mark] = line.match(/ \/\/ (\S+)$/), must = `forms.ts:${i + 1}:`;
        const got = await ahead([{ must }], { "packages/forms.ts": text }).catch(error => error.message);
        const why = mark === "?" ? "the text does not show where its statement fails"
          : `its statement can fail at forms.ts:${mark.slice(1)}:`;
        const wanted = mark === "ok" ? []
          : mark.startsWith("?") ? [`not checked before the start: r1: whether "${must}" is right, as ${why}`]
          : `r1 cannot start at 01234567: "${must}" is in a statement that fails at forms.ts:${mark}:`;
        assert.deepEqual(got, wanted, line);
      }
    });
  }
});

test("a must inside a statement is read with the run's edits, and with the words after its line", WITH_PARSERS,
  async () => {
    const file = "packages/forms.ts", files = { [file]: "expect(kept).toBe(1);\n" };
    const edits = [{ file, text: ".toBe", to: "\n  .toBe" }];
    assert.deepEqual(await ahead([{ must: "forms.ts:1: expect(kept)" }], files), []);
    await assert.rejects(ahead([{ must: "forms.ts:1: expect(kept)", edits }], files),
      /"forms\.ts:1: expect\(kept\)" is in a statement that fails at forms\.ts:2:$/);
    // Another file with the name has the line as the must says
    assert.deepEqual(await ahead([{ must: "forms.ts:1:", edits }], { ...files, "apps/forms.ts": "kept();\n" }), []);
  });

test("with no packages a must with a file and a line is left open, and one line says so", async () => {
  assert.deepEqual(await ahead([{ must: "b.ts:2:" }, { must: "a.spec.ts:1:" }, {}], {}, none), ["not checked before "
    + 'the start: r1, r2: where the statement of "must" fails, as a parser does not work here (ERR_MODULE_NOT_FOUND)']);
  await assert.rejects(ahead([{ must: "b.ts:3:" }], {}, none), /b\.ts has 2 lines/);
});

test("one refusal names the faults of all runs, on one line", async () => {
  // Runs with the same reason share its words
  await assert.rejects(ahead([{ must: "toBe(1)" }, {}, { must: "toBe(1)" }]), /^Error: r1, r3 cannot start [^;]*$/);
  await assert.rejects(ahead([{ must: "toBe(1)" }, {}, { spec: "b.spec.ts" }, { case: "a link", must: "b.ts:9:" },
    { edits: [{ file: "apps/mistak/b.ts", text: "x\ny", to: "" }] }]), ({ message }) => {
    assert.deepEqual(message.match(/r\d cannot/g), ["r1 cannot", "r3 cannot", "r4 cannot", "r4 cannot", "r5 cannot"]);
    assert.match(message, /no file apps\/hedgeschool\/tests\/b\.spec\.ts/);
    assert.match(message, /b\.ts has 2 lines.*2 titles hold/);
    assert.ok(!message.includes("\n"));
    return true;
  });
});

test("a run with repeats is as it must only when each one is, and its line names the others", () => {
  const good = [true, "failed at a"], passed = [false, "passed"], late = [false, "timeout"];
  assert.deepEqual(tally([good, good, good], 3), [true, "3 of 3: failed at a"]);
  assert.deepEqual(tally([good, passed, good], 3), [false, "2 of 3 did; repeat 2: passed"]);
  assert.deepEqual(tally([passed, good, passed, late], 6),
    [false, "1 of 6 did; repeats 1, 3: passed; repeat 4: timeout; 2 not run"]);
});

const isAlive = pid => { try { return process.kill(pid, 0); } catch { return false; } };

async function until(what, check) {
  for (const end = Date.now() + 120_000; !check(); await sleep(50)) assert.ok(Date.now() < end, what);
}

// Windows gives the id of an ended process to another program, which must stay: there a root's time counts too. On
// Linux the runner gives each step a group of its own, and the group's id goes with it. No case skips on one system: CI
// runs this file on Linux alone, and a skip there stops each merge.
const WINDOWS = process.platform === "win32";
test("a root ends with what it started, on Windows only when they started after the root's own time", async t => {
  const pid = join(folder(t), "pid"), before = Date.now();
  const code = `const { spawn } = require("child_process"), wait = "setInterval(() => {}, 1000)";
    const { pid } = spawn(process.execPath, ["-e", wait], { windowsHide: true });
    require("fs").writeFileSync(process.argv[1], String(pid)); eval(wait);`;
  const options = { stdio: "ignore", detached: !WINDOWS, windowsHide: true }; // as the runner starts a step
  const parent = spawn(process.execPath, ["-e", code, pid], options);
  t.after(() => endAll([[parent.pid, before]]));
  await until("the child never ran", () => existsSync(pid) && readFileSync(pid, "utf8") !== "");
  const child = Number(readFileSync(pid, "utf8"));
  if (WINDOWS) {
    await sleep(20);
    endAll([[parent.pid, Date.now()]]);
  }
  assert.ok(isAlive(parent.pid) && isAlive(child));
  endAll([[parent.pid, before]]);
  await until("the two still run", () => !isAlive(parent.pid) && !isAlive(child));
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
// The third start alone is another one when "third" was built (it passes), "third-hang" (it hangs) or "third-late" (the
// case passes its own time limit, which Playwright reports).
// A whole spec has a case in each of two projects. The one in WebKit is skipped when "skips" was built, and red when
// "broken" was. Playwright's exit code is 1 then, and when "unwatched" was built, where each case passes.
// With the made-up clock no time limit hangs on the machine's speed: the runner's limits read their minutes from the
// file CLOCK, a character for each. A start of the case takes 4 of them, and a hang takes one more every 50 ms.
const VITE = `import { createServer } from "node:http";
const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
createServer((_, answer) => answer.end())
  .listen(port, "127.0.0.1", () => console.log("Local: http://127.0.0.1:" + port + "/"));`;
const MADE_UP_CLOCK = `import { readFileSync } from "node:fs";
const minutes = () => readFileSync(process.env.CLOCK, "utf8").length;
globalThis.setTimeout = (call, ms) => {
  const end = minutes() + ms / 60_000;
  const timer = setInterval(() => { if (minutes() >= end) { clearInterval(timer); call(); } }, 50);
  return timer;
};`;
const PLAYWRIGHT = `import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
let built = readFileSync("../mistak/built.txt", "utf8");
if (built.startsWith("third")) {
  appendFileSync("../mistak/starts.txt", ".");
  const third = { "third": "good", "third-hang": "hang", "third-late": "late" };
  if (readFileSync("../mistak/starts.txt", "utf8") === "...") built = third[built];
}
if (!process.env.MISTAK_BASE_URL) throw new Error("no address");
const take = minutes => { if (process.env.CLOCK) appendFileSync(process.env.CLOCK, ".".repeat(minutes)); };
const whole = !process.argv.some(word => word.startsWith("--grep="));
if (whole !== (process.env.CI === "1")) throw new Error("a whole spec has CI set, and a case does not");
if (whole) {
  if (process.argv.some(word => word.startsWith("--reporter"))) throw new Error("the config's reporters are gone");
  const status = { broken: "unexpected", skips: "skipped" }[built] ?? "expected";
  const errors = status === "unexpected" ? [{ message: "Error: no\\n\\n> 2 | expect(sent)" }] : [];
  const own = { annotations: [], expectedStatus: status === "skipped" ? status : "passed", results: [{ errors }] };
  const tests = [{ ...own, projectName: "chromium", status: "expected" }, { ...own, projectName: "webkit", status }];
  const suites = [{ title: "a.spec.ts", specs: [{ title: "a game", file: "a.spec.ts", line: 1, tests }] }];
  const report = { suites, errors: [], stats: { duration: 2000 } };
  writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify(report));
  process.exitCode = Number(built !== "good");
} else if (built === "hang") setInterval(() => take(1), 50);
else {
  take(4);
  const file = "a.spec.ts", location = { file: resolve("tests", file), line: 2 };
  const errors = built === "good" ? [] : [{ message: "no", location }];
  const result = { status: built === "late" ? "timedOut" : errors.length ? "failed" : "passed", errors };
  const specs = [{ file, line: 1, tests: [{ results: [result] }] }];
  writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_FILE, JSON.stringify({ suites: [{ specs }] }));
}`;

function madeUpRepository(t, { clock = false } = {}) {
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
    ".gitignore": "node_modules\nbuilt.txt\nstarts.txt\n",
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
else { writeFileSync("built.txt", text); writeFileSync("starts.txt", ""); }`,
    "apps/hedgeschool/tests/a.spec.ts": "test('a game', () => {\n  expect(sent).toBe(1);\n});\n",
  });
  git(root, "init", "-q");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "a");
  const env = { ...process.env, TEMP: dir, TMP: dir, TMPDIR: dir }, node = [];
  if (clock) {
    write(dir, { "clock.mjs": MADE_UP_CLOCK, "clock.txt": "" });
    env.CLOCK = join(dir, "clock.txt");
    node.push("--import", pathToFileURL(join(dir, "clock.mjs")).href);
  }
  /** Runs a table in the repository. */
  const flips = (table, ...more) => {
    write(dir, { "table.json": table });
    const args = [...node, RUNNER, join(dir, "table.json"), "--out", join(dir, "out"), ...more];
    const { status, stdout } = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", env });
    return { status, stdout, last: stdout.trim().split("\n").at(-1) };
  };
  return { dir, root, flips };
}

const edit = { file: "apps/mistak/a.txt", text: "good" };
const run = (name, to, must, more) => ({ ...RUN, name, edits: to ? [{ ...edit, to }] : [], must, ...more });

test("the runner builds, serves and judges each run, and removes its worktree and an earlier call's", async t => {
  const { dir, root, flips } = madeUpRepository(t);
  // An earlier call's worktree in the temporary folder, and one that another folder holds, which is not the runner's
  const old = join(dir, "flips-tree-999999999"), other = join(dir, "other/flips-tree-999999999");
  for (const tree of [old, other]) git(root, "worktree", "add", "-q", "--detach", tree);
  const good = [run("fault", "broken", "toBe(1)"), run("control", "", "passes")];
  const pass = flips(good);
  assert.equal(pass.last, "flips: PASS (2 of 2 as they must)", pass.stdout);
  assert.equal(pass.status, 0);
  assert.match(pass.stdout, /^flips: fault: as it must, \d+ s: failed at a\.spec\.ts:2: expect\(sent\)\.toBe\(1\);$/m);
  assert.ok(!existsSync(old) && existsSync(other));
  // A run with an edit is no control
  assert.equal(flips([good[0], run("edited", "good", "passes"), good[1]], "--only", "fault,edited").last,
    "flips: PASS (2 of 2 as they must; no control: fault; 1 left out by --only)");

  const fail = flips([run("no-build", "bad", "toBe(1)"), run("late", "hang", "toBe(1)", { minutes: 0.01 }), ...good],
    "--only", "no-build,late,control");
  assert.equal(fail.last, "flips: FAIL (no-build, late)", fail.stdout);
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, /no-build: NOT as it must, \d+ s: mistak's build failed/);
  assert.match(fail.stdout, /late: NOT as it must, \d+ s: timeout: the case passed 0\.01 minutes/);
  assert.equal(git(root, "worktree", "list").trim().split("\n").length, 2);

  for (const [args, why] of [[["--only", "other"], /no run has the name "other"/],
    [["--commit", "nothing"], /nothing is no commit/], [["--ports", "1"], /ports/]]) {
    const refused = flips(good, ...args);
    assert.match(refused.last, /^flips: refused: /);
    assert.match(refused.last, why);
    assert.equal(refused.status, 2);
  }
});

test("the runner runs a whole spec as the Tests workflow does, and tells its red cases and its skips", t => {
  const { flips } = madeUpRepository(t);
  const whole = (name, to) => ({ ...run(name, to, "passes"), case: undefined });
  const pass = flips([whole("a.spec.ts", ""), run("fault", "broken", "toBe(1)")]);
  assert.equal(pass.last, "flips: PASS (2 of 2 as they must)", pass.stdout); // the whole spec is the case's control
  assert.match(pass.stdout, /^flips: a\.spec\.ts: as it must, \d+ s: 2 passed, 0 failed, 0 skipped, in 2 s$/m);
  const fail = flips([whole("red", "broken"), whole("skips", "skips"), whole("unwatched", "unwatched")]);
  assert.equal(fail.last, "flips: FAIL (red, skips, unwatched)", fail.stdout);
  assert.equal(fail.status, 1);
  assert.match(fail.stdout, new RegExp("^flips: red: NOT as it must, \\d+ s: 1 passed, 1 failed, 0 skipped, in 2 s\n"
    + 'flips: red: red: webkit a\\.spec\\.ts:1 "a game"\nflips: red:   Error: no\n', "m"));
  assert.match(fail.stdout, /^flips: skips: NOT .* 1 skipped, in 2 s\nflips: skips: skipped, so not tested: 1: /m);
  assert.match(fail.stdout, /^flips: unwatched: NOT .*: 2 passed, .* and Playwright ended with exit code 1$/m);
});

test("a table that cannot come out right is refused with no worktree, no install and no build", t => {
  const { dir, root, flips } = madeUpRepository(t);
  write(root, { "apps/hedgeschool/tests/a.spec.ts": `test('a game', () => {
  sentOnce();
  expect(kept).toBe(2);
  expect(kept).toBe(2);
});
const sentOnce = () => expect(sent).toBe(1);
` });
  git(root, "commit", "-qam", "b");
  const twice = run("twice", "", "passes", { edits: [{ ...edit, text: "o", to: "" }] });
  for (const [table, why] of [
    [[run("helper", "broken", "toBe(1)")], /helper cannot start .* in 0 lines of the case .*"a\.spec\.ts:6:"/],
    [[run("equal", "broken", "toBe(2)")], /equal cannot start .* in 2 lines of the case .*"a\.spec\.ts:3:"/],
    [[twice, run("helper", "broken", "toBe(1)")], /twice cannot start .*holds the text 2 times.*; helper cannot start/],
  ]) {
    const refused = flips([...table, run("control", "", "passes")]);
    assert.match(refused.last, /^flips: refused: /, refused.stdout);
    assert.match(refused.last, why);
    assert.equal(refused.status, 2);
    // Each step of a run writes its log there, the worktree's own first
    assert.ok(!existsSync(join(dir, "out")));
    assert.equal(git(root, "worktree", "list").trim().split("\n").length, 1);
  }
});

test("a run's repeats share its build and its limit is of one, and the last line counts runs", t => {
  const { flips } = madeUpRepository(t, { clock: true });
  // Two starts take 8 minutes, and the limit is 5: a limit of the whole run would end the second
  const often = flips([run("fault", "broken", "toBe(1)", { times: 3 }), run("control", "", "passes", { times: 2 })]);
  assert.equal(often.last, "flips: PASS (2 of 2 as they must)", often.stdout);
  assert.match(often.stdout, /^flips: fault: as it must, \d+ s: 3 of 3: failed at a\.spec\.ts:2: expect\(sent\)/m);
  assert.match(often.stdout, /^flips: control: as it must, \d+ s: 2 of 2: passed$/m);
  const now = flips([run("race", "third", "toBe(1)", { times: 4 }),
    run("hangs", "third-hang", "toBe(1)", { times: 5, minutes: 5 }), run("late", "third-late", "toBe(1)", { times: 5 })]);
  assert.equal(now.last, "flips: FAIL (race, hangs, late)", now.stdout);
  assert.match(now.stdout, /^flips: race: NOT as it must, \d+ s: 3 of 4 did; repeat 3: passed$/m);
  assert.match(now.stdout,
    /^flips: hangs: NOT as it must, \d+ s: 2 of 5 did; repeat 3: timeout: .* passed 5 minutes .*; 2 not run$/m);
  assert.match(now.stdout,
    /^flips: late: NOT as it must, \d+ s: 2 of 5 did; repeat 3: timeout of the case; 2 not run$/m);
  const wrong = flips([{ ...run("fault", "", "passes"), times: 1 }]);
  assert.equal(wrong.last, 'flips: refused: run 1 (fault): "times" is not a whole number of 2 or more');
  assert.equal(wrong.status, 2);
});

test("a killed runner leaves no build, which its shell started, and no worktree", async t => {
  const { dir, root } = madeUpRepository(t), pid = join(dir, "pid");
  write(dir, { "table.json": [run("stuck", "stuck", "toBe(1)")] });
  const child = spawn(process.execPath, [RUNNER, join(dir, "table.json"), "--out", join(dir, "out")],
    { cwd: root, env: { ...process.env, STUCK_PID: pid }, stdio: "ignore" });
  t.after(() => child.kill());
  await until("the build never ran", () => existsSync(pid) && readFileSync(pid, "utf8") !== "");
  child.kill("SIGKILL");
  const build = Number(readFileSync(pid, "utf8"));
  await until("the build still runs", () => !isAlive(build));
  // Git fails when it meets the removal of .git/worktrees, so a failed call is "not yet" here. The first call fails for
  // certain: it names a repository that is not there.
  const first = ["--git-dir=none"];
  await until("the worktree stays", () => {
    const args = [...first.splice(0), "worktree", "list"];
    const { status, stdout } = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    return status === 0 && stdout.trim().split("\n").length === 1;
  });
});
