// Names the browser specs (apps/hedgeschool/tests) that the commits from BASE to HEAD can touch, each with a line of
// the spec and the reason. A builder names these in the report, in place of a list by memory.
//   node scripts/specs-for.mjs BASE [--head REV]
// It reads commits alone, from the merge base of the two: a change that is not committed is not in it. A spec is named
//   - when the diff changes it, or changes a helper module that it imports;
//   - when it holds a text of a changed line, or a data- attribute there. In a component's markup the CONTEXT lines on
//     each side count as changed too: a spec can find a line by the heading above it. A text matches by its fixed
//     parts, with each run of white space as one space: a value, a line break or a pattern's sign ends no search. A
//     single word, such as a button's "Resign", counts only when it goes away from a changed line of markup.
// The other lines are notes, and the last line counts them. A file that every page of a site uses gives "all of them",
// in words. A text or a helper module that more than MANY specs use names none of them: its note gives the count. A
// moved page or component, and a changed file that the script does not read, have a note too.
// It does not see a change of behaviour: a spec that fails by one, and holds no text of the diff, is not named. It does
// not see a changed class either, nor a text that a spec writes with other capitals (Playwright finds that one). The
// Tests workflow runs every spec, and that run decides. Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { join, posix } from "node:path";
import { parseArgs } from "node:util";
import { parse } from "svelte/compiler";
import { gitEnv } from "./package-css.mjs";
import { specifiers } from "./package-imports.mjs";

const TESTS = "apps/hedgeschool/tests/";
/** The lines on each side of a changed line of markup whose texts count too. */
const CONTEXT = 3;
/** The most specs that a text or a helper module can name. On the last 30 merges of 2026-12-26, limits of 8, 10 and 15
 *  gave a median of 5 specs each, and a longest list of 46, 50 and 50 (docs/decisions/architecture.md). */
export const MANY = 10;
/** The fewest characters of a text that stands inside a longer one. A shorter text matches a whole text only. At 12, a
 *  selector's "Win chance" no longer finds the bar of "Win chance from the engine's search". */
const INSIDE = 8;
/** A file that each page of a site has with no import of it: SvelteKit, Vite or Cloudflare Pages takes it by its place.
 *  The root's package.json and package-lock.json are such files of every site. */
const SITE_WIDE = new RegExp(`^apps/([^/]+)/(?:${[
  /src\/(?:app\.html|hooks(?:\.\w+)?\.ts|routes\/\+layout\.(?:svelte|ts))/, /static\/_(?:headers|routes\.json)/,
  /vite\.config\.ts/, /package\.json/].map(part => part.source).join("|")})$`);

/** Calls `visit` with each node of a syntax tree and the nodes above it. */
function walk(node, visit, parents = []) {
  if (Array.isArray(node)) return node.forEach(n => walk(n, visit, parents));
  if (!node || typeof node !== "object") return;
  if (typeof node.type === "string") visit(node, parents);
  const inner = typeof node.type === "string" ? [...parents, node] : parents;
  for (const [key, value] of Object.entries(node))
    if (key !== "loc" && key !== "parent") walk(value, visit, inner);
}

const plain = text => text.replace(/\s+/g, " ").trim();
/** The fixed parts of a text of a spec: what stands between the signs of a pattern or a selector. */
const fixedParts = text => text.split(/\\[a-z](?:\{[^}]*\})?|[\\[\]{}()*+?|^$"=<>]/i)
  .map(part => plain(part).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""));

/** The texts of `code`, a .svelte file or a module: { text, from, to, markup, spec }, with the first and the last line
 *  of each. `spec` is false for a title of a test and for the message of an `expect`, which no page shows. */
function textsOf(path, code) {
  const svelte = path.endsWith(".svelte");
  const source = svelte ? code : `<script lang="ts">${code.replaceAll("</script", "<_script")}</script>`;
  const starts = [0];
  for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineAt = index => {
    let low = 0, high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= index) low = middle; else high = middle - 1;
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
  walk([tree.instance, tree.module], visit(false));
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
 *  "button" and "move" stand everywhere. "learn_end" and "data-learn" are no plain words. A number is none either. A
 *  text that is `gone` from the page is one as a plain word too, when it is all of `asked`. */
function common(shown, asked, gone) {
  const both = shown === asked || asked.length >= INSIDE && holds(shown, asked) ? asked
    : shown.length >= INSIDE && holds(asked, shown) ? shown : "";
  return (gone && shown === asked || /[^\p{L}\p{N}]/u.test(both)) && /\p{L}{2}/u.test(both) ? both : "";
}

/** The changed files of `diff`, a `git diff -U0 -M`: path -> { old, new, was }. The first two are the numbers of the
 *  changed lines, and `was` is the path before the change. A deleted file keeps its path. A file with no changed line,
 *  such as a moved one or an image, is one of them: it has a header. */
function changedLines(diff) {
  const files = new Map();
  let file;
  for (const line of diff.split("\n")) {
    const name = line.match(/^diff --git a\/(.*) b\/(.*)$/);
    const hunk = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (name) files.set(name[2], file = { old: [], new: [], was: name[1] });
    else if (hunk) {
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
        : specifier.startsWith("#lib/") ? `${site}src/lib/${specifier.slice(5)}`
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

/** What the change can touch: { specs: name -> [{ line, why }], notes: [text] }. `diff` is a `git diff -U0 -M`,
 *  and `before` and `after` are the sources of the two commits (path -> text). */
function specsFor(diff, before, after) {
  const specs = new Map(), notes = [], by = importers(after);
  const name = (spec, line, why) => {
    const file = spec.slice("apps/hedgeschool/".length), reasons = specs.get(file) ?? specs.set(file, []).get(file);
    if (!reasons.some(r => r.why === why)) reasons.push({ line, why });
  };
  const isSpec = path => path.startsWith(TESTS) && path.endsWith(".spec.ts");
  const specsUsing = path => [...reach(path, by)].filter(isSpec);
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
    const users = specsUsing(path);
    for (const { text, from: line, spec } of read(path, code))
      if (spec) for (const part of fixedParts(text)) if (part) asked.push({ part, path, line, users });
  }

  const isPage = path => /^apps\/[^/]+\/src\/routes\/(?:.*\/)?\+page\.svelte$/.test(path);
  const pages = Map.groupBy([...after.keys()].filter(isPage), path => path.split("/")[1]); // a site -> its pages
  const specCount = [...after.keys()].filter(isSpec).length, unread = [];
  const tooMany = `more than ${MANY}: none is named or counted for it`;

  for (const [path, change] of changedLines(diff)) {
    if (/\.(?:test\.\w+|md)$/.test(path)) continue;
    if (path.startsWith(TESTS) && path.endsWith(".ts")) {
      const users = specsUsing(path);
      if (isSpec(path)) {
        if (after.has(path)) name(path, change.new[0] ?? 1, "the diff changes it");
      } else if (users.length && users.length === specCount) notes.push(`${path}: all of them: each spec imports it`);
      else if (users.length > MANY) notes.push(`${path}: ${users.length} specs import it, ${tooMany}`);
      else for (const spec of users) name(spec, 1, `it imports ${path.slice(TESTS.length)}, which the diff changes`);
      continue;
    }
    const used = [...reach(path, by)];
    const sites = [...pages].filter(([site, its]) => !path.includes("/") || its.every(page => used.includes(page))
      || used.some(file => file.match(SITE_WIDE)?.[1] === site)).map(([site]) => site).join(", ");
    if (sites) notes.push(`${path}: all of them: every page of ${sites} uses it`);
    if (!/^(?:apps|packages)\/[^/]+\/src\/.*\.(?:svelte|ts)$/.test(path)) {
      if (!sites) unread.push(path);
      continue;
    }
    if (path !== change.was)
      notes.push(`${path}: moved from ${change.was}: only its changed lines are read, so find its specs yourself`);

    const shown = new Map(); // each text of the changed lines -> its place
    const kept = new Set(), gone = new Set(); // the texts on changed lines of markup: after the change, and only before
    const sides = [[after, path, change.new, ""], [before, change.was, change.old, "the old "]];
    for (const [side, file, lines, old] of sides) {
      const code = side.get(file);
      if (code === undefined || !lines.length) continue;
      const texts = read(file, code), start = Math.min(...texts.filter(t => t.markup).map(t => t.from));
      const inMarkup = lines.filter(line => line >= start);
      for (const { text, from, to, markup } of texts) {
        const key = plain(text), changed = markup ? inMarkup : lines;
        const near = room => changed.some(line => line >= from - room && line <= to + room);
        if (markup && near(0) && !kept.has(key)) (old ? gone : kept).add(key);
        if (!shown.has(key) && near(markup ? CONTEXT : 0)) shown.set(key, `${old}${file}:${from}`);
      }
    }
    const matches = new Map(); // each text in common -> its place, and the specs that hold it, each with its place
    for (const [text, place] of shown)
      for (const { part, path: file, line, users } of asked) {
        const both = common(text, part, gone.has(text));
        if (!both) continue;
        if (!matches.has(both)) matches.set(both, { place, holders: new Map() });
        const { holders } = matches.get(both);
        for (const spec of users) if (!holders.has(spec)) holders.set(spec, { file, line });
      }
    for (const [text, { place, holders }] of matches) {
      if (holders.size > MANY) notes.push(`${place}: ${holders.size} specs hold "${text}", ${tooMany}`);
      else for (const [spec, { file, line }] of holders)
        if (file === spec) name(spec, line, `"${text}" of ${place}`);
        else name(spec, 1, `"${text}" of ${place}, by ${file.slice(TESTS.length)}:${line}`);
    }
  }
  if (unread.length) notes.push(`not read, so find their specs yourself: ${unread.join(", ")}`);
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
    "--src-prefix=a/", "--dst-prefix=b/", from, to,
    "--", "apps", "packages", "package.json", "package-lock.json"]).toString();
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
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    console.log(`specs-for: ${count(specs.size, "spec")} named`
      + (notes.length ? `, and ${count(notes.length, "note")} above to read` : ""));
  } catch (error) {
    console.error(`specs-for: refused: ${error.message}`);
    process.exitCode = 2;
  }
}
