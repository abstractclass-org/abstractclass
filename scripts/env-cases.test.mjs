// The browser tests define the same cases whatever the environment holds. A case that is not defined does not count as
// skipped, so a green run hides that it never ran (abscls-x2dd.62). A case that cannot run says so with test.skip, or
// throws in CI. The test takes Playwright's list of the cases twice, with none of the variables that the files of
// tests/ read and with each of them set, and compares the two lists.
// It does not see a case that depends on another value of a variable than the one here (1, or an address for a name
// that ends with _URL), on a variable that a file outside tests/ reads, on the system (process.platform) or on a file,
// nor a test.skip that has no reason.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs the packages of
// npm ci, but no browser, no build and no preview. The Documents workflow has none of them, and skips it. With a half
// or an old npm install it fails (installed.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { installFault } from "./installed.mjs";

const ROOT = join(import.meta.dirname, ".."), SITE = join(ROOT, "apps/hedgeschool");
const CLI = join(ROOT, "node_modules/@playwright/test/cli.js");
/** The variables that name files of a person's own, each with its reason. They stay unset in both lists. */
const FILES = {
  HS_TEST_FONTS: "a folder of fonts, which tests/page-log.ts reads as it loads: no case depends on it",
  MISTAK_NAMES_GAME: "a game outside the repository: review-names.spec.ts adds a case for it, which CI cannot have",
};

const texts = readdirSync(join(SITE, "tests")).filter(name => name.endsWith(".ts"))
  .map(name => [name, readFileSync(join(SITE, "tests", name), "utf8")]);
const read = new Set(texts.flatMap(([, text]) => [...text.matchAll(/process\.env(?:\.|\[["'])(\w+)/g)])
  .map(match => match[1]));

/** The cases that Playwright lists with the variables `set` and none of the others that the tests read. */
async function casesWith(set) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !read.has(name)));
  const { stdout } = await promisify(execFile)(process.execPath, [CLI, "test", "--list", "--project=chromium"],
                                              { cwd: SITE, env: { ...env, ...set }, maxBuffer: 2 ** 26 });
  return stdout.split(/\r?\n/).filter(line => line.includes(" › ")).map(line => line.trim());
}

test("no case of the browser tests depends on a variable of the environment",
     { skip: !existsSync(join(ROOT, "node_modules")) && "no npm ci here" }, async () => {
  assert.equal(installFault(), undefined);
  assert.deepEqual(Object.keys(FILES).filter(name => !read.has(name)), [], "FILES names a variable that no test reads");
  assert.deepEqual(texts.filter(([, text]) => /process\.env(?!\.\w|\[["'])/.test(text)).map(([name]) => name), [],
                   "These files read process.env with no variable's name there, so this test cannot set the variable. "
                   + "Write process.env.NAME.");
  const set = Object.fromEntries([...read].filter(name => !(name in FILES))
    .map(name => [name, name.endsWith("_URL") ? "http://127.0.0.1:1" : "1"]));
  // One after the other. Two at once share Playwright's compile cache, and where it is empty, as in CI, one can read a
  // compiled spec before its source map is there: its cases then have the compiled file's line numbers.
  const without = await casesWith({}), all = await casesWith(set);
  assert.ok(without.length > 0, "Playwright lists the cases");
  const only = (some, others) => some.filter(line => !others.includes(line));
  assert.deepEqual({ onlyWithout: only(without, all), onlyWith: only(all, without) }, { onlyWithout: [], onlyWith: [] },
                   "These cases are defined only without, or only with, a variable. Use test.skip with the reason.");
});
