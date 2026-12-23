// An error's text takes the error's colour (docs/decisions/product.md, "An error's text takes the error's colour on the
// three sites"). Two rules, over the sources of the sites and the shared packages (apps/*/src and packages/*/src):
//
// 1. In each .svelte file, an element with role="alert" has the class text-error, on it or on an element in it. The
//    files are read with Svelte's own parser, so a tag over several lines and a class in an expression count. What an
//    element shows through a snippet or a component of its own, the parser does not see: that is an exception.
// 2. text-blunder, the ink of the quality label Blunder, stands only in its places (BLUNDER_PLACES).
//
// A failure names the file, the line and the rule. One alert is outside rule 1, the one that a script makes:
// packages/site/src/loadNotice.ts makes its box before the site's code loads, and gives it its own style.
//
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). Rule 1 needs the packages of
// npm ci. The Documents workflow runs these tests with no npm ci, and skips it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const INSTALLED = existsSync(join(ROOT, "node_modules"));

/** The alerts that are right with no text-error: { file, line: a part of its first line, why: the reason }. */
const ALERT_EXCEPTIONS = [];

/** The places of text-blunder: the file, and a part of the line that holds it. */
const BLUNDER_PLACES = [
  { file: "apps/hedgeschool/src/routes/puzzles/+page.svelte", line: 'change < 0 && "text-blunder"' }, // a score's fall
  { file: "packages/practice/src/PracticeActions.svelte", line: "const DANGER = " }, // Abort and Resign, on hover
  { file: "packages/review/src/review.css", line: "Blunder's ink (text-blunder) also marks" }, // the token's comment
];

const ALERT_RULE = 'an element with role="alert" says that something failed, so it, or an element in it, takes the '
  + "class text-error (docs/decisions/product.md, abscls-8tl1.143)";
const BLUNDER_RULE = "text-blunder is the ink of the quality label Blunder and stands only in its places "
  + "(BLUNDER_PLACES in scripts/error-lines.test.mjs). An error's text takes text-error";

/** The source files under apps/*\/src and packages/*\/src with one of these endings: [path from the root, text]. */
function sources(...endings) {
  return ["apps", "packages"].flatMap(group => readdirSync(join(ROOT, group))
    .map(name => `${group}/${name}/src`)
    .filter(folder => existsSync(join(ROOT, folder)))
    .flatMap(folder => readdirSync(join(ROOT, folder), { recursive: true })
      .map(path => `${folder}/${path.replaceAll("\\", "/")}`)))
    .filter(path => endings.some(ending => path.endsWith(ending)))
    .map(path => [path, readFileSync(join(ROOT, path), "utf8")]);
}

/** Whether a line of a file is one of the places. */
const placed = (places, file, line) => places.some(p => p.file === file && line.includes(p.line));

/** Each node of a syntax tree, the tree itself first. */
function* nodes(tree) {
  if (!tree || typeof tree !== "object") return;
  if (typeof tree.type === "string") yield tree;
  for (const value of Object.values(tree)) yield* nodes(value);
}

/** The words in an attribute's value: its text, and the strings of its expressions. */
const words = attribute => [...nodes(attribute.value)].flatMap(n =>
  n.type === "Text" ? n.data : n.type === "Literal" ? String(n.value)
    : n.type === "TemplateElement" ? n.value.cooked : [])
  .flatMap(text => text.split(/\s+/));

const named = (element, name) => element.attributes?.filter(a => a.type === "Attribute" && a.name === name) ?? [];

/** Rule 1's failures in one .svelte file's text. */
function uncolouredAlerts(parse, file, text) {
  if (!text.includes("alert")) return [];
  return [...nodes(parse(text, { modern: true }).fragment)]
    .filter(element => named(element, "role").some(role => words(role).includes("alert")))
    .filter(alert => ![...nodes(alert)].some(element =>
      named(element, "class").some(c => words(c).includes("text-error"))
      || element.attributes?.some(a => a.type === "ClassDirective" && a.name === "text-error")))
    .map(alert => text.slice(0, alert.start).split("\n").length)
    .filter(number => !placed(ALERT_EXCEPTIONS, file, text.split("\n")[number - 1]))
    .map(number => `${file}:${number}: ${ALERT_RULE}`);
}

/** Rule 2's failures in one file's text. */
const strayBlunders = (file, text) => text.split("\n").flatMap((line, i) =>
  /text-blunder(?![\w-])/.test(line) && !placed(BLUNDER_PLACES, file, line) ? `${file}:${i + 1}: ${BLUNDER_RULE}` : []);

test("each role=\"alert\" of the sites and the packages has text-error", { skip: INSTALLED ? false : "no npm ci here" },
  async () => {
    const { parse } = await import("svelte/compiler");
    const files = sources(".svelte");
    assert.ok(files.some(([, text]) => text.includes('role="alert"')), "the search found the sites' alerts");
    assert.deepEqual(files.flatMap(([file, text]) => uncolouredAlerts(parse, file, text)), []);
  });

test("text-blunder stands only in its places, and each place still holds it", () => {
  const files = sources(".svelte", ".css", ".ts", ".html");
  assert.deepEqual(files.flatMap(([file, text]) => strayBlunders(file, text)), []);
  const lines = new Map(files.map(([file, text]) => [file, text.split("\n")]));
  assert.deepEqual(BLUNDER_PLACES.filter(p =>
    !lines.get(p.file)?.some(line => line.includes(p.line) && line.includes("text-blunder"))), []);
});

test("rule 1 names the line of an alert with no text-error, and takes each way to give it the class",
  { skip: INSTALLED ? false : "no npm ci here" }, async () => {
    const { parse } = await import("svelte/compiler");
    const lines = text => uncolouredAlerts(parse, "a.svelte", text).map(l => l.match(/^a\.svelte:(\d+): /)[1]);
    for (const bad of [
      '<p role="alert">It failed.</p>',
      '<p class="text-sm text-blunder" role="alert">It failed.</p>',
      '<p class="hover:text-error" role="alert">It failed.</p>',
      '<p role={failed ? "alert" : "status"}>It failed.</p>',
      '<p role="alert">It failed.</p><p class="text-error">Another line.</p>',
    ]) assert.deepEqual(lines(`<script lang="ts">\n  let failed: boolean = true;\n</script>\n\n${bad}`), ["5"], bad);
    for (const good of [
      '<p\n  class="text-sm text-error"\n  role="alert">It failed.</p>',
      '<div role="alert"><p class="text-error">It failed.</p><button>Try again</button></div>',
      '<p class={["text-sm", failed && "text-error"]} role="alert">It failed.</p>',
      '<p class="{SMALL} text-error" role="alert">It failed.</p>',
      '<p class:text-error={failed} role="alert">It failed.</p>',
      '<p role="status">It works.</p>',
    ]) assert.deepEqual(lines(good), [], good);
  });

test("rule 2 names the line of a text-blunder outside its places", () => {
  const { file, line } = BLUNDER_PLACES[0];
  assert.deepEqual(strayBlunders(file, `<p>\n${line}\n<p class="text-blunder" role="alert">`),
    [`${file}:3: ${BLUNDER_RULE}`]);
  assert.equal(strayBlunders("apps/mistak/src/new.svelte", line).length, 1, "a place is one file's");
  assert.deepEqual(strayBlunders("apps/mistak/src/new.svelte", "text-blunder-fill"), []);
});
