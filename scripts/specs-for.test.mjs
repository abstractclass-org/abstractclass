// The script that names the browser specs which a branch can touch (specs-for.mjs), on made-up repositories of two
// commits: the pages before the change and after it. The script needs Svelte's parser, one of npm ci's packages. The
// Documents workflow runs these tests with no npm ci, and skips them. With a half or an old npm install they fail
// (installed.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installFault } from "./installed.mjs";
import { gitEnv } from "./package-css.mjs";

const FAULT = installFault();
/** The options of a test that needs Svelte's parser. */
const WITH_SVELTE = { skip: !existsSync(join(import.meta.dirname, "../node_modules")) && "no npm ci here" };
// Not a static import: with no npm ci it ends this file before a test can skip.
const { MANY, specsOf } = FAULT ? {} : await import("./specs-for.mjs");

const TESTS = "apps/hedgeschool/tests/";

/** A repository whose first commit holds the files `before`, and its second one the files `change` over them (null: a
 *  deleted file). */
function repository(t, before, change) {
  assert.equal(FAULT, undefined);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "specs-for-test-")));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const git = (...args) => {
    const { status, stderr } = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com",
      "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args],
    { cwd: root, env: gitEnv(), encoding: "utf8" });
    assert.equal(status, 0, stderr);
  };
  git("init", "-q");
  for (const files of [{ "apps/readme.txt": "", "packages/readme.txt": "", ...before }, change]) {
    for (const [file, text] of Object.entries(files)) {
      if (text === null) { rmSync(join(root, file)); continue; }
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    }
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "c");
  }
  return root;
}
/** What the script finds for the change: { specs: name -> ["LINE: why"], notes }. */
function found(t, before, change) {
  const { specs, notes } = specsOf(repository(t, before, change), "HEAD~1");
  return { specs: Object.fromEntries([...specs].map(([s, all]) => [s, all.map(r => `${r.line}: ${r.why}`)])), notes };
}

const INTRO = "packages/review/src/SharedIntro.svelte";
const intro = line => `<script lang="ts">
  let { players, moves } = $props();
</script>

<h1 class="text-2xl font-bold">A shared review</h1>
${line}
<p>The link carries the game.</p>
`;

test("a line break in a page's text names the spec that reads the heading above it (abscls-vckbo)", WITH_SVELTE, t => {
  const { specs } = found(t, {
    [INTRO]: intro("<p><strong>{players.blue} against {players.red}</strong>, {moves} edges.</p>"),
    [`${TESTS}arrival-address.spec.ts`]: 'import { test } from "./page-log.ts";\n' +
      "const shows = moves => new RegExp(`A shared review.*, ${moves} \\\\p{L}+\\\\.`, \"su\");\n",
    [`${TESTS}other.spec.ts`]: 'const other = "Another page";\n',
  }, { [INTRO]: intro('<p><strong class="x">{players.blue} against {players.red}</strong>,\n  {moves} edges.</p>') });
  assert.deepEqual(specs, { "tests/arrival-address.spec.ts": [`2: "A shared review" of ${INTRO}:5`] });
});

test("a selector's value is a text, and so is the start of a longer one (abscls-shfz.18.52)", WITH_SVELTE, t => {
  const bar = more => `<ShareBar ${more}title="Win chance from the engine's search" />\n`;
  const { specs } = found(t, {
    "packages/review/src/ReviewView.svelte": bar(""),
    [`${TESTS}layout.spec.ts`]: `const bar = 'div[title^="Win chance"]:not([role])';\n`,
  }, { "packages/review/src/ReviewView.svelte": bar("short={parts} ") });
  assert.deepEqual(specs, { "tests/layout.spec.ts": ['1: "Win chance" of packages/review/src/ReviewView.svelte:1'] });
});

test("a text or a word that goes away, a text of a module and a data- attribute each name their spec",
     WITH_SVELTE, t => {
  const { specs } = found(t, {
    "packages/review/src/A.svelte": "<p>Nothing to show yet</p>\n",
    "packages/review/src/words.ts": 'export const FULL = "The store is full";\n',
    "packages/review/src/C.svelte": "<div>one</div>\n",
    [`${TESTS}a.spec.ts`]: 'page.getByText("Nothing to show yet");\n',
    [`${TESTS}b.spec.ts`]: 'page.getByText("The store is full");\n',
    [`${TESTS}c.spec.ts`]: 'page.locator("[data-learn]");\n',
    "packages/practice/src/D.svelte": '<button>{resigns ? "Resign" : "Abort"}</button>\n',
    [`${TESTS}d.spec.ts`]: 'page.getByRole("button", { name: "Resign", exact: true });\n',
  }, {
    "packages/review/src/A.svelte": null,
    "packages/review/src/words.ts": 'export const FULL = "The store has no room";\n',
    "packages/review/src/C.svelte": "<div data-learn={step}>one</div>\n",
    "packages/practice/src/D.svelte": '<button>{resigns ? "Give up" : "Abort"}</button>\n',
  });
  assert.deepEqual(Object.keys(specs), ["tests/a.spec.ts", "tests/b.spec.ts", "tests/c.spec.ts", "tests/d.spec.ts"]);
});

test("a changed spec is named, and so is each spec that imports a changed helper", WITH_SVELTE, t => {
  const { specs } = found(t, {
    [`${TESTS}a.spec.ts`]: "one;\n",
    [`${TESTS}b.spec.ts`]: 'import { x } from "./middle.ts";\n',
    [`${TESTS}c.spec.ts`]: "three;\n",
    [`${TESTS}middle.ts`]: 'export { x } from "./helper.ts";\n',
    [`${TESTS}helper.ts`]: "export const x = 1;\n",
  }, { [`${TESTS}a.spec.ts`]: "one;\ntwo;\n", [`${TESTS}helper.ts`]: "export const x = 2;\n" });
  assert.deepEqual(specs, { "tests/a.spec.ts": ["2: the diff changes it"],
    "tests/b.spec.ts": ["1: it imports helper.ts, which the diff changes"] });
});

test("a test's title, an expect's message, a class, a plain word and a number name no spec", WITH_SVELTE, t => {
  const page = more =>
    `<p class="flex shrink-0"${more}>The engine answers</p>\n<button${more}>Delete</button> <b>0.55</b>\n`;
  const { specs, notes } = found(t, {
    "packages/review/src/A.svelte": page(""),
    [`${TESTS}a.spec.ts`]: 'test("The engine answers", () => { expect(1, "The engine answers").toBe(1); });\n' +
      "test(`The engine answers ${1}`, () => {});\n" +
      'page.locator("flex shrink-0"); page.getByText("Delete"); page.getByText("0.55");\n',
  }, { "packages/review/src/A.svelte": page(" hidden") });
  assert.deepEqual({ specs, notes }, { specs: {}, notes: [] });
});

test("a text that many specs hold names none of them, and the output says how many", WITH_SVELTE, t => {
  const specsWith = count => Object.fromEntries(Array.from({ length: count }, (_, i) =>
    [`${TESTS}s${i}.spec.ts`, 'page.getByText("Load the game");\n']));
  const change = { "packages/review/src/A.svelte": "<p>Load the game</p>\n" };
  assert.equal(Object.keys(found(t, specsWith(MANY), change).specs).length, MANY);
  assert.deepEqual(found(t, specsWith(MANY + 1), change),
    { specs: {}, notes: [`packages/review/src/A.svelte:1: ${MANY + 1} specs hold "Load the game", more than ${MANY}: ` +
      "none is named or counted for it"] });
});

test("a file that every page of a site imports gives all of them, in words", WITH_SVELTE, t => {
  const { notes } = found(t, {
    "apps/mistak/src/routes/+layout.svelte":
      '<script>\n  import "@abstractclass/site/site.css";\n  import { b } from "#lib/b.ts";\n</script>\n',
    "apps/mistak/src/lib/b.ts": "export const b = 1;\n",
    "apps/mistak/src/routes/+page.svelte": "<h1>Home</h1>\n",
    "apps/hub/src/routes/+page.svelte": '<script>\n  import { a } from "#lib/a.ts";\n</script>\n',
    "apps/hub/src/routes/b/+page.svelte": "<h1>B</h1>\n",
    "apps/hub/src/lib/a.ts": "export const a = 1;\n",
    "packages/site/src/site.css": "a { color: red; }\n",
  }, { "packages/site/src/site.css": "a { color: blue; }\n", "apps/hub/src/lib/a.ts": "export const a = 2;\n",
    "apps/mistak/src/lib/b.ts": "export const b = 2;\n" });
  assert.deepEqual(notes, ["apps/mistak/src/lib/b.ts", "packages/site/src/site.css"]
    .map(file => `${file}: all of them: every page of mistak uses it`));
});

test("a file that every page has with no import gives all of them, and one that is not read has a note",
     WITH_SVELTE, t => {
  const wide = ["apps/hub/package.json", "apps/hub/src/app.html", "apps/hub/src/hooks.client.ts",
    "apps/hub/static/_headers", "apps/hub/vite.config.ts"];
  const unread = ["apps/hub/src/lib/book.json", "apps/hub/static/icon.png", `${TESTS}fixtures/page.html`];
  const files = [...wide, ...unread, "package-lock.json", "apps/hub/README.md", "packages/site/src/a.test.ts"];
  const all = text => Object.fromEntries(files.map(file => [file, text]));
  const { specs, notes } = found(t,
    { ...all("1\n"), "apps/hub/src/routes/+page.svelte": "<h1>Hub</h1>\n" }, all("\0 2\n"));
  assert.deepEqual({ specs, notes }, { specs: {}, notes: [
    ...[...wide, "package-lock.json"].map(file => `${file}: all of them: every page of hub uses it`),
    `not read, so find their specs yourself: ${unread.toSorted().join(", ")}`] });
});

test("a file that moves with no changed line is not left out", WITH_SVELTE, t => {
  const page = "<h1>About the site</h1>\n", helper = "export const x = 1;\n", spec = "one;\ntwo;\nthree;\n";
  const routes = "apps/hub/src/routes/";
  const { specs, notes } = found(t, {
    [`${routes}+page.svelte`]: "<h1>Hub</h1>\n", [`${routes}about/+page.svelte`]: page,
    [`${TESTS}a.spec.ts`]: spec, [`${TESTS}b.spec.ts`]: 'import { x } from "./new.ts";\n', [`${TESTS}old.ts`]: helper,
  }, {
    [`${routes}about/+page.svelte`]: null, [`${routes}who/+page.svelte`]: page,
    [`${TESTS}a.spec.ts`]: null, [`${TESTS}c.spec.ts`]: spec, [`${TESTS}old.ts`]: null, [`${TESTS}new.ts`]: helper,
  });
  assert.deepEqual({ specs, notes }, {
    specs: { "tests/b.spec.ts": ["1: it imports new.ts, which the diff changes"],
      "tests/c.spec.ts": ["1: the diff changes it"] },
    notes: [`${routes}who/+page.svelte: moved from ${routes}about/+page.svelte: ` +
      "only its changed lines are read, so find its specs yourself"],
  });
});

test("the command prints each reason, the notes and the counts, and refuses a BASE that Git does not know",
     WITH_SVELTE, t => {
  const root = repository(t, { [`${TESTS}a.spec.ts`]: "one;\n" },
    { [`${TESTS}a.spec.ts`]: "two;\n", "apps/hub/static/a.txt": "a\n" });
  for (const file of ["specs-for.mjs", "package-css.mjs", "package-deps.mjs", "package-imports.mjs", "sites.mjs"]) {
    mkdirSync(join(root, "scripts"), { recursive: true });
    copyFileSync(join(import.meta.dirname, file), join(root, "scripts", file));
  }
  symlinkSync(join(import.meta.dirname, "..", "node_modules"), join(root, "node_modules"), "junction");
  const run = (...args) =>
    spawnSync(process.execPath, [join(root, "scripts", "specs-for.mjs"), ...args], { encoding: "utf8", env: gitEnv() });
  const good = run("HEAD~1");
  assert.equal(good.stdout, "tests/a.spec.ts:1: the diff changes it\n" +
    "not read, so find their specs yourself: apps/hub/static/a.txt\n" +
    "specs-for: 1 spec named, and 1 note above to read\n", good.stderr);
  for (const args of [["no-such-base"], []]) {
    const bad = run(...args);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /^specs-for: refused: /);
  }
});
