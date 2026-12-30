// A unit test's position is a whole one (abscls-l05f.51). A cast such as `{ over: true } as Position` hides from the type
// check each field that the case leaves out. A rule that starts to read such a field then throws in the test alone, after
// the type checks passed. So a test of the sites takes its positions from positionAt
// (apps/<site>/src/lib/review/testing/position.ts), and no test file casts to Position, or to ReviewData, which holds a
// game's positions, but in the places below.
//
// The rule reads the text, a comment's too. It does not see a position cast to another type, such as `as never`.
//
// Run: node --test "scripts/*.test.mjs" (npm run check:all does, in its step json-keys).
import { test } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const CAST = /\bas\s+(?:unknown\s+as\s+)?(?:Position|ReviewData)\b/g;
const RULE = "a cast hides the fields that the position lacks: take positionAt (review/testing/position.ts of the site), "
  + "or add a cast that is meant to PLACES in scripts/position-casts.test.mjs (abscls-l05f.51)";

/** The casts that are meant: the file, how many it holds, and why. */
const PLACES = {
  "apps/cyanotype/src/lib/review/annotate.test.ts": { casts: 1, why: "a review with no analysis: its positions are whole" },
  "apps/mistak/src/lib/editor/position.test.ts": { casts: 1, why: "the reader gives a whole position or an error's text" },
};

/** The lines of a file's text where a cast starts. */
const casts = text => [...text.matchAll(CAST)].map(m => text.slice(0, m.index).split("\n").length);

test("no test file casts to a position, but in the known places", () => {
  const found = globSync("{apps,packages}/*/src/**/*.test.ts", { cwd: ROOT }).map(file => file.replaceAll("\\", "/"))
    .map(file => [file, casts(readFileSync(join(ROOT, file), "utf8"))]).filter(([, lines]) => lines.length);
  assert.deepEqual(found.filter(([file, lines]) => lines.length > (PLACES[file]?.casts ?? 0))
    .map(([file, lines]) => `${file}:${lines.join(",")}: ${RULE}`), []);
  const held = Object.fromEntries(found.map(([file, lines]) => [file, lines.length]));
  assert.deepEqual(Object.keys(PLACES).filter(file => held[file] !== PLACES[file].casts), [],
                   "a place that is mended leaves PLACES");
});

test("the rule finds a cast in each of its forms, and lets a checked position pass", () => {
  assert.deepEqual(casts("const p = { over: true } as Position;"), [1]);
  assert.deepEqual(casts("const EMPTY = {};\nconst p = Array(6).fill(EMPTY as unknown as Position);"), [2]);
  assert.deepEqual(casts("const ps = [{}, {}] as Position[];"), [1]);
  assert.deepEqual(casts("const d = {\n  positions: [{ over }],\n} as unknown as\n  ReviewData;"), [3]);
  assert.deepEqual(casts("const p: Position = positionAt({ over: true });"), []);
  assert.deepEqual(casts("const p = { ...start, over: true } satisfies Position;"), []);
  assert.deepEqual(casts('import { positionOf, type Position, type ReviewData } from "./tak.ts";'), []);
  assert.deepEqual(casts("const from = { size: 5 } as PositionInput, move = {} as Played;"), []);
});
