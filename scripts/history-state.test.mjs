// The history's entries keep the router's state (abscls-xkmk3). SvelteKit's router knows the page of an entry by the
// state that it wrote there. A call such as `history.replaceState(null, "", url)` drops it. Back to that entry from
// another page then changes the address and keeps the other page on the screen. So each such call in the sources of the
// sites and the shared packages (apps/*/src and packages/*/src) gives `history.state` itself or a copy of it
// (`{ ...history.state, … }`), but in the places below. A page that takes a link's game out of its address does it by
// takeHash (packages/site/src/takeHash.ts) or by SvelteKit's own replaceState.
//
// The rule reads the call's text, a comment's too. It sees only a call that names `history`: not a replaceState taken
// out of it first, nor SvelteKit's own, which writes the router's state.
//
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys).
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** A call that gives the history's entry another state than its own, over several lines too. */
const OTHER_STATE = /\bhistory\s*\??\.\s*(?:replace|push)State\s*\((?!\s*(?:\{\s*\.\.\.)?history\.state\b)/g;
const RULE = "the history's entry loses the router's state, and Back to it shows the wrong page: call takeHash "
  + "(packages/site/src/takeHash.ts), or keep history.state (abscls-xkmk3)";

/** The places where the state may go, and why. Each has the files that can hold it. */
const PLACES = [
  // openPage loads the page right after, and the router starts anew on the entry (measured, abscls-xkmk3).
  { why: "a load of the page follows", files: ["packages/site/src/tabPage.svelte.ts"] },
  // The board editors have this fault until abscls-czrte. Take this place out with it. abscls-shfz.18.46 moves the
  // pages' three calls into the review package's one.
  { why: "abscls-czrte", files: ["hedgeschool", "cyanotype", "mistak"].map(site => `apps/${site}/src/routes/editor/+page.svelte`)
    .concat("packages/review/src/editor.svelte.ts") },
];

/** Each line of a file's text where a call that drops the state starts. */
const drops = text => [...text.matchAll(OTHER_STATE)].map(m => text.slice(0, m.index).split("\n").length);

/** The sources of the sites and the packages with such a call: the file, and the call's lines. */
const found = globSync("{apps,packages}/*/src/**/*.{svelte,ts,js}", { cwd: ROOT, withFileTypes: true })
  .filter(entry => entry.isFile()) // a route's folder can have a file's name, such as bookmarklet.js
  .map(entry => join(entry.parentPath, entry.name))
  .map(path => ({ file: relative(ROOT, path).replaceAll("\\", "/"), lines: drops(readFileSync(path, "utf8")) }))
  .filter(({ lines }) => lines.length);

test("no source of the sites and the packages drops the router's state, but in the known places", () => {
  const known = PLACES.flatMap(place => place.files);
  assert.deepEqual(found.flatMap(({ file, lines }) =>
    known.includes(file) ? lines.slice(1).map(line => `${file}:${line}: a second call. ${RULE}`)
      : lines.map(line => `${file}:${line}: ${RULE}`)), []);
});

test("each known place still holds its call: a place that is mended leaves the list", () => {
  const files = found.map(({ file }) => file);
  assert.deepEqual(PLACES.filter(place => !place.files.some(file => files.includes(file))).map(place => place.why), []);
});

test("the rule finds a state that is not the entry's own, and lets a kept state pass", () => {
  assert.deepEqual(drops('a;\nhistory.replaceState(null, "", location.pathname);'), [2]);
  assert.deepEqual(drops('history.pushState({}, "", url); window.history.replaceState(\n  undefined, "", url);'), [1, 1]);
  assert.deepEqual(drops('history?.replaceState(state, "", url); history.replaceState (/* none */ void 0, "", url);'), [1, 1]);
  assert.deepEqual(drops('history.replaceState(history.state, "", url); replaceState("/review", {});'), []);
  assert.deepEqual(drops('history.replaceState(\n  { ...history.state, at: 1 }, "", url);'), []);
});
