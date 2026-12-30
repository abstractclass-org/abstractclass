// No package imports a site (design 29, item 1). This check reads each file with code in packages/ (codeFiles: .ts,
// .mts, .js, .mjs and .svelte, but not in node_modules, build, static or the dot folders). It refuses an import whose
// path is in apps/, which names a site's package (the name in a package.json of apps/), or which starts with
// SvelteKit's `$lib`: a site's build reads that alias as the site's own src/lib. It reads the imports and exports
// `from` a path, the imports of a path alone and the dynamic imports of a literal path. It cannot read a path that the
// code computes, such as a join of the site's folder. So it refuses a dynamic import of a computed path too, but in the
// files that COMPUTED_PATHS names with what they load.
//
// In a Git work tree the check reads only the files that Git does not ignore (gitKept). Outside a work tree, or when
// Git does not run, it reads every file and says why on one line.
//
//   node scripts/package-imports.mjs [ROOT]
//
// It prints each import that it refuses, with its file and line, and exits 1 when there is one. ROOT is the
// repository's root (the default: this script's). npm run check:all runs it (scripts/check-all.mjs).
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { gameSites } from "./sites.mjs";

/** The names of the files with code: those that the walker (codeFiles) gives by default. */
const CODE = /\.(?:ts|mts|js|mjs|svelte)$/;
/** The folders that hold no source: the packages that npm installs, a build's output, and the files that a site serves
 *  as they are (its engine's libraries, which no build reads). The walker also skips the dot folders (SvelteKit's
 *  generated code). */
const SKIPPED = new Set(["node_modules", "build", "static"]);
/** An import's or an export's path: `… from "P"`, `import "P"` and `import("P")`. */
const SPECIFIER = new RegExp([
  /\b(?:import|export)\b[^"'`;]*?\bfrom\s*(["'])([^"'\n]+)\1/.source,
  /\bimport\s*(["'])([^"'\n]+)\3/.source,
  /\bimport\s*\(\s*(["'`])([^"'`\n]+)\5\s*\)/.source,
].join("|"), "g");

/** A dynamic import whose path the code computes: `import(` with no string literal as its whole argument. */
const COMPUTED = /\bimport\(\s*(?:\/\*[\s\S]*?\*\/\s*)*(?!["'][^"'\n]*["']\s*\)|`[^`$\n]*`\s*\))(?=[^\s)])/g;
/** The files of packages/ whose dynamic imports of a computed path load no site's code, each with what they load. */
export const COMPUTED_PATHS = new Map([
  ["packages/engine/src/library.ts", "the engine's JavaScript library, by its URL in the site's static/engine"],
  ["packages/engine/src/practice-check.ts", "the practice library, from the site's static/engine"],
  ["packages/engine/src/node-engine.mjs", "the practice library and the CPU evaluator's library, from the site's static/engine"],
  ["packages/practice/src/botWorker.ts", "the practice bot's libraries, by their URLs in the site's static/engine"],
  ["packages/practice/src/botFormsWorker.ts", "the practice bot's libraries, by their URLs in the site's static/engine"],
  ["packages/storage/src/persist.test.ts", "its own module again, with a query"],
  ["packages/site/src/sound.test.ts", "its own module again, with a query"],
  ["packages/site/src/leaving.test.ts", "its own module again, with a query"],
  ["packages/import/src/carriedFiles.test.ts", "small tools that the test writes in a temporary folder"],
]);

/** The line of `text` that holds the character at `index`, from 1. */
export const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/** The paths that the code in `text` imports, each with its line. */
export function specifiers(text) {
  return [...text.matchAll(SPECIFIER)].map(m =>
    ({ specifier: m[2] ?? m[4] ?? m[6], line: lineOf(text, m.index + m[0].length) }));
}

/** The lines of the code in `text` with a dynamic import of a path that the code computes, but in a comment's line. */
export function computedImports(text) {
  const lines = text.split("\n");
  return [...text.matchAll(COMPUTED)].map(m => lineOf(text, m.index))
    .filter(line => !/^\s*(?:\/\/|\/\*|\*)/.test(lines[line - 1]));
}

/** The package that a bare path names: `@scope/name` or `name`, with no file. */
const packageOf = specifier =>
  specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");

/** Whether `specifier`, imported by the file at `file`, is a site's: a path in `apps` (the folder of the sites), a
 *  bare path that names a package of `sites` (the sites' package names), or a path in SvelteKit's `$lib`. */
export function importsSite(file, specifier, apps, sites) {
  if (specifier.startsWith(".") || isAbsolute(specifier)) {
    const path = relative(apps, resolve(dirname(file), specifier));
    return !(path.startsWith("..") || isAbsolute(path));
  }
  const name = packageOf(specifier);
  return name === "$lib" || sites.has(name);
}

/** Each file under `dir` whose name matches `names` (the files with code by default), but in node_modules, build,
 *  static and the dot folders. The order is the same on every system: Linux lists a folder unsorted. */
export function codeFiles(dir, names = CODE) {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap(entry => {
    const path = join(dir, entry.name), skipped = SKIPPED.has(entry.name) || entry.name.startsWith(".");
    if (entry.isDirectory()) return skipped ? [] : codeFiles(path, names);
    return names.test(entry.name) ? [path] : [];
  });
}

/** `path` from `root`, with forward slashes, as Git and the messages give it. */
export const fromRoot = (root, path) => relative(root, path).replaceAll("\\", "/");

/** The first line of a message from Git or Node: a check reports why it reads every file on one line. */
const firstLine = text => text.trim().split(/\r?\n/)[0] || "no message";

/** The environment of a Git call, without the variables that name a repository (a Git hook sets GIT_DIR): Git finds
 *  the repository from the folder that it runs in. The tests' Git calls use it too. */
export const gitEnv = () => Object.fromEntries(Object.entries(process.env)
  .filter(([name]) => !/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY)$/i.test(name)));

/** The files of `paths` (under `root`) that Git does not ignore, from one `git check-ignore` call at the root: the
 *  files that a checkout holds, and an untracked file that Git does not ignore. A tracked file is never ignored.
 *  - `kept`: the set of the paths to read;
 *  - `readAll`: null, or why the check reads every path (not a work tree, or Git did not run): readAllLine prints it.
 *  The three checks of the packages use it, each with one call for all its files. */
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

/** The line with which the check `name` says that it read every file, and why (gitKept's `readAll`). */
export const readAllLine = (name, readAll) =>
  `${name}: read every file, also those that Git ignores: ${readAll}`;

/** The check of the repository at `root`:
 *  - `refused`: each import in the packages that the check refuses, with its file (from the root) and line: an import
 *    of a site (its `specifier`), or a dynamic import of a path that the code computes (`specifier` null) in a file
 *    that COMPUTED_PATHS does not name;
 *  - `readAll`: null, or why it read the files that Git ignores too (gitKept). */
export function check(root) {
  const apps = join(root, "apps");
  const sites = new Set(gameSites(root).map(s => s.name));
  const { kept, readAll } = gitKept(root, codeFiles(join(root, "packages")));
  const refused = [...kept].flatMap(path => {
    const file = fromRoot(root, path), text = readFileSync(path, "utf8");
    const ofSites = specifiers(text).filter(({ specifier }) => importsSite(path, specifier, apps, sites))
      .map(({ specifier, line }) => ({ file, line, specifier }));
    const computed = COMPUTED_PATHS.has(file) ? [] : computedImports(text).map(line => ({ file, line, specifier: null }));
    return [...ofSites, ...computed];
  });
  return { refused, readAll };
}

if (import.meta.main) {
  const root = process.argv[2] ?? join(import.meta.dirname, "..");
  const { refused, readAll } = check(root);
  if (readAll) console.log(readAllLine("package-imports", readAll));
  for (const { file, line, specifier } of refused)
    console.log(specifier === null
      ? `${file}:${line}: imports a path that the code computes, which this check cannot read. Import a literal ` +
        `path, or name the file in COMPUTED_PATHS (scripts/package-imports.mjs) with what it loads.`
      : `${file}:${line}: imports "${specifier}", a site's. No package imports a site (design 29, item 1).`);
  console.log(refused.length ? `package-imports: ${refused.length} import(s) refused`
                             : "package-imports: no package imports a site, and no other file imports a computed path");
  process.exit(refused.length ? 1 : 0);
}
