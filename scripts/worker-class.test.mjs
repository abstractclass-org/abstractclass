// The browser tests put no subclass in the place of window.Worker. Its prototype is not Worker's own: a script that
// reads or changes Worker.prototype (onmessage, postMessage) after it then sees the wrong one, and Playwright promises
// no order between two init scripts (abscls-9jobs). A test wraps the worker's requests with answerRequests
// (tests/engine-fault.ts), and counts workers with a Proxy (tests/engine-work.ts). npm run check:all runs this file
// with the other scripts' tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { withoutComments } from "./package-css.mjs";

const TESTS = join(import.meta.dirname, "..", "apps", "hedgeschool", "tests");
/** The files that keep a subclass, each with its reason. */
const KEPT = {
  "cyanotype-import.spec.ts": "it counts each page's new workers, and no other script of its case touches Worker",
  "error-reports.spec.ts": "one worker fails for good, and answerRequests does not tell the workers apart",
  "replay-results.ts": "its worker answers each search from a table, in the place of the engine",
};

/** Whether the source `text` puts a class in the place of Worker. A comment does not count. */
const replacesWorker = text =>
  /\b(?:window|globalThis|self)\s*(?:\.\s*Worker|\[\s*["']Worker["']\s*\])\s*=\s*class\b/.test(withoutComments(text));

test("a class in the place of Worker is found, and a Proxy, a prototype's method and a comment are not", () => {
  for (const text of ["window.Worker = class extends Base {", "globalThis.Worker = class extends Worker {",
                      "window.Worker =\n  class {", 'window["Worker"] = class {',
                      'page.route("**/*.js", hold);\nwindow.Worker = class {\n/* a comment */'])
    assert.ok(replacesWorker(text), text);
  for (const text of ["window.Worker = new Proxy(Worker, {", "Worker.prototype.postMessage = function () {",
                      "// window.Worker = class extends Base {", "/* window.Worker = class { */"])
    assert.ok(!replacesWorker(text), text);
});

test("no browser test puts a subclass in the place of Worker, but the files that keep one by their reason", () => {
  const files = readdirSync(TESTS, { recursive: true, encoding: "utf8" }).filter(f => /\.[cm]?[jt]sx?$/.test(f));
  const found = files.filter(f => replacesWorker(readFileSync(join(TESTS, f), "utf8"))).sort();
  assert.deepEqual(found, Object.keys(KEPT).sort());
});
