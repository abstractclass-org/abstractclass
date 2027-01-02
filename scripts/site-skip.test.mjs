// No browser case skips itself by the site that it runs on. GitHub's Tests refuse each skipped case
// (apps/hedgeschool/tests/skip-reporter.ts), so one such case makes a whole run red with no case failed, and a run on
// one site shows it only as "1 skipped" in a green result (abscls-jxc5.177). A case that a site lacks is not declared
// for that site. A skip for a preview that is not served, or for a build's edition, is right: CI serves each of them.
// It reads the text, not the program, and it knows the site by its usual names (SITE). So it misses a condition that
// comes through a variable, `test.skip(!!skip, skip)`, or a function, an `if` with more before its skip, and a
// `return` at a case's start.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const TESTS = join(import.meta.dirname, "..", "apps", "hedgeschool", "tests");

const STRING = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g;
/** What a call is given first, or an `if` asks: to a comma or a bracket of its own. */
const FIRST = String.raw`((?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|\[[^\[\]]*\]|[^(),\[\]])*)`;
/** Where a case skips, with its condition: the call's own, or that of an `if` right before a call with none. */
const SKIPS = [
  new RegExp(String.raw`\.(?:skip|fixme)\(${FIRST}`, "g"),
  new RegExp(String.raw`\bif\s*\(${FIRST}\)\s*\{?\s*(?:return\s+)?\w+(?:\.\w+(?:\(\))?)*`
    + String.raw`\.(?:skip|fixme)\(\s*(?:true\b|""|\))`, "g"),
];
/** The names that the specs give to the site at hand: site, site.name, s.site, name, key. */
const SITE = String.raw`(?<![\w$.])(?:\w+\??\.)*(?:site(?:\??\.(?:name|key|id))?|name|key)(?![\w$.(\[?])`;
/** A question about the site, with each string as "". */
const ASKED = new RegExp([String.raw`${SITE}\s*[!=]==?\s*(?:""|[\w.]+)`, String.raw`(?:""|[\w.]+)\s*[!=]==?\s*${SITE}`,
  String.raw`[\w.]*(?:\[[^\[\]]*\])?\.includes\(${SITE}\)`].join("|"), "g");

/** Whether a condition can hold by the site alone. `site === "Cyanotype" && !CYANOTYPE` cannot: it asks for a preview
 *  too. */
const bySite = condition => condition.replace(ASKED, "SITE")
  .replace(/!?\(\s*SITE(?:\s*(?:\|\||&&)\s*SITE)*\s*\)/g, "SITE")
  .split("||").some(part => /^\s*!?SITE(?:\s*&&\s*!?SITE)*\s*$/.test(part));

/** The lines of a spec's `text` where a case skips by the site. */
function siteSkips(text) {
  const code = withoutComments(text).replace(STRING, '""');
  const found = SKIPS.flatMap(skip => [...code.matchAll(skip)]).filter(m => bySite(m[1]));
  return [...new Set(found.map(m => code.slice(0, m.index).split("\n").length))].sort((a, b) => a - b);
}

test("a skip by the site is found, with its line", () => {
  for (const [lines, text] of [
    // review-error-lines.spec.ts at 73177b97
    [[2], `test("a", async ({ page }) => {\n`
      + `  test.skip(site.name === "Hedge School", "Hedge School's editor has no such line");`],
    [[1], `test.skip(site.name === "Mistak", "Mistak's move number has no words");`],
    [[1], `test.skip(site === "Mistak");`],
    [[1], `test.fixme(name !== 'Hedge School', "later");`],
    [[1], `test.skip(s.site !== "Cyanotype", "Cyanotype's alone");`],
    [[1], `test.skip(site === CYANOTYPE_SITE, "no script");`],
    [[1], `test.skip("Mistak" === site.name, "no words");`],
    [[1], `test.skip(\n  site.name === "Mistak",\n  "no words",\n);`],
    [[1], `test.skip(site.name === "Mistak" || site.name === "Cyanotype", "Hedge School's alone");`],
    [[1], `test.skip(!(key === "mistak"), "Mistak's alone");`],
    [[1], `test.skip(!MISTAK || site.name === "Mistak", "no words");`],
    [[1], `test.skip(["Mistak", "Cyanotype"].includes(site.name), "Hedge School's alone");`],
    [[1], `if (site.name === "Mistak") test.skip(true, "no words");`],
    [[1], `if (site === "Mistak") {\n  test.skip();\n}`],
    [[1], `if (site.name === "Mistak") test.info().skip();`],
  ]) assert.deepEqual(siteSkips(text), lines, text);
});

test("a skip for a preview or a build, and a case for some sites alone, are right", () => {
  for (const text of [
    // As the specs have them
    `test.skip(!MISTAK, NO_PREVIEW["Mistak"]);`,
    `test.skip(base === undefined, NO_PREVIEW[site]);`,
    `test.skip(!!skip, skip);`,
    `test.skip(s.skip !== "", s.skip);`,
    `test.skip(site === "Cyanotype" && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");`,
    `test.skip(site === CYANOTYPE_SITE && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");`,
    'test.skip(name in PREVIEWS && !PREVIEWS[name], `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);',
    `test.skip(!(await page.getByRole("link", { name: "Early Access" }).count()), "not the early edition");`,
    `test.skip(!manifest?.artifacts?.some((a: { kind: string }) => a.kind === "practice-module"), "no bot");`,
    'test.skip(module.id === `engine-${stored.search}`, "the lock\'s release made the review itself");',
    `test.skip(browserName !== "chromium", "the full store is Chromium's");`,
    `if (site.name !== "Mistak") test("the words beside the count move no button", async ({ page }) => {});`,
    `const skip = await site.skip(page);`,
    // In other forms
    `test.skip(site.base === undefined, "no preview");`,
    `test.skip((site === "Mistak" || site === "Cyanotype") && !PREVIEWS[site], NO_PREVIEW[site]);`,
    `test.skip(!MISTAK, site.name === "Mistak" ? NO_MISTAK : "");`,
    `if (site.name === "Mistak") test.skip(!MISTAK, NO_MISTAK);`,
    `if (site.name === "Mistak") await decline(context);\ntest.skip(!MISTAK, NO_MISTAK);`,
    `// Not test.skip(site.name === "Mistak", "no words")\ntest("a", () => {});`,
  ]) assert.deepEqual(siteSkips(text), [], text);
});

test("no browser spec has a case that skips by the site", () => {
  const files = globSync("**/*.ts", { cwd: TESTS });
  assert.ok(files.length > 100, `${files.length} files read`);
  const found = files.flatMap(file => siteSkips(readFileSync(join(TESTS, file), "utf8"))
    .map(line => `apps/hedgeschool/tests/${file.replaceAll("\\", "/")}:${line}`));
  assert.deepEqual(found, [], "GitHub's Tests refuse a skipped case. Declare the case for its sites alone: "
    + 'if (site.name !== "Mistak") test("...", ...)');
});
