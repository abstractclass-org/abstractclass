import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check, definitions, withoutComments } from "./package-css.mjs";
import { gitEnv, gitKept } from "./package-imports.mjs";

const script = join(import.meta.dirname, "package-css.mjs");

/** A repository in a folder of its own, removed after the test. `manifests` maps a folder (`packages/a`, `apps/x`) to
 *  its package.json, and `files` maps a path from the root to its text. */
function repository(t, manifests, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "package-css-"));
  t.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, "packages"), { recursive: true });
  for (const [folder, manifest] of Object.entries(manifests)) {
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, "package.json"), JSON.stringify(manifest));
  }
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const pkg = (name, ...deps) =>
  ({ name: `@abstractclass/${name}`, dependencies: Object.fromEntries(deps.map(d => [`@abstractclass/${d}`, "*"])) });

/** A shared package (site), a view that depends on it (review), and one that depends on the view (practice). */
const PACKAGES = {
  "packages/site": pkg("site"),
  "packages/review": pkg("review", "site"),
  "packages/practice": pkg("practice", "review", "site"),
};
const SITE_CSS = [
  "@custom-variant dark (&:where([data-theme=\"dark\"], [data-theme=\"dark\"] *));",
  ":root { --danger: #d43a3a; }",
  "@theme inline {",
  "  --color-*: initial;",
  "  --color-white: #fff;",
  "  --color-panel: var(--panel);",
  "  --font-mono: \"Fira Code\";",
  "  --font-mono--font-feature-settings: \"liga\" 0;",
  "  --breakpoint-sm: 640px;",
  "}",
  "@custom-variant desktop (@media (hover: hover));",
  "@utility raised { background: var(--panel); }",
  "@utility kbd { display: inline-block; }",
].join("\n");
const REVIEW_CSS = [
  ":root, [data-theme=\"light\"] {",
  "  --blunder: #c62b2f;",
  "  --blunder-fill: var(--danger);",
  "}",
  "@theme inline { --color-blunder: var(--blunder); }",
  "@custom-variant one-column (@media (max-width: 799px));",
  "@utility btn-danger { background: var(--danger); }",
  "@layer components { .bar-glider::after { content: \"\"; } }",
].join("\n");
const CSS = { "packages/site/src/site.css": SITE_CSS, "packages/review/src/review.css": REVIEW_CSS };

test("the names that a package's CSS defines, without its comments", () => {
  const { names, unread } = definitions([
    "/* @utility not-this { } */",
    "@utility btn-danger {",
    "  background: var(--danger);",
    "}",
    "@utility tab-* { --tab: --value(integer); }",
    "@custom-variant one-column (@media (max-width: 799px));",
    ":root { --danger: #d43a3a; }",
    "@theme inline { --color-*: initial; --color-blunder: var(--blunder); --font-mono: x; --radius-card: 4px; }",
    ".step-dock, .bar-glider::after { padding: 0.375rem 1rem; }",
  ].join("\n"));
  assert.deepEqual(names.map(n => n.key).sort(), [
    "class:bar-glider", "class:step-dock", "colour:blunder", "font:mono", "utility:btn-danger", "utility:tab-*",
    "var:--color-blunder", "var:--danger", "var:--font-mono", "var:--radius-card", "var:--tab", "variant:one-column",
  ]);
  assert.deepEqual(names.find(n => n.key === "utility:btn-danger").line, 2);
  assert.deepEqual(unread, [{ name: "--radius-card", line: 8 }]);
});

test("comments are blanked in place, and a string or a URL is kept", () => {
  const text = 'const a = "x // y"; // btn-danger\n/* raised\n */ <!-- kbd --> const u = "https://a.b/c";';
  const out = withoutComments(text);
  assert.equal(out.split("\n").length, 3);
  assert.match(out, /"x \/\/ y";\s+\n/);
  assert.doesNotMatch(out, /btn-danger|raised|kbd/);
  assert.match(out, /"https:\/\/a\.b\/c"/);
});

test("a made-up package that takes another package's utility, variant, colour or property fails", t => {
  const root = repository(t, PACKAGES, {
    ...CSS,
    "packages/site/src/Dialog.svelte": [
      "<script lang=\"ts\">",
      "  // btn-danger in a comment is no use",
      "  const tone = getComputedStyle(document.body).getPropertyValue(\"--blunder\");",
      "</script>",
      "<button class=\"btn-danger\">Delete</button>",
      "<p class=\"one-column:fixed hover:text-blunder/50\">Failed</p>",
      "<div style=\"background: var(--blunder-fill)\" class={[\"bar-glider\", open && \"x\"]}></div>",
    ].join("\n"),
    "packages/site/src/Dialog.test.ts": "const c = \"btn-danger\";", // a test: no site shows it
  });
  const { refused } = check(root);
  assert.deepEqual(refused.map(({ file, line, text, name, user, where }) =>
    [file, line, text, name, user, where.map(w => `${w.owner} ${w.at}`).join()]), [
    ["packages/site/src/Dialog.svelte", 3, "--blunder", "the property --blunder", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:2"],
    ["packages/site/src/Dialog.svelte", 5, "btn-danger", "the class btn-danger", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:7"],
    ["packages/site/src/Dialog.svelte", 6, "hover:text-blunder/50", "the colour blunder", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:5"],
    ["packages/site/src/Dialog.svelte", 6, "one-column:fixed", "the variant one-column:", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:6"],
    ["packages/site/src/Dialog.svelte", 7, "--blunder-fill", "the property --blunder-fill", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:3"],
    ["packages/site/src/Dialog.svelte", 7, "bar-glider", "the class bar-glider", "@abstractclass/site",
     "@abstractclass/review packages/review/src/review.css:8"],
  ]);
});

test("a Svelte class: directive is named by its class alone", t => {
  const root = repository(t, PACKAGES, {
    ...CSS,
    "packages/site/src/Delete.svelte":
      "<b class:btn-danger={on}>\n<b class:btn-danger>\n<b class:hover:text-blunder={on}>\n<b class:raised={on}>\n" +
      "<b class:btn-danger/>\n<b class:text-blunder/50={on}>",
  });
  assert.deepEqual(check(root).refused.map(({ line, text, name }) => [line, text, name]), [
    [1, "btn-danger", "the class btn-danger"], [2, "btn-danger", "the class btn-danger"],
    [3, "hover:text-blunder", "the colour blunder"], [5, "btn-danger", "the class btn-danger"],
    [6, "text-blunder/50", "the colour blunder"],
  ]);
});

test("a class in a template literal inside another one is a class, and the code after them is code", t => {
  const css = { "packages/review/src/review.css": "@utility glider { top: 0; }" };
  const nested = repository(t, PACKAGES, {
    ...css,
    "packages/site/src/Nested.svelte": [
      "<b class={`a ${on ? `glider` : \"\"}`}>",
      "<b class={`a ${on ? `b ${two ? `glider` : \"\"}` : \"\"}`}>", // two levels down
      "<b class={`a ${pick({ on: `glider` })} b`}>", // a brace of the code's own
      "<b class={`it's ${on ? `glider` : \"\"}`}>", // an apostrophe in the text
      "<b class={`${on ? `b` : \"\"} ${two ? `glider` : \"\"}`}>", // two conditions in one literal
      "<i>a ` b ${</i> <i>c ` d</i> <b class=\"glider\">", // text with a backtick, and no template
    ].join("\n"),
  });
  assert.deepEqual(check(nested).refused.map(({ line, text }) => [line, text]),
                   [1, 2, 3, 4, 5, 6].map(line => [line, "glider"]));
  const code = repository(t, PACKAGES, {
    ...css,
    "packages/site/src/Code.svelte": [
      "<b class={`a ${on ? `b` : \"\"}`}>{glider.length}</b>",
      "<b class={`a ${on ? `b ${two ? `c` : \"\"}` : \"\"}`}>{@const glider = 1}</b>",
    ].join("\n"),
    "packages/site/src/code.ts": "const a = `a ${f({ b: `c` })}`; glider(a); const d = { glider: `\\`` };",
    // A quote in a regular expression, as packages/record's record.ts has it, and a literal with a lone brace.
    "packages/site/src/tag.ts":
      'const a = `[${k} "${v.replace(/(["\\\\])/g, "\\\\$1")}"]`; const d = { glider: 1 }; const end = `}`;',
    // A `//` in the inner literal, which the check blanks to the end of the line as a comment.
    "packages/site/src/slashes.ts": "const a = `a ${on ? `//b` : \"\"}`;\nconst d = { glider: 1 };\nconst e = `b`;",
  });
  assert.deepEqual(check(code).refused, []);
});

test("a theme's breakpoint is a variant, with min- and max- too", t => {
  const root = repository(t, PACKAGES, {
    "packages/review/src/review.css": "@theme { --breakpoint-wide: 900px; }",
    "packages/practice/src/Game.svelte": "<p class=\"wide:flex\">", // the view is its dependency
    "packages/site/src/Header.svelte":
      "<nav class=\"wide:flex\">\n<nav class=\"max-wide:hidden\">\n<nav class=\"min-wide:p-1\">",
    "packages/site/src/header.css": ".menu { @variant max-wide { display: none; } }",
  });
  const { refused, unread } = check(root);
  assert.deepEqual(unread, []);
  assert.deepEqual(refused.map(({ file, line, text, name }) => [file, line, text, name]), [
    ["packages/site/src/header.css", 1, "@variant max-wide", "the breakpoint wide"],
    ["packages/site/src/Header.svelte", 1, "wide:flex", "the breakpoint wide"],
    ["packages/site/src/Header.svelte", 2, "max-wide:hidden", "the breakpoint wide"],
    ["packages/site/src/Header.svelte", 3, "min-wide:p-1", "the breakpoint wide"],
  ]);
});

test("a package's own max-NAME variant is not another package's custom variant NAME", t => {
  const root = repository(t, PACKAGES, {
    "packages/review/src/review.css": "@custom-variant touch (@media (pointer: coarse));",
    "packages/site/src/site.css": "@custom-variant max-touch (@media (max-width: 500px) and (pointer: coarse));",
    "packages/site/src/Header.svelte": "<nav class=\"max-touch:hidden\">\n<nav class=\"touch:hidden\">",
  });
  assert.deepEqual(check(root).refused.map(({ line, text, name }) => [line, text, name]),
                   [[2, "touch:hidden", "the variant touch:"]]);
});

test("a theme's container width is a container's variant, a width and a property", t => {
  const root = repository(t, PACKAGES, {
    "packages/review/src/review.css": "@theme inline reference { --container-cards: 27rem; }",
    "packages/practice/src/Game.svelte": "<p class=\"@max-cards/bar:flex\">", // the view is its dependency
    "packages/site/src/Row.svelte": [
      "<p class=\"@max-cards/bar:flex\">", "<p class=\"not-@cards:flex\">", "<p class=\"md:max-w-cards\">",
      "<p class=\"[--wrap-at:--theme(--container-cards)]\">",
      "<p class=\"@max-md:flex max-w-md @container/cards max-cards:flex h-cards\">", // none of them takes the name
    ].join("\n"),
    "packages/site/src/row.css": ".menu { @variant @max-cards { display: none; } }",
  });
  const { refused, unread } = check(root);
  assert.deepEqual(unread, []);
  assert.deepEqual(refused.map(({ file, line, text, name }) => [file, line, text, name]).sort(), [
    ["packages/site/src/Row.svelte", 1, "@max-cards/bar:flex", "the container width cards"],
    ["packages/site/src/Row.svelte", 2, "not-@cards:flex", "the container width cards"],
    ["packages/site/src/Row.svelte", 3, "md:max-w-cards", "the container width cards"],
    ["packages/site/src/Row.svelte", 4, "--container-cards", "the property --container-cards"],
    ["packages/site/src/row.css", 1, "@variant @max-cards", "the container width cards"],
  ]);
});
test("a package's own max-NAME variant is not another package's breakpoint NAME", t => {
  const root = repository(t, PACKAGES, {
    "packages/review/src/review.css": "@theme { --breakpoint-wide: 900px; }",
    "packages/site/src/site.css": "@custom-variant max-wide (@media (max-width: 500px));",
    "packages/practice/src/practice.css": "@custom-variant min-wide (@media (min-width: 500px));",
    "packages/site/src/Header.svelte": "<nav class=\"max-wide:hidden\">\n<nav class=\"not-max-wide:hidden\">\n" +
      "<nav class=\"min-wide:hidden\">\n<nav class=\"wide:hidden\">", // min-wide: is a variant that site does not reach
    "packages/site/src/header.css": ".menu { @variant max-wide { display: none; } }",
  });
  assert.deepEqual(check(root).refused.map(({ line, text, name }) => [line, text, name]),
                   [[3, "min-wide:hidden", "the variant min-wide:"], [4, "wide:hidden", "the breakpoint wide"]]);
});

test("not- before a variant or a breakpoint takes its name", t => {
  const root = repository(t, PACKAGES, {
    "packages/review/src/review.css":
      "@theme { --breakpoint-wide: 900px; }\n@custom-variant touch (@media (pointer: coarse));",
    "packages/practice/src/Game.svelte": "<p class=\"not-touch:flex not-wide:flex\">", // the view is its dependency
    "packages/site/src/Header.svelte":
      "<nav class=\"not-touch:hidden\">\n<nav class=\"not-wide:p-1\">\n<nav class=\"not-max-wide:p-1\">",
    "packages/site/src/header.css": ".menu { @variant not-touch { display: none; } }",
  });
  assert.deepEqual(check(root).refused.map(({ file, line, text, name }) => [file, line, text, name]), [
    ["packages/site/src/header.css", 1, "@variant not-touch", "the variant touch:"],
    ["packages/site/src/Header.svelte", 1, "not-touch:hidden", "the variant touch:"],
    ["packages/site/src/Header.svelte", 2, "not-wide:p-1", "the breakpoint wide"],
    ["packages/site/src/Header.svelte", 3, "not-max-wide:p-1", "the breakpoint wide"],
  ]);
});

test("a name from a package's own CSS or from a dependency passes, through a dependency's dependency too", t => {
  const root = repository(t, PACKAGES, {
    ...CSS,
    "packages/review/src/Bar.svelte":
      "<div class=\"bar-glider raised desktop:bg-panel one-column:hidden text-blunder\"" +
      " style=\"color: var(--danger)\">",
    "packages/practice/src/Stop.svelte": "<button class=\"btn-danger raised text-blunder\">Stop</button>",
    "packages/practice/src/practice.css": ".stop { @apply btn-danger; @variant one-column { color: var(--blunder); } }",
  });
  assert.deepEqual(check(root).refused, []);
});

test("a devDependency gives no names: an app does not get its CSS through it", t => {
  const site = { ...pkg("site"), devDependencies: { "@abstractclass/review": "*" } };
  const root = repository(t, { ...PACKAGES, "packages/site": site },
                          { ...CSS, "packages/site/src/Delete.svelte": "<button class=\"btn-danger\">" });
  assert.deepEqual(check(root).refused.map(r => `${r.file}:${r.line} ${r.text}`),
                   ["packages/site/src/Delete.svelte:1 btn-danger"]);
});

test("Tailwind's own utilities and variants pass, also where a package's CSS gives them again", t => {
  const root = repository(t, { ...PACKAGES, "packages/engine": pkg("engine") }, {
    ...CSS,
    "packages/engine/src/View.svelte": [
      "<div class=\"bg-white text-sm sm:flex dark:bg-black font-mono hover:underline\">",
      "  <kbd>Esc</kbd> {raised.length} {@const kbd = 1}",
      "</div>",
    ].join("\n"),
    "packages/engine/src/notes.ts": "export const kinds = { raised: 1 }; const x = obj.raised; raised(2);",
  });
  assert.deepEqual(check(root).refused, []);
});

test("a name that only the apps give a package must be in APP_NAMES, and an app that lacks it is named", t => {
  const root = repository(t, {
    ...PACKAGES,
    "apps/one": { name: "one", dependencies: { "@abstractclass/review": "*" } },
    "apps/two": { name: "two", dependencies: { "@abstractclass/review": "*" } },
    "apps/three": { name: "three", dependencies: { "@abstractclass/site": "*" } },
  }, {
    ...CSS,
    "apps/one/src/app.css":
      ":root { --accent: #6f5aa8; --board-bg: #f3ead7; }\n@theme inline { --color-tile: var(--board-bg); }",
    "apps/two/src/app.css": ":root { --board-bg: #dcc9a3; }",
    "apps/three/src/app.css": ":root { --accent: #6f5aa8; }",
    "packages/review/src/Board.svelte": "<div class=\"bg-tile\" style=\"color: var(--accent)\"></div>",
  });
  const { refused, fromApps } = check(root);
  assert.deepEqual(refused, []);
  assert.deepEqual(fromApps.map(({ key, listed, places, definedBy, lacking }) =>
    [key, listed, places.map(p => `${p.file}:${p.line} ${p.text}`).join(), definedBy.join(), lacking.join()]), [
    ["colour:tile", false, "packages/review/src/Board.svelte:1 bg-tile", "apps/one", "apps/two"],
    ["var:--accent", true, "packages/review/src/Board.svelte:1 --accent", "apps/one,apps/three", "apps/two"],
  ]);
});

/** The environment of a Git call or of the script in a made-up repository: the script's own (gitEnv: no variable that
 *  names another repository), and `extra`. */
const env = (extra = {}) => ({ ...gitEnv(), ...extra });
const git = (root, ...args) => {
  const run = spawnSync("git", args, { cwd: root, env: env(), encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
};

/** A made-up repository with an app, one, and the files `extra`: the app's own CSS, new and not committed, gives
 *  --accent, and runs/ is in .gitignore. The names have a space and a letter outside ASCII, which Git must match. */
const appRepository = (t, extra = {}) => repository(t,
  { ...PACKAGES, "apps/one": { name: "one", dependencies: { "@abstractclass/review": "*" } } }, {
    ...CSS,
    ".gitignore": "/apps/one/runs/\n",
    "apps/one/src/app ü.css": ":root { --accent: #6f5aa8; }",
    "packages/review/src/Chart.svelte": "<p class=\"-mt-1\" style=\"color: var(--accent)\">Chart</p>",
    ...extra,
  });
/** A saved build in runs/: its CSS defines -mt-1, which a package takes and no package defines. */
const BUILD_CSS = "apps/one/runs/rv before ü/one/_app/immutable/assets/0.css";
const BUILD = { [BUILD_CSS]: ".-mt-1{margin-top:calc(var(--spacing)*-1)}" };
const READ_ALL = "package-css: read every file, also those that Git ignores: ";
const fromApps = result => result.fromApps.map(f => `${f.key} ${f.definedBy.join()}`);

test("in a Git work tree, a file that Git ignores does not count, and a new file that it does not ignore does", t => {
  const without = appRepository(t), saved = appRepository(t, BUILD);
  git(without, "init", "-q");
  git(saved, "init", "-q");
  const result = check(without);
  assert.deepEqual(fromApps(result), ["var:--accent apps/one"]);
  assert.equal(result.readAll, null);
  assert.deepEqual(check(saved), result);
  // A file that Git tracks counts in an ignored folder too, as a checkout holds it.
  git(saved, "add", "-f", BUILD_CSS);
  assert.deepEqual(fromApps(check(saved)), ["class:-mt-1 apps/one", "var:--accent apps/one"]);
});

test("outside a work tree, Git's reason stands also when Git stops before it reads a long list of paths", t => {
  const root = repository(t, {}), ceiling = process.env.GIT_CEILING_DIRECTORIES;
  t.after(() => {
    if (ceiling === undefined) delete process.env.GIT_CEILING_DIRECTORIES;
    else process.env.GIT_CEILING_DIRECTORIES = ceiling;
  });
  process.env.GIT_CEILING_DIRECTORIES = dirname(root);
  // More than a pipe holds (a clean export of the repository gives 1,453 paths, about 90 KB): Git stops before it reads
  // them all, and Node gives EOF or EPIPE too.
  const paths = Array.from({ length: 10000 },
                           (_, i) => join(root, `apps/one/runs/rv-before/one/_app/immutable/${i}.css`));
  const { kept, readAll } = gitKept(root, paths);
  assert.equal(kept.size, paths.length);
  assert.match(readAll, /^git check-ignore exited 128: \S/);
});

test("outside a work tree or with no Git, the check reads every file and says why on one line", t => {
  const saved = appRepository(t, BUILD);
  const run = extra => spawnSync(process.execPath, [script, saved], { encoding: "utf8", env: env(extra) });
  // Git looks for a repository no higher than the made-up one's folder.
  const outside = run({ GIT_CEILING_DIRECTORIES: dirname(saved) });
  assert.equal(outside.status, 1, outside.stdout);
  assert.match(outside.stdout, new RegExp(`^${READ_ALL}git check-ignore exited 128: `, "m"));
  assert.match(outside.stdout, /^packages\/review\/src\/Chart\.svelte:1: @abstractclass\/review takes -mt-1, /m);
  assert.match(outside.stdout, /which no package defines and only the apps' CSS gives \(apps\/one\)/);
  git(saved, "init", "-q");
  const noPath = Object.fromEntries(Object.keys(process.env).filter(k => /^path$/i.test(k)).map(k => [k, ""]));
  const noGit = run(noPath);
  assert.equal(noGit.status, 1, noGit.stdout);
  assert.match(noGit.stdout, new RegExp(`^${READ_ALL}Git did not run \\(ENOENT\\)$`, "m"));
  assert.match(noGit.stdout, /takes -mt-1, the class -mt-1, which no package defines/);
});

test("the script exits 1 and names the package, the file, the line, the name and its package; else 0", t => {
  const bad = repository(t, PACKAGES, { ...CSS, "packages/site/src/Delete.svelte": "<button class=\"btn-danger\">" });
  const failed = spawnSync(process.execPath, [script, bad], { encoding: "utf8" });
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /^packages\/site\/src\/Delete\.svelte:1: @abstractclass\/site takes btn-danger, /m);
  assert.match(failed.stdout, /which only @abstractclass\/review defines \(packages\/review\/src\/review\.css:7\)/);
  const good = repository(t, PACKAGES,
                          { ...CSS, "packages/review/src/Delete.svelte": "<button class=\"btn-danger\">" });
  const passed = spawnSync(process.execPath, [script, good], { encoding: "utf8" });
  assert.equal(passed.status, 0, passed.stdout);
  const unread = repository(t, PACKAGES, { "packages/site/src/site.css": "@theme { --radius-card: 4px; }" });
  const refused = spawnSync(process.execPath, [script, unread], { encoding: "utf8" });
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /site\.css:1: the theme defines --radius-card, in a namespace that this check does not/);
});
