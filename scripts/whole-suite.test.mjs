// Tests of apps/hedgeschool/scripts/whole-suite.mjs, the guard of playwright.config.ts on a call that names no test
// (abscls-dgazn). The first tests judge command lines. The last ones start Playwright itself. No call of theirs can
// start a browser, also with the guard taken out: each leaves out every case (--grep-invert=.) of WebKit's three specs.
// Run: node --test scripts/whole-suite.test.mjs. The calls need the packages of npm ci, but no build and no preview.
// The Documents workflow has no packages, and skips them.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VALUE_OPTIONS, wholeSuiteFault } from "../apps/hedgeschool/scripts/whole-suite.mjs";

const ROOT = join(import.meta.dirname, ".."), SITE = join(ROOT, "apps/hedgeschool");
const CLI = join(ROOT, "node_modules/@playwright/test/cli.js");

/** What the guard says to `playwright test` with the arguments `args`. */
const fault = (args, env = {}) => wholeSuiteFault(["node", "cli.js", "test", ...args], env);

const REFUSED = [
  [], [""], ["  "], ["\t"], ["", " "],
  ["--project=chromium"], ["--project", "chromium"], ["--project=chromium", ""], ["", "--project=chromium"],
  ["--reporter", "list", "--workers", "1", "--output", "out", "-j", "2"], ["--headed"], ["--shard=1/2"],
  ["--grep-invert", "@partner-build"], ["-G", "@partner-build"],
  ["-g", ""], ["--grep="], ["--grep", " "],
  // Playwright takes each filter as a pattern, and an empty one matches every file
  ["", "tests/narrow.spec.ts"], ["tests/narrow.spec.ts", ""],
  // Playwright takes no filter from the arguments after "--"
  ["--", "tests/narrow.spec.ts"], ["--", "-g", "a title"],
];
const ACCEPTED = [
  ["tests/narrow.spec.ts"], ["narrow"], ["tests/layout.spec.ts:415"], ["tests/narrow.spec.ts", "tests/notices.spec.ts"],
  ["--project=chromium", "tests/narrow.spec.ts"], ["tests/narrow.spec.ts", "--project", "chromium"],
  ["--headed", "tests/narrow.spec.ts"], ["--reporter", "list", "tests/narrow.spec.ts"],
  ["-g", "a title"], ["-ga title"], ["--grep", "a title"], ["--grep=a title"], ["--project=chromium", "-g", "a title", ""],
  ["--last-failed"], ["--project=chromium", "--last-failed"], ["--list"], ["--project=chromium", "--list"],
];

test("a call that names no test is refused, in one line that says what to give", () => {
  for (const args of REFUSED) {
    const line = fault(args);
    assert.ok(line, `refused: ${JSON.stringify(args)}`);
    assert.doesNotMatch(line, /\n/);
    for (const word of ["tests/", "-g", "--last-failed", "--list", "HS_WHOLE_SUITE=1"]) assert.ok(line.includes(word), word);
  }
});

test("a call that names a file, a title, the last failures or the list goes on", () => {
  for (const args of ACCEPTED) assert.equal(fault(args), undefined, JSON.stringify(args));
});

test("CI and HS_WHOLE_SUITE=1 let every call through, and an empty CI or another value does not", () => {
  for (const args of REFUSED) {
    assert.equal(fault(args, { CI: "true" }), undefined);
    assert.equal(fault(args, { HS_WHOLE_SUITE: "1" }), undefined);
  }
  for (const env of [{ CI: "" }, { HS_WHOLE_SUITE: "" }, { HS_WHOLE_SUITE: "0" }]) assert.ok(fault([], env));
});

test("only the command `playwright test` is judged: a worker process has no arguments", () => {
  assert.equal(wholeSuiteFault(["node", "workerProcessEntry.js"], {}), undefined);
  assert.equal(wholeSuiteFault(["node", "cli.js", "test-server"], {}), undefined);
});

const skip = !existsSync(join(ROOT, "node_modules")) && "no npm ci here";
// A cache of its own: env-cases.test.mjs, which runs beside this file, must not meet a half-written compiled spec
const cache = mkdtempSync(join(tmpdir(), "whole-suite-"));
after(() => rmSync(cache, { recursive: true, force: true }));

/** Starts `playwright test` with `args`, and `set` as the only variables that the guard reads. */
function playwright(args, set = {}) {
  const { CI, HS_WHOLE_SUITE, ...env } = process.env;
  const run = spawnSync(process.execPath, [CLI, "test", ...args], {
    cwd: SITE, env: { ...env, PWTEST_CACHE_DIR: cache, ...set }, encoding: "utf8", windowsHide: true, timeout: 120_000,
  });
  return { status: run.status, printed: (run.stdout + run.stderr).trim() };
}
const NO_CASE = ["--project=webkit", "--grep-invert=.", "--pass-with-no-tests"];
const FILE = "tests/site-leave.spec.ts";

test("Playwright stops with exit code 1 and the one line", { skip }, () => {
  for (const args of [[], [""], ["  "]])
    assert.deepEqual(playwright([...NO_CASE, ...args]), { status: 1, printed: fault([]) }, JSON.stringify(args));
});

test("Playwright goes on with a filter, with the variable and in CI", { skip }, () => {
  const sites = { CYANOTYPE_BASE_URL: "http://127.0.0.1:1", MISTAK_BASE_URL: "http://127.0.0.1:1" };
  for (const [args, set] of [[[FILE]], [["-g", "a title"]], [[], { HS_WHOLE_SUITE: "1" }], [[], { CI: "1", ...sites }]]) {
    const { status, printed } = playwright([...NO_CASE, ...args], set);
    assert.equal(status, 0, `${JSON.stringify([args, set])}: ${printed}`);
  }
  const { status, printed } = playwright(["--project=webkit", "--list"]);
  assert.equal(status, 0, printed);
  assert.match(printed, /Total: \d+ tests in 3 files/);
});

test("the guard knows each option of Playwright that takes a value", { skip }, () => {
  const { printed } = playwright(["--help"]);
  const options = [...printed.matchAll(/^ +(?:-(\w), )?--([\w-]+) <[^>]+>/gm)].map(([, short, name]) => [name, short]);
  assert.ok(options.length > 10, printed);
  assert.deepEqual(Object.fromEntries(options), Object.fromEntries(
    Object.entries(VALUE_OPTIONS).map(([name, { short }]) => [name, short])));
});
