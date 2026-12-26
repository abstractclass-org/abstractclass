// Names the browser specs (apps/hedgeschool/tests) that the commits from BASE to HEAD can touch, each with a line of
// the spec and the reason. A builder names these in the report, in place of a list by memory.
//   node scripts/specs-for.mjs BASE [--head REV]
// It reads commits alone, from the merge base of the two: a change that is not committed is not in it. A spec is named
//   - when the diff changes it, or changes a helper module that it imports;
//   - when it holds a text of a changed line, or a data- attribute there. In a component's markup the CONTEXT lines on
//     each side count as changed too: a spec can find a line by the heading above it. A text matches by its fixed
//     parts, with each run of white space as one space: a value, a line break or a pattern's sign ends no search.
// A text that more than MANY specs hold names none of them: the output gives the text and the count. A file that every
// page of a site imports gives "all of them", in words.
// It does not see a change of behaviour: a spec that fails by one, and holds no text of the diff, is not named. The
// Tests workflow runs every spec, and that run decides. Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { join, posix } from "node:path";
import { parseArgs } from "node:util";
import { parse } from "svelte/compiler";
import { gitEnv } from "./package-css.mjs";
import { specifiers } from "./package-imports.mjs";

const TESTS = "apps/hedgeschool/tests/";
/** The lines on each side of a changed line of markup whose texts count too. */
export const CONTEXT = 3;
/** The most specs that a text or a helper module can name. On the last 30 merges of 2026-12-26, limits of 8, 10 and 15
 *  gave a median of 4.5 specs each, and a longest list of 45, 49 and 49 (docs/decisions/architecture.md). */
export const MANY = 10;
/** The fewest characters of a text that stands inside a longer one. A shorter text matches a whole text only. At 12, a
 *  selector's "Win chance" no longer finds the bar of "Win chance from the engine's search". */
const INSIDE = 8;

/** Calls `visit` with each node of a syntax tree and the nodes above it. */
function walk(node, visit, parents = []) {
  if (Array.isArray(node)) return node.forEach(n => walk(n, visit, parents));
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") visit(node, parents);
  const inner = typeof node.type === "string" ? [...parents, node] : parents;
  for (const [key, value] of Object.entries(node))
    if (key !== "loc" && key !== "parent" && value && typeof value === "object") walk(value, visit, inner);
}

const plain = text => text.replace(/\s+/g, " ").trim();
/** The fixed parts of a text of a spec: what stands between the signs of a pattern or a selector. */
const fixedParts = text => text.split(/\\[a-z](?:\{[^}]*\})?|[\\[\]{}()*+?|^$"=<>]/i)
  .map(part => plain(part).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));

/** The texts of `code`, a .svelte file or a module: { text, from, to, markup, spec }, with the first and the last line
 *  of each. `spec` is false for a title of a test and for the message of an `expect`, which no page shows. */
export function textsOf(path, code) {
  const svelte = path.endsWith(".svelte");
  const source = svelte ? code : `<script lang="ts">${code.replaceAll("</script", "<_script")}</script>`;
  const shift = svelte ? 0 : '<script lang="ts">'.length;
  const starts = [0];
  for (let i = code.indexOf("\n"); i >= 0; i = code.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineAt = index => {
    let low = 0, high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= index - shift) low = middle; else high = middle - 1;
    }
    return low + 1;
  };
  const found = [], tree = parse(source, { modern: true });
  const add = (markup, text, node, spec = true) =>
    found.push({ text, from: lineAt(node.start), to: lineAt(Math.max(node.start, node.end - 1)), markup, spec });
  // A title of a test, or the message of an `expect`: no page shows it
  const said = (node, call) => {
    if (call?.type !== "CallExpression") return false;
    const name = source.slice(call.callee.start, call.callee.end);
    return /^test\b/.test(name) && call.arguments[0] === node || name === "expect" && call.arguments[1] === node;
  };
  const visit = markup => (node, parents) => {
    if (parents.some(p => p.type === "Attribute" && p.name === "class")) return;
    const parent = parents.at(-1);
    if (node.type === "Attribute" && node.name.startsWith("data-")) add(markup, node.name, node);
    else if (node.type === "Text") add(markup, node.data, node);
    else if (node.type === "TemplateElement")
      add(markup, node.value.cooked ?? node.value.raw, node, !said(parent, parents.at(-2)));
    else if (node.type === "Literal" && node.regex) add(markup, node.regex.pattern, node);
    else if (node.type === "Literal" && typeof node.value === "string" && !/^(?:Import|Export)/.test(parent?.type))
      add(markup, node.value, node, !said(node, parent));
  };
  walk(tree.instance, visit(false));
  walk(tree.module, visit(false));
  walk(tree.fragment, visit(true));
  return found;
}

const isWord = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);
/** Whether `text` holds `part` in whole words. */
function holds(text, part) {
  for (let i = text.indexOf(part); i >= 0; i = text.indexOf(part, i + 1))
    if (!isWord(text[i - 1]) && !isWord(text[i + part.length])) return true;
  return false;
}
/** The text that `shown`, of a page, and `asked`, a fixed part of a spec, have in common, or "". A plain word is none:
 *  "button" and "move" stand everywhere. "learn_end" and "data-learn" are no plain words. A number is none either. */
function common(shown, asked) {
  const both = shown === asked || asked.length >= INSIDE && holds(shown, asked) ? asked
    : shown.length >= INSIDE && holds(asked, shown) ? shown : "";
  return /[^\p{L}\p{N}]/u.test(both) && /\p{L}{2}/u.test(both) ? both : "";
}

/** The changed lines of each file of `diff`, a `git diff -U0`: path -> { old, new, was }. The first two are arrays of
 *  line numbers, and `was` is the file's path before the change (null: a new file). A deleted file keeps its path. */
export function changedLines(diff) {
  const files = new Map();
  let file, was;
  for (const line of diff.split("\n")) {
    const name = line.match(/^(---|\+\+\+) (?:[ab]\/(.*?)|\/dev\/null)\t?$/);
    const hunk = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (line.startsWith("diff --git ")) file = undefined;
    else if (name && !file?.hunks) {
      if (name[1] === "---") was = name[2] ?? null;
      else files.set(name[2] ?? was, file = { old: [], new: [], was, hunks: false });
    } else if (hunk && file) {
      file.hunks = true;
      const [, from, count = "1", to, added = "1"] = hunk;
      for (let i = 0; i < +count; i++) file.old.push(+from + i);
      for (let i = 0; i < +added; i++) file.new.push(+to + i);
    }
  }
  return files;
}

/** The files that import each file of `sources` (path -> text), as path -> [paths]. */
function importers(sources) {
  const by = new Map();
  for (const [path, text] of sources) {
    for (const { specifier } of specifiers(text)) {
      const site = path.match(/^apps\/[^/]+\//)?.[0], shared = specifier.match(/^@abstractclass\/([^/]+)\/(.+)$/);
      const to = specifier.startsWith(".") ? posix.join(posix.dirname(path), specifier)
        : specifier.startsWith("$lib/") ? `${site}src/lib/${specifier.slice(5)}`
        : shared ? `packages/${shared[1]}/src/${shared[2]}` : null;
      const file = to && [to, `${to}.ts`, `${to}/index.ts`].find(f => sources.has(f));
      if (file) by.set(file, [...(by.get(file) ?? []), path]);
    }
  }
  return by;
}
/** `path` and each file that imports it, itself or through others. */
function reach(path, by) {
  const seen = new Set([path]);
  for (const file of seen) for (const next of by.get(file) ?? []) seen.add(next);
  return seen;
}

/** What the change can touch: { specs: name -> [{ line, why }], notes: [text] }. `diff` is a `git diff -U0`, and
 *  `before` and `after` are the sources of the two commits (path -> text). */
export function specsFor(diff, before, after) {
  const specs = new Map(), notes = [], by = importers(after);
  const name = (spec, line, why) => {
    const file = spec.slice(TESTS.length), reasons = specs.get(file) ?? specs.set(file, []).get(file);
    if (!reasons.some(r => r.why === why)) reasons.push({ line, why });
  };
  const isSpec = path => path.startsWith(TESTS) && path.endsWith(".spec.ts");
  const read = (path, code) => {
    try {
      return textsOf(path, code);
    } catch (error) {
      notes.push(`${path}: not read (${String(error.message).split("\n")[0]})`);
      return [];
    }
  };

  // The texts of the specs and of their helper modules, each with the specs that hold it
  const asked = [];
  for (const [path, code] of after) {
    if (!path.startsWith(TESTS) || !path.endsWith(".ts")) continue;
    const users = [...reach(path, by)].filter(isSpec);
    for (const { text, from: line, spec } of read(path, code))
      if (spec) for (const part of fixedParts(text)) if (part) asked.push({ part, path, line, users });
  }

  const pages = new Map(); // a site's folder -> its pages
  for (const path of after.keys()) {
    const site = path.match(/^apps\/([^/]+)\/src\/routes\/(?:.*\/)?\+page\.svelte$/)?.[1];
    if (site) pages.set(site, [...(pages.get(site) ?? []), path]);
  }

  for (const [path, change] of changedLines(diff)) {
    if (path.startsWith(TESTS)) {
      if (!path.endsWith(".ts")) continue;
      const users = [...reach(path, by)].filter(isSpec), all = [...after.keys()].filter(isSpec).length;
      if (isSpec(path)) {
        if (after.has(path)) name(path, change.new[0] ?? 1, "the diff changes it");
      } else if (users.length && users.length === all) notes.push(`${path}: each spec imports it: all of them`);
      else if (users.length > MANY) notes.push(`${path}: ${users.length} specs import it`);
      else for (const spec of users) name(spec, 1, `it imports ${path.slice(TESTS.length)}, which the diff changes`);
      continue;
    }
    if (!/^(?:apps|packages)\/[^/]+\/src\//.test(path) || /\.test\.ts$/.test(path)) continue;
    const used = reach(path, by), isLayout = f => /\/src\/routes\/\+layout\.(?:svelte|ts)$/.test(f);
    const everywhere = [...pages].filter(([site, all]) => all.every(page => used.has(page))
      || [...used].some(f => isLayout(f) && f.startsWith(`apps/${site}/`))).map(([site]) => site);
    if (everywhere.length) notes.push(`${path}: every page of ${everywhere.join(", ")} imports it: all of them`);
    if (!/\.(?:svelte|ts)$/.test(path)) continue;

    const shown = new Map(); // each text of the changed lines -> its place
    const sides = [[after, path, change.new, ""], [before, change.was, change.old, "the old "]];
    for (const [side, file, lines, old] of sides) {
      const code = side.get(file);
      if (code === undefined || !lines.length) continue;
      const texts = read(file, code), start = Math.min(...texts.filter(t => t.markup).map(t => t.from));
      const inMarkup = lines.filter(line => line >= start);
      for (const { text, from, to, markup } of texts) {
        const room = markup ? CONTEXT : 0, changed = markup ? inMarkup : lines;
        if (!shown.has(plain(text)) && changed.some(line => line >= from - room && line <= to + room))
          shown.set(plain(text), `${old}${file}:${from}`);
      }
    }
    const matches = new Map(); // each text in common -> its place, and the specs that hold it, each with its place
    for (const [text, place] of shown)
      for (const { part, path: file, line, users } of asked) {
        const both = common(text, part);
        if (!both) continue;
        if (!matches.has(both)) matches.set(both, { place, holders: new Map() });
        const { holders } = matches.get(both);
        for (const spec of users) if (!holders.has(spec)) holders.set(spec, { file, line });
      }
    for (const [text, { place, holders }] of matches) {
      if (holders.size > MANY) notes.push(`${place}: ${holders.size} specs hold "${text}"`);
      else for (const [spec, { file, line }] of holders)
        if (file === spec) name(spec, line, `"${text}" of ${place}`);
        else name(spec, 1, `"${text}" of ${place}, by ${file.slice(TESTS.length)}:${line}`);
    }
  }
  return { specs: new Map([...specs].sort(([a], [b]) => a < b ? -1 : 1)), notes };
}

/** Git's output. It throws Git's own message when the call fails. */
function git(root, args, input) {
  const { status, stdout, stderr, error } = spawnSync("git", args,
    { cwd: root, input, env: gitEnv(), maxBuffer: 2 ** 30 });
  if (error || status !== 0) throw new Error(`git ${args[0]}: ${error?.message ?? stderr.toString().trim()}`);
  return stdout;
}
/** The sources of apps/ and packages/ at `rev`, as path -> text. */
function sourcesAt(root, rev) {
  const paths = git(root, ["ls-tree", "-r", "--name-only", "-z", rev, "apps", "packages"]).toString().split("\0")
    .filter(path => /\.(?:svelte|ts|css)$/.test(path) && !path.endsWith(".d.ts"));
  const all = git(root, ["cat-file", "--batch"], paths.map(path => `${rev}:${path}\n`).join(""));
  const sources = new Map();
  let at = 0;
  for (const path of paths) {
    const end = all.indexOf("\n", at), size = Number(all.toString("utf8", at, end).split(" ")[2]);
    sources.set(path, all.toString("utf8", end + 1, end + 1 + size));
    at = end + size + 2;
  }
  return sources;
}
/** specsFor() for the commits from `base` to `head` in the repository at `root`. */
export function specsOf(root, base, head = "HEAD") {
  const from = git(root, ["merge-base", base, head]).toString().trim();
  const to = git(root, ["rev-parse", `${head}^{commit}`]).toString().trim();
  const diff = git(root, ["-c", "core.quotePath=false", "diff", "-U0", "--no-ext-diff", "--no-color", "-M",
    "--src-prefix=a/", "--dst-prefix=b/", from, to, "--", "apps", "packages"]).toString();
  return specsFor(diff, sourcesAt(root, from), sourcesAt(root, to));
}

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { head: { type: "string" } } });
    if (positionals.length !== 1) throw new Error("give one BASE, such as origin/dev");
    const { specs, notes } = specsOf(join(import.meta.dirname, ".."), positionals[0], values.head);
    for (const [spec, reasons] of specs)
      for (const { line, why } of reasons) console.log(`${spec}:${line}: ${why}`);
    for (const note of notes) console.log(note);
    console.log(`specs-for: ${specs.size} ${specs.size === 1 ? "spec" : "specs"}`);
  } catch (error) {
    console.error(`specs-for: refused: ${error.message}`);
    process.exitCode = 2;
  }
}
