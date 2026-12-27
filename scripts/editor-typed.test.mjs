// A browser spec that types in the board editor's field opens the editor with openEditorPage
// (apps/hedgeschool/tests/editor-page.ts). Cyanotype's and Mistak's /editor has the field in the prerendered page,
// empty, and the page's code writes the position there as it starts. A case that types before that can leave both texts
// in the field, and it does so only on a slow machine: it passed all its runs, then failed another branch's
// (abscls-hlmdq).
// It reads the text, not the program, and it knows the field by its id. So it misses a spec that finds the field by its
// label, a key pressed with page.keyboard, and a case that opens the editor by itself in a spec where another uses
// openEditorPage.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const TESTS = join(import.meta.dirname, "..", "apps", "hedgeschool", "tests");
/** The spec that types before the page's code runs, on purpose: it holds the page's scripts. */
const TYPES_EARLY = "editor-typed-early.spec.ts";

const FIELD = String.raw`\.locator\((["'\`])#position-text\1\)`;
/** A name for the field, or a function that gives it. */
const NAMED = new RegExp(String.raw`(\w+)\s*=\s*(?:\([^()]*\)\s*=>\s*)?\w+${FIELD.replace("\\1", "\\2")}\s*[,;)\n]`, "g");
const TYPES = String.raw`\s*\.(?:fill|press|type|pressSequentially|clear)\(`;

/** The lines of a spec's `text` that type in the editor's field, when the spec does not open it with openEditorPage. */
function typedTooEarly(text) {
  const code = withoutComments(text);
  if (/\bopenEditorPage\(/.test(code)) return [];
  const names = [...code.matchAll(NAMED)].map(([, name]) => String.raw`(?<![.\w])${name}(?:\([^()]*\))?`);
  const found = [FIELD, ...names].flatMap(field => [...code.matchAll(new RegExp(field + TYPES, "g"))]);
  return [...new Set(found.map(m => code.slice(0, m.index).split("\n").length))].sort((a, b) => a - b);
}

test("a spec that types in the editor's field without openEditorPage is found, with its lines", () => {
  const field = 'page.locator("#position-text")';
  for (const [lines, text] of [
    // narrow.spec.ts at fd06a27d
    [[2, 3], `    await open(page, s, "/editor");\n    await ${field}.fill(position);\n    await ${field}.press("Enter");`],
    [[3], `const reached = page.getByText("a"), field = ${field};\nawait expect(field).toBeVisible();\nawait field.fill(start);`],
    [[2], `const field = (page: Page) => ${field};\nawait field(page).pressSequentially("x");`],
    [[1], `await ${field}\n  .fill("x");`],
    [[], `await openEditorPage(page, at("/editor"));\nawait ${field}.fill("x");`],
    [[1], `await ${field}.fill("x"); // not with openEditorPage(page)`],
    [[], `const field = ${field};\nawait expect(field).toHaveValue("x");\nawait other.fill("x");`],
    [[], `await expect(${field}).toBeVisible();\nawait page.getByLabel("Moves").fill("x");`],
  ]) assert.deepEqual(typedTooEarly(text), lines, text);
});

test("each spec that types in the editor's field opens the editor with openEditorPage", () => {
  const files = globSync("**/*.ts", { cwd: TESTS }).map(f => f.replaceAll("\\", "/"));
  assert.ok(files.includes(TYPES_EARLY) && files.length > 100, "the browser specs are found");
  const found = files.filter(f => f !== TYPES_EARLY).flatMap(f =>
    typedTooEarly(readFileSync(join(TESTS, f), "utf8")).map(line => `apps/hedgeschool/tests/${f}:${line}`));
  assert.deepEqual(found, [], `${found.join(", ")}: the case can type before the page's code writes the position in the `
    + "field. Open the editor with openEditorPage (apps/hedgeschool/tests/editor-page.ts), which waits for it.");
});
