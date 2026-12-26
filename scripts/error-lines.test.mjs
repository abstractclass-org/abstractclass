// An error's text takes the error's colour (docs/decisions/product.md, "An error's text takes the error's colour on the
// three sites"). Two rules, over the sources of the sites and the shared packages (apps/*/src and packages/*/src):
//
// 1. In each .svelte file, an element with role="alert" has the class text-error, on it or on an element in it. A
//    shared class of packages/site/src/site.css that applies text-error counts as it (ERROR_CLASSES). The
//    files are read with Svelte's own parser, so a tag over several lines and a class in an expression count. An alert
//    that shows its text through a snippet or a component takes the class itself: the rule does not look in there.
//    Nor does it know which text is the failure's own: in an alert with other lines, the author gives it the class.
//    An alert that is hidden from sight (the class sr-only) has no colour, so it needs no class.
// 2. The ink of the quality label Blunder stands only in its places (BLUNDER_PLACES): the class text-blunder, and its
//    token read by name, as in text-(--blunder), var(--blunder) and getPropertyValue("--blunder"). Rule 2 does not see
//    a name that code puts together. The review's marks build the token's name from their label, as in var(--{label}).
//    No source file builds the class's name (`text-${label}`), and no CSS file lists the class (@source inline).
//
// A failure names the file, the line and the rule. Rule 1 does not see a role that a spread or a variable gives (no
// file has one), nor an alert that a script makes. There is one, in packages/site/src/loadNotice.ts: its box shows when
// the site's code did not load, has its own style, and keeps its text in the page's colour (--text).
//
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). Rule 1 needs the packages of
// npm ci. The Documents workflow runs these tests with no npm ci, and skips it. With a half or an old npm install it
// fails (installed.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { installFault } from "./installed.mjs";

const ROOT = join(import.meta.dirname, "..");
/** The options of a test that needs Svelte's parser. */
const WITH_SVELTE = { skip: !existsSync(join(ROOT, "node_modules")) && "no npm ci here" };
/** Svelte's own parser, from this checkout's packages. */
async function svelteParse() {
  assert.equal(installFault(), undefined);
  return (await import("svelte/compiler")).parse;
}

/** Blunder's ink: the class, or a read of its token (review.css's --blunder and --color-blunder). */
const INK = /text-blunder(?![\w-])|\(\s*(?:[\w-]+:)?--(?:color-)?blunder(?![\w-])|["'`]--(?:color-)?blunder["'`]/;
/** The places of Blunder's ink: the file, and a part of the line that holds it. */
const BLUNDER_PLACES = [
  { file: "apps/hedgeschool/src/routes/puzzles/+page.svelte", line: 'change < 0 && "text-blunder"' }, // a score's fall
  { file: "packages/practice/src/PracticeActions.svelte", line: "const DANGER = " }, // Abort and Resign, on hover
  { file: "packages/review/src/review.css", line: "Blunder's ink (text-blunder) also marks" }, // the token's comment
  { file: "packages/review/src/review.css", line: "--color-blunder: var(--blunder);" }, // the class's own colour
];

const ALERT_RULE = 'an element with role="alert" says that something failed, so it, or an element in it, takes the '
  + "class text-error, or error-quote where it quotes a text from outside the site (docs/decisions/product.md, "
  + "abscls-8tl1.143). A new shared class of that colour goes into ERROR_CLASSES in scripts/error-lines.test.mjs";
const BLUNDER_RULE = "text-blunder and its token --blunder are the ink of the quality label Blunder and stand only in "
  + "their places (BLUNDER_PLACES in scripts/error-lines.test.mjs). An error's text takes text-error";

/** The classes that give an error's colour: text-error, and the shared classes of site.css that apply it. */
const ERROR_CLASSES = ["text-error", "error-quote"];
/** Whether the CSS text `css` makes the class `name` of one @apply alone, with text-error in it. With anything beside it
 *  the class does not count: a declaration or a nested block can give the line another colour, and this pattern cannot
 *  tell a comment from a rule. */
const appliesError = (css, name) => new RegExp(`^@utility ${name} \\{\\s*@apply ([^;{}]*);\\s*\\}`, "m")
  .exec(css)?.[1].split(/\s+/).includes("text-error") ?? false;

/** The source files under apps/*\/src and packages/*\/src with one of these endings: [path from the root, text]. */
const sources = (...endings) => globSync(endings.map(ending => `{apps,packages}/*/src/**/*${ending}`), { cwd: ROOT })
  .map(path => [path.replaceAll("\\", "/"), readFileSync(join(ROOT, path), "utf8")]);

/** Whether a line of a file is one of the places of Blunder's ink. */
const placed = (file, line) => BLUNDER_PLACES.some(p => p.file === file && line.includes(p.line));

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

/** Whether an element is always hidden from sight: the class sr-only in plain text, not in an expression, and no
 *  not-sr-only, which shows the element at times. */
const hidden = element => named(element, "class").some(c =>
  [c.value].flat().some(part => part.type === "Text" && part.data.split(/\s+/).includes("sr-only"))
  && !words(c).some(word => word.endsWith("not-sr-only")));

/** Rule 1's failures in one .svelte file's text. */
function uncolouredAlerts(parse, file, text) {
  if (!text.includes("alert")) return [];
  return [...nodes(parse(text, { modern: true }).fragment)]
    .filter(element => named(element, "role").some(role => words(role).includes("alert")))
    .filter(alert => !hidden(alert) && ![...nodes(alert)].some(element =>
      named(element, "class").some(c => words(c).some(word => ERROR_CLASSES.includes(word)))
      || element.attributes?.some(a => a.type === "ClassDirective" && ERROR_CLASSES.includes(a.name))))
    .map(alert => `${file}:${text.slice(0, alert.start).split("\n").length}: ${ALERT_RULE}`);
}

/** Rule 2's failures in one file's text. */
const strayBlunders = (file, text) => text.split("\n").flatMap((line, i) =>
  INK.test(line) && !placed(file, line) ? `${file}:${i + 1}: ${BLUNDER_RULE}` : []);

test("each role=\"alert\" of the sites and the packages has text-error", WITH_SVELTE, async () => {
  const parse = await svelteParse();
  const files = sources(".svelte");
  assert.ok(files.some(([, text]) => text.includes('role="alert"')), "the search found the sites' alerts");
  assert.deepEqual(files.flatMap(([file, text]) => uncolouredAlerts(parse, file, text)), []);
});

test("Blunder's ink stands only in its places, and each place still holds it", () => {
  const files = sources(".svelte", ".css", ".ts", ".html");
  assert.deepEqual(files.flatMap(([file, text]) => strayBlunders(file, text)), []);
  const lines = new Map(files.map(([file, text]) => [file, text.split("\n")]));
  assert.deepEqual(BLUNDER_PLACES.filter(p =>
    !lines.get(p.file)?.some(line => line.includes(p.line) && INK.test(line))), []);
});

test("rule 1 names the line of an alert with no text-error, and takes each way to give it the class",
  WITH_SVELTE, async () => {
    const parse = await svelteParse();
    const alertLines = text => uncolouredAlerts(parse, "a.svelte", text).map(l => l.match(/^a\.svelte:(\d+): /)[1]);
    const script = '<script lang="ts">\n  let failed: boolean = true;\n</script>\n\n';
    for (const bad of [
      '<p role="alert">It failed.</p>',
      '<p class="text-sm text-blunder" role="alert">It failed.</p>',
      '<p class="hover:text-error" role="alert">It failed.</p>',
      '<p role={failed ? "alert" : "status"}>It failed.</p>',
      '<p role="alert">It failed.</p><p class="text-error">Another line.</p>',
      '<p class={failed ? "sr-only" : ""} role="alert">It failed.</p>',
      '<p class="sr-only focus:not-sr-only" role="alert">It failed.</p>',
    ]) assert.deepEqual(alertLines(script + bad), ["5"], bad);
    for (const good of [
      '<p\n  class="text-sm text-error"\n  role="alert">It failed.</p>',
      '<div role="alert"><p class="text-error">It failed.</p><button>Try again</button></div>',
      '<p class={["text-sm", failed && "text-error"]} role="alert">It failed.</p>',
      '<p class="{SMALL} text-error" role="alert">It failed.</p>',
      '<p class:text-error={failed} role="alert">It failed.</p>',
      '<p class="mt-1.5 error-quote" role="alert">It failed.</p>',
      '<p class:error-quote={failed} role="alert">It failed.</p>',
      '<p class="sr-only" role="alert">It failed.</p>',
      '<p role="status">It works.</p>',
    ]) assert.deepEqual(alertLines(good), [], good);
  });

test("each shared class of ERROR_CLASSES applies text-error in site.css", () => {
  const css = readFileSync(join(ROOT, "packages/site/src/site.css"), "utf8");
  for (const name of ERROR_CLASSES.slice(1))
    assert.ok(appliesError(css, name), `site.css must make ${name} of one @apply alone, with text-error in it`);
  const counts = body => appliesError(`@utility error-quote {\n  ${body}\n}`, "error-quote");
  assert.ok(counts("@apply text-sm text-error;"));
  for (const other of ["@apply text-ink;", "@apply hover:text-error;", "@apply text-error-2;",
                       "/* @apply text-error; */ @apply text-ink;", "@apply text-ink; &:hover { @apply text-error; }",
                       "@apply text-error; color: var(--muted);"])
    assert.ok(!counts(other), other);
});

test("rule 2 names the line of Blunder's ink outside its places", () => {
  const { file, line } = BLUNDER_PLACES[0];
  assert.deepEqual(strayBlunders(file, `<p>\n${line}\n<p class="text-blunder" role="alert">`),
    [`${file}:3: ${BLUNDER_RULE}`]);
  assert.equal(strayBlunders("apps/mistak/src/new.svelte", line).length, 1, "a place is one file's");
  for (const bad of ['<p class="text-(--blunder)">', '<p class="text-(color:--blunder)">',
                     '<p class="hover:text-[var(--blunder)]/50">', '<p class="text-[color:var(--color-blunder)]">',
                     "  color: var( --blunder, red);", 'style.getPropertyValue("--blunder")'])
    assert.equal(strayBlunders("apps/mistak/src/new.svelte", bad).length, 1, bad);
  for (const good of ["text-blunder-fill", "var(--blunder-fill)", "  --blunder: #c62b2f;", '"--blunder-fill"'])
    assert.deepEqual(strayBlunders("apps/mistak/src/new.svelte", good), [], good);
});
