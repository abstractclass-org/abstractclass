// A browser spec that types in the board editor's field opens the editor with openEditorPage, which says why
// (apps/hedgeschool/tests/editor-page.ts). A case that types too early can pass on a fast machine and fail on a slow
// one (abscls-hlmdq).
// It reads the text, not the program, and it knows the field as page.locator("#position-text"), or by a name for that.
// So it misses a field found in another way (by its label, with page.fill, by a `function`), a key pressed with
// page.keyboard, and a case that opens the editor by itself in a spec that names openEditorPage.
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys). It needs no package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const TESTS = join(import.meta.dirname, "..", "apps", "hedgeschool", "tests");
/** The spec that types before the page's code runs, on purpose: it holds the page's scripts. */
const TYPES_EARLY = "editor-typed-early.spec.ts";

const FIELD = String.raw`\.locator\(["'\`]#position-text["'\`]\)`;
/** A call that types: in the field, or in what a name (the match's first group) or its function gives. */
const TYPING = new RegExp(String.raw`(?:${FIELD}|(?<![.\w])(\w+)(?:\([^()]*\))?)`
  + String.raw`\s*\.(?:fill|press|type|pressSequentially|clear)\(`, "g");
/** The value of a name for the field, or for a function that gives it. The name's type can stand before the value. */
const GIVES_FIELD = new RegExp(String.raw`^\s*(?:\w+\s*=\s*)?(?:\([^()]*\)\s*=>\s*)?[\w.]+${FIELD}(?!\s*\.)`);

/** The lines of a spec's `text` that type in the editor's field, when the spec does not take openEditorPage. */
function typedTooEarly(text) {
  const code = withoutComments(text);
  if (/\bopenEditorPage\b/.test(code)) return [];
  // What follows the last place before the use that makes the name, as another function can have the same one: a value,
  // a type (field: Locator), a loop (field of) or a value taken apart ({ field } =)
  const isField = (name, end) => GIVES_FIELD.test(code.slice(0, end)
    .split(new RegExp(String.raw`(?<![.\w])${name}(?:\s*=(?!=)|\s*:(?=\s*[A-Z])|\s+of\b|[^{}]*\}\s*\)?\s*=(?!=))`)).at(-1));
  const found = [...code.matchAll(TYPING)].filter(m => !m[1] || isField(m[1], m.index));
  return [...new Set(found.map(m => code.slice(0, m.index).split("\n").length))];
}

test("a spec that types in the editor's field without openEditorPage is found, with its lines", () => {
  const field = 'page.locator("#position-text")';
  for (const [lines, text] of [
    // narrow.spec.ts at fd06a27d
    [[2, 3], `    await open(page, s, "/editor");\n    await ${field}.fill(position);\n    await ${field}.press("Enter");`],
    [[3], `const reached = page.getByText("a"), field = ${field};\nawait expect(field).toBeVisible();\nawait field.fill(start);`],
    [[2], `const field = (page: Page) => ${field};\nawait field(page).pressSequentially("x");`],
    [[1], `await ${field}\n  .fill("x");`],
    [[2], `const field: Locator = ${field};\nawait field.fill("x");`],
    [[1], `await ${field}.fill("x"); // not with openEditorPage(page)`],
    [[], `import { openEditorPage as openIt } from "./editor-page.ts";\nawait openIt(page, "/editor");\nawait ${field}.fill("x");`],
    // Another function's own name, as in editor-typed-early.spec.ts, and a parameter
    [[], `{ const field = ${field}; }\nconst field = (page: Page) => page.getByLabel("TPS");\nawait field(page).fill("x");`],
    [[], `const field = ${field};\nconst put = (field: Locator) => field.fill("x");\nboxes.map(field => field.clear());`],
    [[], `const field = ${field};\nfor (const field of boxes) await field.fill("3");`],
    [[], `const field = ${field};\nconst { field } = numbers(page);\nawait field.fill("3");`],
    [[2], `const field = ${field}, start = { field: "" };\nawait field.fill("x");`],
    [[], `const copy = ${field}\n  .locator("..").getByRole("button");\nawait copy.press("Enter");`],
  ]) assert.deepEqual(typedTooEarly(text), lines, text);
});

test("each spec that types in the editor's field opens the editor with openEditorPage", () => {
  const files = globSync("**/*.ts", { cwd: TESTS }).map(f => f.replaceAll("\\", "/"));
  assert.ok(files.includes(TYPES_EARLY), "the browser specs are found");
  const found = files.filter(f => f !== TYPES_EARLY).flatMap(f =>
    typedTooEarly(readFileSync(join(TESTS, f), "utf8")).map(line => `apps/hedgeschool/tests/${f}:${line}`));
  assert.deepEqual(found, [], `${found.join(", ")}: the case can type before the page's code writes the position in the `
    + "field. Open the editor with openEditorPage (apps/hedgeschool/tests/editor-page.ts), which waits for it.");
});
