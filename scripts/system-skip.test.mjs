// No unit or script test skips by the operating system. CI runs these tests on Linux alone, so a case that skips there
// runs nowhere in CI, and the coordinators' merge script refuses the run for its skipped test (abscls-x2dd.89). A skip
// for another reason, such as "no npm ci here", is right. The browser specs (apps/hedgeschool/tests) are not in this
// check: CI runs them on Linux and on Windows.
// It reads the text, not the program. So it misses a condition from another file, a case that an `if` leaves out and a
// `return` after a case's start, and it takes data such as { skip: WINDOWS } for a test's option.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const ROOT = join(import.meta.dirname, "..");
const TESTS = ["scripts/**/*.test.*", "packages/*/src/**/*.test.*", "apps/*/{src,scripts}/**/*.test.*"];

const STRING = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g;
/** A name that takes a value, and the value: to a semicolon, a brace or the next name that takes one. */
const ASSIGNED = /(\w+)\s*(?::[\w |]+)?=(?![=>])((?:(?!,\s*\w+\s*=(?![=>]))[^;{])*)/g;
/** A call with what it is given, which is no condition: a skip may ask for a program whose path differs by system. An
 *  `if`, and a call that asks about a value (`includes`, `has`, `test`), are left as they are. */
const CALL = /\b(?!(?:if|includes|has|test)\()(\w+)\((?:[^()]|\([^()]*\))*(?:\)|$)/g;
/** Where a test can skip, with its condition: the option `skip`, `.skip` with its statement and an `if` around it, and
 *  a `return` of nothing by an `if` at a case's start. */
const SKIPS = [
  /\bskip\s*(?::(?:(?!,\s*\w+\s*[:}])[^{};])*|(?=[,}]))/g,
  /\.skip\b(?<=((?:\bif\s*\([^{};]*\)\s*\{)?[^{};]*)\b(?:test|\w+Test|it|describe|t)\.skip)/g,
  /return(?<=(?<![.\w])(?:test|\w+Test|it)\((?:(?!=> \{)[^;])*=> \{\s*if\s*\(([^{};]*)\)\s*(?:\{\s*)?return)\s*[;}]/g,
];

/** The lines of a test file's `text` that skip by the system: by a read of it, or by a name that is made of one. */
function systemSkips(text) {
  const code = withoutComments(text).replace(STRING, '""');
  const reads = [/process\.platform\b|\bplatform\(\)|\bos\.type\(\)/];
  const bySystem = part => reads.some(read => read.test(part.replace(CALL, "$1()")));
  for (const [, name, value] of code.matchAll(ASSIGNED))
    if (bySystem(value)) reads.push(new RegExp(`(?<![.\\w])${name}\\b`));
  const found = SKIPS.flatMap(skip => [...code.matchAll(skip)]).filter(m => bySystem(m.join(" ")));
  return [...new Set(found.map(m => code.slice(0, m.index).split("\n").length))].sort((a, b) => a - b);
}

test("a skip by the system is found, with its line, and another skip or use of the system is not", () => {
  for (const [lines, text] of [
    // scripts/flips.test.mjs at a9428dfb
    [[2], 'const WINDOWS_ONLY = { skip: process.platform !== "win32" };\ntest("ended", WINDOWS_ONLY, async t => {'],
    [[5], 'const WHY: string | false = !WINDOWS && "x";\ndescribe("a", {\n  timeout: 9,\n  skip: WHY }, () => {'],
    [[3], 'const skip = os.platform() === "linux";\ntest("a", { skip }, () => {'],
    [[2], 'test("a", { skip: ["linux", "darwin"].includes(process.platform) }, () => {'],
    [[5], 'const X64 =\n  arch === "x64" &&\n  /^win/.test(process.platform);\ntest("a", { skip: !X64 }, () => {'],
    [[4], 'const LINUX = os.type() === "Linux";\ntest("a", t => {\n  if (LINUX) return t.skip();'],
    [[4], 'test("a", t => {\n  if (!WINDOWS) {\n    return t.skip("Windows only");'],
    [[4], 'const winTest = WINDOWS\n  ? test\n  : test.skip;'],
    [[3], 'test("a (b)", async () => {\n  if (platform() !== "win32") return;'],
    [[6], 'test("a", () => withCache(async dir => {\n  if (\n    !WINDOWS\n  ) {\n    return;\n  }'],
    [[], 'test("a", { skip: !existsSync(DIR) && "no npm ci here" }, () => { // no { skip: WINDOWS }'],
    [[], 'const BASH = WINDOWS ? "a.exe" : "a";\ntest("a", { skip: !existsSync(join(DIR, BASH)) }, () => {'],
    [[], 'const npm = run(WINDOWS ? "npm.cmd" : "npm", { cwd: DIR });\ntest("a", { skip: npm.status !== 0 }, () => {'],
    [[], 'test("a", { skip: NEEDS_JSPI && "not WINDOWS", timeout: WINDOWS ? 9 : 5 }, () => {'],
    [[], 'test("skip: a title", t => { if (!npm) return t.skip(); run(NODE, { detached: !WINDOWS }); });'],
    [[], 'test("a", () => run());\nconst stop = () => {\n  if (WINDOWS) return;'],
    [[], 'test("a", t => {\n  if (/b/.test(DIR)) child.on("exit", () => {\n    if (WINDOWS) return;'],
    [[], 'test("a", t => {\n  if (WINDOWS) return other(t);\n  if (WINDOWS) view.skip();'],
  ]) assert.deepEqual(systemSkips(`const DIR = "a", WINDOWS = process.platform === "win32";\n${text}`), lines, text);
});

test("no unit or script test skips by the system", () => {
  const files = globSync(TESTS, { cwd: ROOT }).map(f => f.replaceAll("\\", "/"));
  assert.ok(files.length > 200, "the tests are found");
  const found = files.flatMap(f => systemSkips(readFileSync(join(ROOT, f), "utf8")).map(line => `${f}:${line}`));
  assert.deepEqual(found, [], `${found.join(", ")}: a test skips by the system, and CI runs it on Linux alone. Let the `
    + "case check something on each system, or give the tested function the system as a value.");
});
