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
  "error-reports.spec.ts": "one worker fails for good, and answerRequests does not tell the workers apart",
  "replay-results.ts": "its worker answers each search from a table, in the place of the engine",
};

/** An assignment to Worker (`=`, `||=`, `&&=` or `??=`), on any object or alone at a statement's start, of anything but
 *  a new Proxy. */
const ASSIGNS =
  /(?:\.\s*Worker|\[\s*["'`]Worker["'`]\s*\]|(?:^|[;{])\s*Worker)\s*(?:\|\||&&|\?\?)?=(?![=>])(?!\s*new\s+Proxy\b)/m;
/** The start of a call of Object's and Reflect's functions that set a property by its name. */
const SETTER = /\b(?:Object|Reflect)\s*\.\s*(?:assign|defineProperty|defineProperties|set)\s*\(/g;
/** Worker as a property's name in the call's arguments: a string, or a key of an object. */
const NAMES_WORKER = /,\s*["'`]Worker["'`]|[{,]\s*(?:Worker|["'`]Worker["'`])\s*[:,}(]/;

/** A name that a call's arguments hand on: an argument alone, or an object's spread (`...made`). */
const HANDED = /(?:,|\.\.\.)\s*([A-Za-z_$][\w$]*)\s*(?=[,)}])/g;

/** The text from `start` to the bracket that closes the one before it: a call's arguments, or an object's body. A
 *  bracket in a string counts too. */
function upToClose(code, start, [open, close] = "()") {
  let depth = 1, end = start;
  for (; end < code.length && depth > 0; end++) depth += code[end] === open ? 1 : code[end] === close ? -1 : 0;
  return code.slice(start, end);
}

/** The text of each object that `code` gives the variable `name` where it declares it, from its `{`. */
const objectsOf = (code, name) =>
  [...code.matchAll(new RegExp(`\\b(?:const|let|var)\\s+${name.replaceAll("$", "\\$")}\\b[^=;]*=\\s*\\{`, "g"))]
    .map(m => `{${upToClose(code, m.index + m[0].length, "{}")}`);

/** Whether the source `text` puts anything but a new Proxy in the place of Worker. A comment does not count. */
function replacesWorker(text) {
  const code = withoutComments(text);
  return ASSIGNS.test(code) || [...code.matchAll(SETTER)].some(m => {
    const given = upToClose(code, m.index + m[0].length);
    return [given, ...[...given.matchAll(HANDED)].flatMap(([, name]) => objectsOf(code, name))]
      .some(text => NAMES_WORKER.test(text));
  });
}

/** What a failure tells the test's author to write. */
const RULE = "a browser test puts no class in the place of Worker, and this check takes only a Proxy that stands in "
  + "the assignment itself. Write window.Worker = new Proxy(Worker, { ... }), as countEngineWork does "
  + "(tests/engine-work.ts), or wrap the worker's requests with answerRequests (tests/engine-fault.ts). A file that "
  + "must keep its class goes into KEPT (scripts/worker-class.test.mjs), with its reason";

test("a class in the place of Worker is found, and a Proxy, a prototype's method and a comment are not", () => {
  for (const text of ["window.Worker = class extends Base {", "globalThis.Worker = class extends Worker {",
                      "window.Worker =\n  class {", 'window["Worker"] = class {', "() => {\n  Worker = class {",
                      'page.route("**/*.js", hold);\nwindow.Worker = class {\n/* a comment */',
                      "const Counted = class extends Worker {};\nwindow.Worker = Counted;",
                      "(window as unknown as { Worker: unknown }).Worker = class extends Base {",
                      "Object.assign(window, { Worker: Counted });", "Object.assign(globalThis, { Worker });",
                      'Object.defineProperty(window, "Worker", { value: Counted });',
                      "Object.defineProperties(self, { Worker: { value: Counted } });",
                      'Reflect.set(window, "Worker", Counted);',
                      "const Counted = new Proxy(Worker, {});\nwindow.Worker = Counted;", // RULE says what to write
                      "Object.assign(window, {\n  fetch: () => { calls++; return answer(); },\n  Worker: Counted\n});",
                      "const made = { Worker: Counted };\nObject.assign(window, made);",
                      "const made: Made = {\n  fetch: { a: 1 }, Worker };\nObject.assign(window, { calls: 0, ...made });",
                      "window.Worker ||= class {", "globalThis.Worker ??= Counted;", "() => {\n  Worker &&= class {"])
    assert.ok(replacesWorker(text), text);
  for (const text of ["window.Worker = new Proxy(Worker, {", "Worker.prototype.postMessage = function () {",
                      "(window as any).Worker = new Proxy(Worker, {", "if (window.Worker === Real) return;",
                      "Worker = new Proxy(Worker, {", "const worker: Worker = made;",
                      'Object.defineProperty(Worker.prototype, "onmessage", { ...d });',
                      "Object.assign(window, { calls: 0 });\nconst made = { Worker: 1 };",
                      "const made = { calls: 0 }, other = { Worker: 1 };\nObject.assign(window, made);",
                      "window.Worker ||= new Proxy(Worker, {", "const ready = window.Worker || made;",
                      "// window.Worker = class extends Base {", "/* window.Worker = class { */"])
    assert.ok(!replacesWorker(text), text);
});

test("no browser test puts anything but a Proxy in the place of Worker, but the files that keep a class", () => {
  const files = readdirSync(TESTS, { recursive: true, encoding: "utf8" }).filter(f => /\.[cm]?[jt]sx?$/.test(f));
  const found = files.filter(f => replacesWorker(readFileSync(join(TESTS, f), "utf8")));
  const others = found.filter(f => !(f in KEPT));
  assert.deepEqual(others, [], `${others.join(", ")}: ${RULE}`);
  assert.deepEqual(Object.keys(KEPT).filter(f => !found.includes(f)), [], "a file in KEPT keeps no class: take it out");
});
