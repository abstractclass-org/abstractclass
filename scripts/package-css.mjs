// A package takes only the CSS names of its own CSS and of the packages that it depends on (design 29, "The packages'
// order"). An app imports the CSS of the packages that it uses, so a package that takes a name of a package outside its
// dependencies works in one app and loses its style in another: packages/site took btn-danger from packages/practice's
// practice.css, and Mistak, which imports no practice.css, showed its Delete with no red (abscls-8tl1.8).
//
// This check reads the CSS files of each folder in packages/ (as codeFiles walks them) and the names that they define:
// each `@utility`, each `@custom-variant`, each class of a selector, each custom property (`--name:`), and the theme's
// colours, fonts, breakpoints and container widths (`--color-NAME`, `--font-NAME`, `--breakpoint-NAME` and
// `--container-NAME` in a `@theme` block: the utilities bg-NAME, text-NAME, font-NAME and the others of
// COLOUR_UTILITIES, the variants NAME:, min-NAME: and max-NAME:, and for a container's width the variants @NAME:,
// @min-NAME: and @max-NAME: and WIDTH_UTILITIES). It then reads each package's code and CSS (.ts, .mts, .js, .mjs,
// .svelte and .css, not its tests and not its comments) for the names that it takes: a class, a variant (`NAME:`,
// `@variant NAME`), a colour or a width utility, and a custom property (`var(--NAME)`, Tailwind's `--theme(--NAME)` and
// `(--NAME)`, and a string that is one property's name, as getPropertyValue reads it). It refuses a name that some
// package's CSS defines and that the using package neither defines nor reaches through its @abstractclass dependencies,
// peer and optional ones included (FIELDS). A devDependency does not count: it serves the package's tests, and an app
// does not get its CSS through it. The check reads a name only where the code writes it whole: a class that the code
// computes (`var(--${label})`) it cannot see.
//
// In a Git work tree the check reads only the files that Git does not ignore (gitKept): the files of a checkout, and a
// new file before its commit. A worktree's saved builds (apps/*/runs/) hold compiled CSS with Tailwind's utilities,
// which no app's own CSS defines (abscls-nksyf). Outside a work tree, or when Git does not run, it reads every file and
// says why on one line.
//
// Tailwind's own utilities and variants are no package's names: this check never refuses them. Where a package's CSS
// defines a name that Tailwind also gives (the dark: variant, the white and black colours, the mono font), the name
// stays Tailwind's (TAILWIND_NAMES).
//
// A package also takes names that no package defines and that the apps' CSS gives it (apps/*/src/app.css), such as the
// accent. Each such name is in APP_NAMES, with its reason: the check refuses one that is not there. For each listed
// name it prints the apps that use a package that takes it and do not define it, so that the gap is seen, but it does
// not fail on them: an app that does not show the part that takes the name needs no value for it.
//
//   node scripts/package-css.mjs [ROOT]
//
// It prints each name that it refuses, with its file and line, and exits 1 when there is one. ROOT is the repository's
// root (the default: this script's). npm run check:all runs it (scripts/check-all.mjs).
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { codeFiles } from "./package-imports.mjs";

const SCOPE = "@abstractclass/";
/** The package.json fields of the packages that an app gets with a package. Not devDependencies: packages/site lists
 *  the analysis there for its tests alone (design 29, "The packages' order"). */
const FIELDS = ["dependencies", "peerDependencies", "optionalDependencies"];

/** The utilities that take a colour of the theme: `PREFIX-NAME` for a `--color-NAME` (Tailwind 4's colour
 *  utilities). */
const COLOUR_UTILITIES = [
  "bg", "text", "border", "border-x", "border-y", "border-s", "border-e", "border-t", "border-r", "border-b",
  "border-l",
  "outline", "ring", "ring-offset", "inset-ring", "shadow", "inset-shadow", "drop-shadow", "text-shadow", "fill",
  "stroke", "decoration", "accent", "caret", "divide", "placeholder", "from", "via", "to",
];
/** The utilities that take a container's width of the theme: `PREFIX-NAME` for a `--container-NAME` (found by a compile
 *  of each with Tailwind 4.3). */
const WIDTH_UTILITIES = ["w", "min-w", "max-w", "basis", "columns", "inline", "min-inline", "max-inline"];
/** The theme's namespaces that this check reads, each with the kind of its names' keys (usePattern). A `@theme` block
 *  with a name of another namespace is refused, so that no name passes unread: add the namespace here. */
const NAMESPACES = new Map([["color", "colour"], ["font", "font"], ["breakpoint", "breakpoint"],
  ["container", "container"]]);

/** The names that a package's CSS defines again and that Tailwind already gives: they stay Tailwind's, and any package
 *  may take them. site.css redefines dark: (to follow the site's theme), sets white again after it clears Tailwind's
 *  colours, and gives the mono font its family. */
const TAILWIND_NAMES = {
  variant: new Set(["dark"]),
  colour: new Set(["white", "black"]),
  font: new Set(["sans", "serif", "mono"]),
  breakpoint: new Set(["sm", "md", "lg", "xl", "2xl"]),
  container: new Set(["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl"]),
};

/** The names that packages take and that no package defines: each app's CSS gives them (apps/<app>/src/app.css), each
 *  with its reason. */
const APP_NAMES = new Map([
  ["var:--accent", "the site's accent colour: each site gives its own (site.css, its opening comment)"],
  ["var:--on-accent", "the text on the site's accent: each site gives it with --accent"],
  ["colour:board", "the board's colour (bg-board), from each site's --board-bg: the board is the game's. Mistak gets " +
    "--color-board with the practice's frame (abscls-shfz.18.22)"],
  ["colour:area", "the Advantage chart's area line (stroke-area), from each site's --area. Mistak adds --area and " +
    "--color-area with its display of a trained lead (abscls-shfz.18.47): AdvantageChart draws the line only with a " +
    "second chart line, which Mistak's chart does not have yet"],
]);

/** A file's text with its comments (`//`, `/* *\/` and `<!-- -->`) blanked, its strings kept, and its lines in
 *  place. */
export function withoutComments(text, css = false) {
  const pattern = css
    ? /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g
    : /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(?<![:\w])\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g;
  return text.replace(pattern, (match, string) => string ?? match.replace(/[^\n]/g, " "));
}

/** The text of each `@theme` block of `css` (comments blanked): from its `{` to the `}` that closes it. */
function themeBlocks(css) {
  const blocks = [];
  for (const m of css.matchAll(/@theme\b[^{;]*\{/g)) {
    let depth = 1, i = m.index + m[0].length;
    for (; i < css.length && depth > 0; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
    blocks.push({ text: css.slice(m.index + m[0].length, i - 1), index: m.index + m[0].length });
  }
  return blocks;
}

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
/** A name's key (`KIND:NAME`, as definitions writes it) as its kind and its name. */
const parse = key => { const i = key.indexOf(":"); return [key.slice(0, i), key.slice(i + 1)]; };

/** The names that the CSS `text` defines, each as a key (`utility:NAME`, `variant:NAME`, `class:NAME`, `var:--NAME`,
 *  `colour:NAME`, `font:NAME`, `breakpoint:NAME`, `container:NAME`) with its line, and each theme name of a namespace
 *  that this check does not read. */
export function definitions(text) {
  const css = withoutComments(text, true), names = [], unread = [];
  const add = (key, index) => names.push({ key, line: lineOf(css, index) });
  for (const m of css.matchAll(/@utility\s+([\w-]+?)(-\*)?\s*\{/g)) add(`utility:${m[1]}${m[2] ? "-*" : ""}`, m.index);
  for (const m of css.matchAll(/@custom-variant\s+([\w-]+)/g)) add(`variant:${m[1]}`, m.index);
  for (const m of css.matchAll(/(?:^|[;{}])([^;{}@]*)\{/g))
    for (const c of m[1].matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) add(`class:${c[1]}`, m.index + m[0].indexOf(m[1]));
  for (const m of css.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) if (!m[1].includes("--", 2)) add(`var:${m[1]}`, m.index);
  for (const block of themeBlocks(css))
    for (const m of block.text.matchAll(/(?<![\w-])--([a-z]+)-([\w-]+)\s*:/g)) {
      if (m[2] === "*" || m[2].includes("--")) continue; // a namespace's clearing, or a name's own setting
      const index = block.index + m.index;
      if (NAMESPACES.has(m[1])) add(`${NAMESPACES.get(m[1])}:${m[2]}`, index);
      else unread.push({ name: `--${m[1]}-${m[2]}`, line: lineOf(css, index) });
    }
  return { names, unread };
}

const escape = name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Where a class starts: not after a word's character, a dash, or a character that makes the word something else (an
 *  element `<kbd`, a property `x.raised`, a path `a/raised`, `$`, `@` or `#`). */
const START = String.raw`(?<![\w\-<\/.$@#])`;
/** Where a class ends: not before a word's character or a dash, nor before `(` (a call). */
const END = String.raw`(?![\w-]|\()`;

/** The regular expression that finds `key` taken in code or CSS (comments blanked). */
function usePattern(key) {
  const [kind, name] = parse(key);
  const variants = String.raw`(?:[^\s"'\x60{}<>()=]*:)?!?-?`;
  /** A class as the code writes it: its variants, its name (the pattern `n`) and an opacity (`/50`). */
  const classLike = n => new RegExp(`${START}${variants}(${n})(?:/[\\w.\\[\\]%]+)?${END}`, "g");
  /** A variant as the code writes it: its name (the pattern `n`), or Tailwind's not- and the name, before a class or
   *  after `@variant` in CSS. */
  const variantLike = n =>
    new RegExp(`(?:${START}((?:not-)?${n}):(?=[\\w\\[!*-])|@variant\\s+((?:not-)?${n})(?![\\w-]))`, "g");
  switch (kind) {
    case "utility":
      return classLike(name.endsWith("-*") ? `${escape(name.slice(0, -1))}[\\w.\\[\\]/%-]+` : escape(name));
    case "class": return classLike(escape(name));
    case "colour": return classLike(`(?:${COLOUR_UTILITIES.map(escape).join("|")})-${escape(name)}`);
    case "font": return classLike(`font-${escape(name)}`);
    case "variant": return variantLike(escape(name));
    // Tailwind gives min- and max- to the theme's breakpoints, and to no @custom-variant.
    case "breakpoint": return variantLike(`(?:min-|max-)?${escape(name)}`);
    // A container's variant can name its container (@max-NAME/bar:). Its width is a utility's too (max-w-NAME).
    case "container": return new RegExp(`${variantLike(`@(?:min-|max-)?${escape(name)}(?:/[\\w-]+)?`).source}|` +
      classLike(`(?:${WIDTH_UTILITIES.join("|")})-${escape(name)}`).source, "g");
    // var(--NAME), Tailwind's --theme(--NAME) and text-(--NAME), and a string that is the name alone ("--NAME", as
    // getPropertyValue reads).
    case "var": return new RegExp(
      `(?:var\\(|theme\\(|-\\()\\s*${escape(name)}(?![\\w-])|(["'\\x60])${escape(name)}\\1`, "g");
    default: throw new Error(`Not a kind of name: ${key}`);
  }
}

/** The strings of code (comments blanked): `'…'` on one line, and `"…"` and `` `…` `` on any number, as a Svelte
 *  file's attribute values (`class="…"`) span lines. */
const STRING = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g;

/** Whether each character of `text` (code, comments blanked) is in a string or in a Svelte `class:` directive's name:
 *  the places where code writes a class. A word of the code itself (`{ raised: 1 }`, `<kbd>`) is no class. */
function classPlaces(text) {
  const inside = new Uint8Array(text.length);
  for (const m of text.matchAll(STRING)) inside.fill(1, m.index, m.index + m[0].length);
  for (const m of text.matchAll(/\bclass:([\w-]+)/g)) inside.fill(1, m.index, m.index + m[0].length);
  return inside;
}

/** The whole class at `index` as the text writes it, with its variants: up to a space, a quote or a brace. */
function tokenAt(text, index) {
  const stop = /[\s"'`{};]/;
  let start = index, end = index;
  while (start > 0 && !stop.test(text[start - 1])) start--;
  while (end < text.length && !stop.test(text[end])) end++;
  return text.slice(start, end);
}

const patterns = new Map();
/** Each place in `text` (one file's, comments blanked) where it takes one of `keys`: the key, the text as the file
 *  writes it (with its variants), the line and, for a variant or a breakpoint, the whole variant (max-NAME). In code
 *  (`css` false), a class, a variant, a colour or a font counts only where the code writes a class (classPlaces); a
 *  property counts anywhere. */
function uses(text, keys, css = false) {
  const places = css ? null : classPlaces(text);
  return keys.flatMap(key => {
    if (!patterns.has(key)) patterns.set(key, usePattern(key));
    const [kind, name] = parse(key), anywhere = css || kind === "var";
    return [...text.matchAll(patterns.get(key))].filter(m => anywhere || places[m.index]).map(m => ({
      key, line: lineOf(text, m.index),
      // Only variantLike has a second group: the name after @variant.
      text: kind === "var" ? name : m[2] ? `@variant ${m[2]}` : tokenAt(text, m.index),
      variant: kind === "variant" || kind === "breakpoint" ? m[1] ?? m[2] : null,
    }));
  });
}

/** Each folder of `top` (packages or apps) with a package.json: its path from the root, and its package.json. */
function manifests(root, top) {
  const dir = join(root, top);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory())
    .map(e => `${top}/${e.name}`).sort() // the same order on every system: Linux lists a folder unsorted
    .filter(folder => existsSync(join(root, folder, "package.json")))
    .map(folder => ({ folder, manifest: JSON.parse(readFileSync(join(root, folder, "package.json"), "utf8")) }));
}

const listed = manifest =>
  [...new Set(FIELDS.flatMap(field => Object.keys(manifest[field] ?? {})).filter(name => name.startsWith(SCOPE)))];

/** Each name in `graph` with every name that it reaches, itself included. */
function reach(graph) {
  return new Map([...graph.keys()].map(from => {
    const seen = new Set([from]), queue = [from];
    for (const name of queue)
      for (const next of graph.get(name) ?? []) if (!seen.has(next)) seen.add(next), queue.push(next);
    return [from, seen];
  }));
}

/** The CSS files under `dir`, but in the folders that codeFiles skips. */
function cssFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap(entry => {
    const path = join(dir, entry.name), skipped = ["node_modules", "build", "static"].includes(entry.name);
    if (entry.isDirectory()) return skipped || entry.name.startsWith(".") ? [] : cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

/** `path` from `root`, with forward slashes, as Git and the messages give it. */
const fromRoot = (root, path) => relative(root, path).replaceAll("\\", "/");

/** The first line of a message from Git or Node: the check reports why it reads every file on one line. */
const firstLine = text => text.trim().split(/\r?\n/)[0] || "no message";

/** The environment of a Git call, without the variables that name a repository (a Git hook sets GIT_DIR): Git finds
 *  the repository from the folder that it runs in. The tests' Git calls use it too. */
export const gitEnv = () => Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY)$/i.test(name)));

/** The files of `paths` (under `root`) that Git does not ignore, from one `git check-ignore` call at the root: the
 *  files that a checkout holds, and an untracked file that Git does not ignore. A tracked file is never ignored.
 *  - `kept`: the set of the paths to read;
 *  - `readAll`: null, or why the check reads every path (not a work tree, or Git did not run). */
export function gitKept(root, paths) {
  const names = paths.map(path => fromRoot(root, path));
  const run = spawnSync("git", ["check-ignore", "-z", "--stdin"], {
    cwd: root, env: gitEnv(), encoding: "utf8", input: names.map(name => `${name}\0`).join(""),
    maxBuffer: 64 * 1024 * 1024,
  });
  const all = readAll => ({ kept: new Set(paths), readAll });
  // No status: Git did not start (ENOENT: no Git on the PATH), or a signal ended it.
  if (run.status === null)
    return all(run.signal ? `git check-ignore ended by ${run.signal}`
                          : `Git did not run (${run.error.code ?? firstLine(run.error.message)})`);
  // Exit 1: no path is ignored. 128: a fatal error, such as a root that is not in a work tree. Git then stops before it
  // reads a long list of paths, and Node gives an error too (EOF or EPIPE): Git's status and message say why.
  if (run.status > 1) return all(`git check-ignore exited ${run.status}: ${firstLine(run.stderr)}`);
  const ignored = new Set(run.stdout.split("\0"));
  return { kept: new Set(paths.filter((_, i) => !ignored.has(names[i]))), readAll: null };
}

/** A test's file: no site shows its classes. */
const isTest = file => /\.(?:test|spec)\.[mc]?[jt]s$/.test(file) || /\/(?:tests?|__tests__)\//.test(file);

/** Each kind of name in words. */
const KINDS = { utility: "the class", class: "the class", variant: "the variant", colour: "the colour",
                font: "the font", breakpoint: "the breakpoint", container: "the container width", var: "the property" };
/** A name's key in words: "the class btn-danger", "the colour blunder", "the property --danger". */
function described(key) {
  const [kind, name] = parse(key);
  return `${KINDS[kind]} ${name}${kind === "variant" ? ":" : ""}`;
}

/** The check of the repository at `root`:
 *  - `refused`: each name that a package takes and does not reach, with its file and line, the text as the file writes
 *    it, the package that takes it, and each package that defines it with the file and line of the definition;
 *  - `unread`: each name of a package's theme in a namespace that the check does not read;
 *  - `fromApps`: each name that packages take and that only apps define, with the places that take it, the apps that
 *    define it, the apps that use a package that takes it and lack it, and whether APP_NAMES lists it;
 *  - `files`: the number of files that it read for names taken;
 *  - `readAll`: null, or why it read the files that Git ignores too (gitKept). */
export function check(root) {
  const packages = manifests(root, "packages"), apps = manifests(root, "apps");
  const graph = new Map([...packages, ...apps].map(({ manifest }) => [manifest.name, listed(manifest)]));
  const reaches = reach(graph);
  const rel = path => fromRoot(root, path);

  // The files of each folder: the CSS of the packages and the apps, and the packages' code, but not their tests. Git
  // drops the files that it ignores, all with one call.
  const cssOf = new Map([...packages, ...apps].map(({ folder }) => [folder, cssFiles(join(root, folder))]));
  const codeOf = new Map(packages.map(({ folder }) => [folder, codeFiles(join(root, folder))]));
  const { kept, readAll } = gitKept(root, [...cssOf.values(), ...codeOf.values()].flat());
  const read = paths => paths.filter(p => kept.has(p));

  // Where each name is defined: in the packages, and apart from them in the apps.
  const definers = new Map(), appDefiners = new Map();
  /** Puts each name that the CSS of `folder` defines in `owners`, and gives the theme's names that the check does not
   *  read. */
  const collect = (owners, { folder, manifest }) => read(cssOf.get(folder)).flatMap(path => {
    const found = definitions(readFileSync(path, "utf8"));
    for (const { key, line } of found.names) {
      if (!owners.has(key)) owners.set(key, []);
      owners.get(key).push({ owner: manifest.name, at: `${rel(path)}:${line}` });
    }
    return found.unread.map(u => ({ file: rel(path), ...u }));
  });
  const unread = packages.flatMap(p => collect(definers, p));
  apps.forEach(a => collect(appDefiners, a));
  const tailwind = key => { const [kind, name] = parse(key); return TAILWIND_NAMES[kind]?.has(name) ?? false; };
  const keys = [...definers.keys()].filter(key => !tailwind(key));
  const appKeys = [...appDefiners.keys()].filter(key => !definers.has(key) && !tailwind(key));
  const allKeys = [...keys, ...appKeys];
  /** Whether the whole variant that `use` writes is a `@custom-variant` of some package, and not the name of its key:
   *  max-NAME is a breakpoint's variant only where no package defines it. The variant's own key checks such a use. */
  const isOtherVariant = ({ key, variant }) => variant !== null && [variant, variant.replace(/^not-/, "")]
    .some(name => key !== `variant:${name}` && definers.has(`variant:${name}`));

  const refused = [], taken = new Map();
  let files = 0;
  for (const { folder, manifest } of packages) {
    const own = reaches.get(manifest.name);
    const paths = read([...codeOf.get(folder), ...cssOf.get(folder)]).filter(p => !isTest(rel(p)));
    for (const path of paths) {
      files++;
      const file = rel(path), css = file.endsWith(".css"), text = withoutComments(readFileSync(path, "utf8"), css);
      for (const use of uses(text, allKeys, css)) {
        if (isOtherVariant(use)) continue;
        const where = definers.get(use.key);
        if (!where) { // a name that only the apps define
          if (!taken.has(use.key)) taken.set(use.key, []);
          taken.get(use.key).push({ file, line: use.line, text: use.text, user: manifest.name });
        } else if (!where.some(({ owner }) => own.has(owner)))
          refused.push({ file, line: use.line, text: use.text, name: described(use.key), user: manifest.name, where });
      }
    }
  }
  const fromApps = [...taken].map(([key, places]) => {
    const users = new Set(places.map(p => p.user)), definedBy = new Set(appDefiners.get(key).map(d => d.owner));
    const lacking = apps.filter(({ manifest }) => !definedBy.has(manifest.name)
      && [...users].some(user => reaches.get(manifest.name).has(user))).map(({ folder }) => folder);
    return { key, name: described(key), listed: APP_NAMES.has(key), places,
             definedBy: apps.filter(a => definedBy.has(a.manifest.name)).map(a => a.folder), lacking };
  }).sort((a, b) => a.key.localeCompare(b.key));
  refused.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.text.localeCompare(b.text));
  return { refused, unread, fromApps, files, readAll };
}

if (import.meta.main) {
  const root = process.argv[2] ?? join(import.meta.dirname, "..");
  const { refused, unread, fromApps, files, readAll } = check(root);
  if (readAll) console.log(`package-css: read every file, also those that Git ignores: ${readAll}`);
  for (const { file, line, text, name, user, where } of refused) {
    const owners = [...new Set(where.map(w => w.owner))];
    console.log(`${file}:${line}: ${user} takes ${text}, ${name}, which only ${owners.join(" and ")} defines ` +
      `(${where.map(w => w.at).join(", ")}). ${user} does not depend on ${owners.join(" or ")}, so a site that does ` +
      `not import that CSS shows this without its style. Use a name of ${user}'s own CSS or of a package that it ` +
      `depends on, or move the definition there (design 29, "The packages' order").`);
  }
  for (const { file, line, name } of unread)
    console.log(`${file}:${line}: the theme defines ${name}, in a namespace that this check does not read. Add the ` +
      `namespace to NAMESPACES (scripts/package-css.mjs) with its names' kind.`);
  const unlisted = fromApps.filter(f => !f.listed);
  for (const { key, name, places, definedBy } of unlisted)
    for (const { file, line, text, user } of places)
      console.log(`${file}:${line}: ${user} takes ${text}, ${name}, which no package defines and only the apps' CSS ` +
        `gives (${definedBy.join(", ")}). Define it in a package's CSS, or name it in APP_NAMES ` +
        `(scripts/package-css.mjs) as "${key}", with why each app gives it.`);
  for (const { name, places, definedBy, lacking } of fromApps.filter(f => f.listed))
    console.log(`package-css: from the apps (APP_NAMES): ${name}. Taken by ` +
      `${[...new Set(places.map(p => p.user))].join(", ")}. Given by ${definedBy.join(", ")}.` +
      (lacking.length ? ` Not given by ${lacking.join(", ")}, which use${lacking.length > 1 ? "" : "s"} a package ` +
        "that takes it." : ""));
  const faults = refused.length + unread.length + unlisted.length;
  console.log(faults
    ? `package-css: ${refused.length} name(s) taken from outside a package's dependencies, ${unread.length} theme ` +
      `name(s) not read, ${unlisted.length} app name(s) not in APP_NAMES`
    : `package-css: no package takes a CSS name that only a package outside its dependencies defines (${files} files)`);
  process.exit(faults ? 1 : 0);
}
