import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addedLines, chars, comments, offLevel, overlong, WIDTH } from "./doc-widths.mjs";

const long = (n, word = "a") => Array.from({ length: n }, () => word).join(" ");

test("a line counts characters, not bytes or UTF-16 units", () => {
  assert.equal(chars("−×"), 2);
  assert.equal(chars("𝄞"), 1);
});

test("only an added line over the width is refused", () => {
  const text = [long(61), long(60), "x".repeat(WIDTH), "x".repeat(WIDTH + 1) + " b"].join("\n");
  assert.equal(chars(long(61)), WIDTH + 1);
  assert.deepEqual(overlong(text, new Set([1, 2, 3, 4])), [{ line: 1, chars: 121 }, { line: 4, chars: 123 }]);
  assert.deepEqual(overlong(text, new Set([2, 3])), []);
});

test("a table row, a code block and a long URL may be longer", () => {
  const text = [
    "| " + long(70) + " |",
    "   | " + long(70) + " |",
    "```sh",
    long(70),
    "```",
    "  ~~~",
    long(70),
    "  ~~~",
    "Read [the guide](https://example.com/" + "p".repeat(150) + ").",
    "- " + long(40) + " <https://example.com/" + "p".repeat(150) + ">",
    "See https://example.com/" + "p".repeat(150),
    long(70),
  ].join("\n");
  assert.deepEqual(overlong(text, new Set(text.split("\n").map((_, i) => i + 1))), [{ line: 12, chars: 139 }]);
});

test("the text around a URL still counts", () => {
  const line = long(60) + " [x](https://example.com/" + "p".repeat(150) + ")";
  assert.deepEqual(overlong(line, new Set([1])), [{ line: 1, chars: chars(line) }]);
});

test("a fence closes only with its own mark, at least as long", () => {
  const text = ["````md", "```", long(70), "````", long(70)].join("\n");
  assert.deepEqual(overlong(text, new Set([3, 5])), [{ line: 5, chars: 139 }]);
});

/** The numbers of the lines refused in a code file whose every line is added, or the lines of `added` alone. */
const refusedIn = (path, lines, added = lines.map((_, i) => i + 1)) =>
  overlong(lines.join("\n"), new Set(added), text => comments(text, path)).map(found => found.line);

test("a wide comment is refused in each kind of code file", () => {
  for (const path of ["a.ts", "a.mjs", "a.js", "a.svelte"]) {
    assert.deepEqual(refusedIn(path, ["// " + long(60), "\t// " + long(60), "// " + long(50)]), [1, 2], path);
  }
  for (const path of ["a.ts", "a.mjs", "a.js", "a.svelte", "a.css"]) {
    assert.deepEqual(refusedIn(path, ["/* " + long(60) + " */", "/** " + long(60), " *  " + long(60) + " */"]), [1, 2, 3], path);
  }
  assert.deepEqual(refusedIn("a.svelte", ["<!-- " + long(60) + " -->", "<!-- a", long(61), "-->"]), [1, 3]);
});

test("a mark that is no comment in its kind of file counts for nothing", () => {
  assert.deepEqual(refusedIn("a.css", ["//" + long(60) + " { color: red }"]), []);
  assert.deepEqual(refusedIn("a.ts", ["<!-- " + long(60) + " -->"]), []);
});

test("wide markup, code and a test title pass", () => {
  assert.deepEqual(refusedIn("a.svelte", ["<p class=\"" + long(60) + "\">" + long(20) + "</p>"]), []);
  assert.deepEqual(refusedIn("a.ts", ["const a = [" + long(60, "1,") + "];"]), []);
  assert.deepEqual(refusedIn("a.test.ts", ["test(\"" + long(70) + "\", () => {"]), []);
  assert.deepEqual(refusedIn("a.css", [".a { font-family: " + long(60) + " }"]), []);
});

test("a comment mark in a string, and a comment after code or before it, leave the line code", () => {
  assert.deepEqual(refusedIn("a.ts", [
    "const a = \"// " + long(60) + "\";",
    "const b = \"/* " + long(60) + "\";",
    long(60) + ";",
    "call(" + long(50, "1,") + "); // " + long(20),
    "/* the sizes */ const c = [" + long(60, "1,") + "];",
    "/* one */ /* two */ // " + long(60),
  ]), [6]);
});

test("code after a comment's end counts for nothing, and the next comment counts", () => {
  assert.deepEqual(refusedIn("a.ts", ["/* a", "b */ " + long(61), long(61), "// " + long(60)]), [4]);
});

test("a URL's characters in a comment do not count, the text around it does", () => {
  const url = "https://example.com/" + "p".repeat(150);
  assert.deepEqual(refusedIn("a.ts", ["// See " + url, "// " + long(60) + " " + url]), [2]);
});

test("a line of a block comment counts when the comment's first line is not added", () => {
  const lines = ["/** A comment", " *  " + long(60), long(61) + " */", "const a = 1;"];
  assert.deepEqual(refusedIn("a.ts", lines, [2, 3]), [2, 3]);
  assert.deepEqual(refusedIn("a.ts", lines, [4]), []);
});

test("a generated file's comments pass", () => {
  const wide = "/* " + long(60) + " */";
  assert.deepEqual(refusedIn("a.css", ["/* Written by a.mjs: do not edit. */", wide]), []);
  assert.deepEqual(refusedIn("a.css", ["/* Written by hand. */", wide, "/* do not edit */"]), [2]);
});

test("a diff with no context gives each file's added lines", () => {
  const diff = [
    "diff --git docs/a.md docs/a.md",
    "index 1111111..2222222 100644",
    "--- docs/a.md",
    "+++ docs/a.md",
    "@@ -3,0 +4,2 @@ heading",
    "+one",
    "+two",
    "@@ -10 +12 @@",
    "-old",
    "+new",
    "@@ -20,2 +21,0 @@",
    "-gone",
    "-gone",
    "diff --git README.md README.md",
    "new file mode 100644",
    "--- /dev/null",
    "+++ README.md",
    "@@ -0,0 +1,3 @@",
    "+a",
    "+b",
    "+c",
    "diff --git docs/gone.md docs/gone.md",
    "deleted file mode 100644",
    "--- docs/gone.md",
    "+++ /dev/null",
    "@@ -1 +0,0 @@",
    "-x",
  ].join("\n");
  assert.deepEqual(addedLines(diff), new Map([
    ["docs/a.md", new Map([[4, "one"], [5, "two"], [12, "new"]])],
    ["README.md", new Map([[1, "a"], [2, "b"], [3, "c"]])],
  ]));
});

test("an added line that starts with ++ is no file's header, and a path with a space loses Git's tab", () => {
  const diff = [
    "diff --git docs/a b.md docs/a b.md",
    "index 1111111..2222222 100644",
    "--- docs/a b.md\t",
    "+++ docs/a b.md\t",
    "@@ -1,0 +2,3 @@",
    "+one",
    "+++ two",
    "+--- three",
  ].join("\n");
  assert.deepEqual(addedLines(diff), new Map([["docs/a b.md", new Map([[2, "one"], [3, "++ two"], [4, "--- three"]])]]));
});

test("--staged checks the index, not the working tree, and says nothing when it passes", () => {
  const dir = mkdtempSync(join(tmpdir(), "doc-widths-"));
  const run = () => spawnSync(process.execPath, [fileURLToPath(new URL("./doc-widths.mjs", import.meta.url)), "--staged"],
    { cwd: dir, encoding: "utf8" });
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, "a.md"), long(70) + "\n");
    execFileSync("git", ["add", "a.md"], { cwd: dir });
    const refused = run();
    assert.equal(refused.status, 1);
    assert.match(refused.stdout, /^a\.md:1: 139 characters/m);
    assert.match(refused.stdout, /no commit/);

    writeFileSync(join(dir, "a.md"), long(10) + "\n");
    execFileSync("git", ["add", "a.md"], { cwd: dir });
    writeFileSync(join(dir, "a.md"), long(70) + "\n"); // not staged: the commit does not take it
    const passed = run();
    assert.equal(passed.status, 0);
    assert.equal(passed.stdout, "");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A new Git repository in a temporary folder: `git` runs Git in it, and `run` the check. */
function repository() {
  const dir = mkdtempSync(join(tmpdir(), "doc-widths-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir });
  const run = (args, env = {}) =>
    spawnSync(process.execPath, [fileURLToPath(new URL("./doc-widths.mjs", import.meta.url)), ...args],
      { cwd: dir, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "", ...env } });
  git("init", "-q");
  git("config", "core.hooksPath", "none"); // not the machine's own hooks
  return { dir, git, run };
}

test("a wide comment is refused in the index and in a range, and a moved file's is not", () => {
  const { dir, git, run } = repository();
  const wide = "// " + long(60) + "\n";
  const github = { GITHUB_ACTIONS: "true" };
  try {
    git("config", "diff.renames", "false"); // the check asks for the moves itself
    writeFileSync(join(dir, "old.ts"), wide + "export const a = 1;\n");
    git("add", ".");
    git("commit", "-q", "-m", "old");
    git("mv", "old.ts", "moved.ts");
    assert.deepEqual([run(["--staged"]).status, run(["--staged"]).stdout], [0, ""]);
    git("commit", "-q", "-m", "moved");
    assert.match(run(["HEAD~"]).stdout, /^doc-widths: PASS 0 added lines/);

    writeFileSync(join(dir, "new.ts"), "export const b = 2;\n" + wide);
    git("add", ".");
    for (const env of [{}, github]) {
      const staged = run(["--staged"], env);
      assert.equal(staged.status, 1);
      assert.match(staged.stdout, /^new\.ts:2: 122 characters \(at most 120\) in a comment$/m);
      assert.match(staged.stdout, /no commit\. Wrap the lines at 120/);
    }
    git("commit", "-q", "-m", "new");
    const range = run(["HEAD~"]);
    assert.equal(range.status, 1);
    assert.match(range.stdout, /^new\.ts:2: 122 characters \(at most 120\) in a comment$/m);
    assert.match(range.stdout, /wrap the lines at 120/);

    // On GitHub the range is on dev already: its comment lines are named, and a Markdown line alone refuses it.
    const pushed = run(["HEAD~"], github);
    assert.equal(pushed.status, 0);
    assert.match(pushed.stdout, /^new\.ts:2: 122 characters/m);
    assert.match(pushed.stdout, /doc-widths: PASS 2 added lines/);
    writeFileSync(join(dir, "a.md"), long(70) + "\n");
    git("add", ".");
    git("commit", "-q", "-m", "a document");
    assert.equal(run(["HEAD~"], github).status, 1);
    const both = run(["HEAD~2"], github); // a refusal beside them keeps the note on the comment lines
    assert.equal(both.status, 1);
    assert.match(both.stdout, /wrap the 1 comment lines above in a next commit: they refuse nothing here\ndoc-widths: FAIL 1 /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A decision log with two entries, then the lines given: what offLevel() refuses of these, as [its line, the line to
 *  write]. */
const LOG = ["# The product", "", "### One (2026-10-09)", "", "Text.", "", "### 2026-10-26: two (abscls-ceau)", ""];
const offIn = (lines, log = LOG) =>
  offLevel([...log, ...lines].join("\n"), new Set(lines.map((_, i) => log.length + i + 1)))
    .map(({ line, write }) => [line - log.length, write]);

test("an entry of another level than the log's others is refused, with the line to write", () => {
  assert.deepEqual(offIn(["## Three (2027-01-01)"]), [[1, "### Three (2027-01-01)"]]);
  assert.deepEqual(offIn(["# Three (2027-01-01)"]), [[1, "### Three (2027-01-01)"]]);
  assert.deepEqual(offIn(["#### Three (2027-01-01)"]), [[1, "### Three (2027-01-01)"]]);
  assert.deepEqual(offIn(["## 2027-01-01: three (abscls-ceau)"]), [[1, "### 2027-01-01: three (abscls-ceau)"]]);
  assert.deepEqual(offIn(["## Three (2027-01-01, abscls-ceau)\r"]), [[1, "### Three (2027-01-01, abscls-ceau)"]]);
  assert.deepEqual(offIn(["### Three (2027-01-01)", "", "## Four (2027-01-02)"]), [[3, "### Four (2027-01-02)"]]);
});

test("a heading above the entries' level is refused with no date too: it would end the entry", () => {
  assert.deepEqual(offIn(["## Three"]), [[1, "### Three"]]);
});

test("an entry of the log's level passes, and so does a part of one: a deeper heading with no date", () => {
  assert.deepEqual(offIn(["### Three (2027-01-01)", "", "#### What was measured", "", "##### On Linux"]), []);
  assert.deepEqual(offIn(["### Three"]), []);
});

test("a line that is no heading passes", () => {
  assert.deepEqual(offIn(["#2 of the list (2027-01-01)", "```md", "## Three (2027-01-01)", "```", "    ## a (2027-01-01)"]), []);
});

test("the log's title may change, and a second one is refused", () => {
  const text = LOG.join("\n");
  assert.deepEqual(offLevel(text, new Set([1])), []);
  assert.deepEqual(offLevel("# The site (2027-01-01)\n" + text, new Set([1])), []);
  assert.deepEqual(offLevel("# The site\n" + text, new Set([2])), [{ line: 2, level: 1, own: 3, write: "### The product" }]);
});

test("a log with no entry yet takes its first ones at any level", () => {
  for (const log of [[], ["# The product", ""], ["# Open items", "", "## Topics", ""]]) {
    assert.deepEqual(offIn(["## One (2027-01-01)", "### Two (2027-01-01)"], log), [], log.join("|"));
  }
});

test("one old entry of another level does not set the log's level", () => {
  const log = ["# The product", "## Old (2026-10-09)", ...LOG.slice(2)];
  assert.deepEqual(offIn(["### Three (2027-01-01)", "## Four (2027-01-01)"], log), [[2, "### Four (2027-01-01)"]]);
});

test("the level counts in docs/decisions alone, in the index and in a range, on GitHub too", () => {
  const { dir, git, run } = repository();
  const write = (...more) => {
    for (const path of ["docs/decisions/product.md", "docs/a.md", "games/a/docs/decisions/a.md"]) {
      writeFileSync(join(dir, path), [...LOG, ...more].join("\n") + "\n");
    }
    git("add", ".");
  };
  const said = /^docs\/decisions\/product\.md:9: a heading of level 2, where the file's entries have level 3 \(a part of an entry: a deeper level, and no date\)\. Write: ### Three \(2027-01-01\)$/m;
  try {
    for (const path of ["docs/decisions", "games/a/docs/decisions"]) mkdirSync(join(dir, path), { recursive: true });
    write();
    git("commit", "-q", "-m", "old");

    write("## Three (2027-01-01)");
    const staged = run(["--staged"]);
    assert.equal(staged.status, 1);
    assert.match(staged.stdout, said);
    assert.match(staged.stdout, /^doc-widths: FAIL 1 added headings of another level than their log's entries in the staged/m);
    assert.match(staged.stdout, /no commit\. Write each heading as shown/);
    assert.equal(staged.stdout.match(/a heading of level/g).length, 1);
    git("commit", "-q", "-m", "three");
    for (const env of [{}, { GITHUB_ACTIONS: "true" }]) {
      const range = run(["HEAD~"], env);
      assert.equal(range.status, 1);
      assert.match(range.stdout, said);
    }

    write("## Three (2027-01-01)", "", long(70));
    assert.match(run(["HEAD~"]).stdout, /FAIL 1 added headings/); // the range's end, not the index
    git("commit", "-q", "-m", "a wide line");
    assert.match(run(["HEAD~2"]).stdout, /FAIL 3 added lines over 120 characters and 1 added headings of another level/);

    write("### Three (2027-01-01)");
    const mended = run(["--staged"]);
    assert.deepEqual([mended.status, mended.stdout], [0, ""]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
