// No unit or script test skips by the operating system. CI runs these tests on Linux alone, so a case that skips there
// runs nowhere in CI, and the coordinators' merge script refuses the run for its skipped test (abscls-x2dd.89). A skip
// for another reason, such as "no npm ci here", is right. The browser specs (apps/hedgeschool/tests) are not in this
// check: CI runs them on Linux and on Windows.
// It reads the text, not the program, so it misses a condition from another file, and a case that an `if` leaves out.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const ROOT = join(import.meta.dirname, "..");
const TESTS = ["scripts/**/*.test.*", "packages/*/src/**/*.test.*", "apps/*/{src,scripts}/**/*.test.*"];

/** A name that takes a value, and the value: to the line's end, a semicolon or the next name that takes one. */
const GIVES = /(\w+)(?:\s*:\s*\w+)?\s*=(?![=>])\s*((?:(?!,\s*\w+\s*=(?![=>]))[^;\n])*)/g;
/** Where a test can skip, with its condition: the option `skip`, a line with a call of `.skip`, an `if` before such a
 *  call, and an `if` at a case's start that returns nothing. */
const SKIPS = [
  /\bskip\s*(?::[^}]*|(?=[,}]))/g,
  /^.*\.skip\b.*$/gm,
  /\bif\s*\(.*\)\s*\{?\s*\w+\.skip\b/g,
  /(?<=\b(?:\w*[tT]est|it)\((?:(?!=>\s*\{)[^])*=>\s*\{\s*)if\s*\(.*\)\s*\{?\s*return\s*(?:[;}]|$)/gm,
];

/** The lines of a test file's `text` that skip by the system: by a read of it, or by a name that is made of one. */
function systemSkips(text) {
  const code = withoutComments(text), names = [];
  const system = part => /process\.platform\b|\bplatform\(\)|\bos\.type\(\)/.test(part)
    || names.some(name => new RegExp(`(?<![.\\w])${name}\\b`).test(part));
  for (const [, name, value] of code.matchAll(GIVES)) if (system(value)) names.push(name);
  const found = SKIPS.flatMap(skip => [...code.matchAll(skip)]).filter(([part]) => system(part));
  return [...new Set(found.map(m => code.slice(0, m.index).split("\n").length))].sort((a, b) => a - b);
}

test("a skip by the system is found, with its line, and another skip is not", () => {
  const windows = 'const ROOT = join(DIR, ".."), WINDOWS = process.platform === "win32";\n';
  for (const [text, ...lines] of [
    // scripts/flips.test.mjs at a9428dfb
    ['const WINDOWS_ONLY = { skip: process.platform !== "win32" };\ntest("ended", WINDOWS_ONLY, async t => {', 1],
    [windows + 'test("a", { skip: !WINDOWS && "Windows only" }, () => {', 2],
    [windows + 'const WHY = WINDOWS ? false : "Windows only";\ndescribe("a", {\n  timeout: 9,\n'
     + '  skip: WHY }, () => {', 5],
    ['const skip = os.platform() === "linux";\ntest("a", { skip }, () => {', 2],
    ['const LINUX: boolean = os.type() === "Linux";\ntest("a", t => {\n  if (LINUX) return t.skip();', 3],
    [windows + 'test("a", t => {\n  if (!WINDOWS) {\n    t.skip("Windows only");', 3],
    [windows + '(WINDOWS ? test : test.skip)("a", () => {', 2],
    ['test("a (b)", async () => {\n  if (platform() !== "win32") return;', 2],
    ['test("a", () => withCache(async dir => {\n  if (process.platform !== "win32") {\n    return;\n  }', 2],
    ['const NO_NPM = { skip: !existsSync(join(ROOT, "node_modules")) && "no npm ci here" };\n'
     + 'test("a", NO_NPM, () => {'],
    [windows + 'test("a", { skip: NEEDS_JSPI }, () => {\n  spawn(NODE, { detached: !WINDOWS });\n'
     + '  if (WINDOWS) wait();'],
    [windows + 'const stop = () => {\n  if (WINDOWS) return;\n};\ntest("a", t => {\n  if (WINDOWS) return other(t);'],
    [windows + '// test("a", { skip: !WINDOWS }, () => {'],
  ]) assert.deepEqual(systemSkips(text), lines, text);
});

test("no unit or script test skips by the system", () => {
  const files = globSync(TESTS, { cwd: ROOT }).map(f => f.replaceAll("\\", "/"))
    .filter(f => f !== "scripts/system-skip.test.mjs"); // its made texts hold such skips
  assert.ok(files.length > 200, "the tests are found");
  const found = files.flatMap(f => systemSkips(readFileSync(join(ROOT, f), "utf8")).map(line => `${f}:${line}`));
  assert.deepEqual(found, [], `${found.join(", ")}: a test skips by the system, and CI runs it on Linux alone. Let the `
    + "case check something on each system, or test the part that differs by a value that the test gives.");
});
