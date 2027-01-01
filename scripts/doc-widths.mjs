// The documents and the code's comments wrap at 120 characters (docs/working-notes.md). This check refuses an added
// line over 120 between two commits, in Markdown, and in code (CODE) where the line holds a comment alone. The
// Documents workflow (.github/workflows/docs.yml) runs it on the pushed range, planning's scripts/sites-checks on a
// branch's range, and the hook .githooks/pre-commit on the commit that the index holds, before Git makes it.
//   node scripts/doc-widths.mjs <from> [<to>]     (<to>: HEAD by default)
//   node scripts/doc-widths.mjs --staged          (the index against HEAD; it prints nothing when it passes)
// A line may be longer where it cannot wrap: a table row, a line in a code block, or a line whose length comes from
// URLs (a link's target, `<https://…>`, a bare URL). The text around a URL still counts. A moved file's lines are not
// added. Code, markup, strings and test titles keep their own lengths, and so does a comment after code on its line.
// A file whose first line says "do not edit" is generated: its comments do not count.
// On GitHub, a range's comment lines are named and refuse nothing: the range is on dev already, and it can hold a
// branch from before the rule of the comments. The hook and sites-checks refuse them before the push.
// scripts/owner-steps.mjs imports `prose` and `LINK_TARGET` from here. Import no file of the repository here:
// scripts/pre-commit.test.sh copies this file alone. The planning repository's .githooks/pre-commit has Markdown's
// rules in sh, for engines/: change it with them.
// Tests: node --test "scripts/*.test.mjs"
import { execFileSync } from "node:child_process";

export const WIDTH = 120;

/** The code whose comments count, as Git's pathspecs. */
const CODE = ["*.ts", "*.mjs", "*.js", "*.svelte", "*.css"];

/** The line's length in characters (code points), as an editor counts them. */
export const chars = s => [...s].length;

/** A link's target, `](…)` with no space in it. Replace it to read a link's text alone. */
export const LINK_TARGET = /\]\([^)\s]*\)/g;

const FENCE = /^\s*(`{3,}|~{3,})/;

/** The lines of a Markdown text, without their `\r`, with each line of a fenced code block, its fences too, empty. A
 *  fence closes at a fence of its own character, at least as long, with nothing after it. */
export function prose(text) {
  let fence = null;
  return text.split("\n").map(raw => {
    const line = raw.replace(/\r$/, "");
    const mark = line.match(FENCE)?.[1];
    if (!fence) {
      if (!mark) return line;
      fence = mark;
    } else if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length)) {
      fence = null;
    }
    return "";
  });
}

/** The lines of a code file, without their `\r`, with each line that holds more than a comment empty. A line is read
 *  from its start, with no parser: a line of a template string that starts as a comment counts as one too. */
export function comments(text, path) {
  const lines = text.split("\n").map(raw => raw.replace(/\r$/, ""));
  if (/do not edit/i.test(lines[0])) return lines.map(() => "");
  const marks = [["/*", "*/"]];
  if (path.endsWith(".svelte")) marks.push(["<!--", "-->"]);
  let end = null; // what closes the open comment
  return lines.map(line => {
    let rest = line.trim();
    while (rest) {
      if (end) {
        const at = rest.indexOf(end);
        if (at < 0) return line;
        rest = rest.slice(at + end.length).trim();
        end = null;
      } else if (rest.startsWith("//") && !path.endsWith(".css")) {
        return line;
      } else {
        const mark = marks.find(([open]) => rest.startsWith(open));
        if (!mark) return "";
        rest = rest.slice(mark[0].length);
        end = mark[1];
      }
    }
    return line;
  });
}

const withoutUrls = line =>
  line.replace(LINK_TARGET, "]()").replace(/<https?:\/\/[^>\s]*>/g, "<>").replace(/https?:\/\/\S*/g, "");

/** The added lines (numbers from 1) of a text that are over the width and can wrap. `read` gives the lines that
 *  count. */
export function overlong(text, added, read = prose) {
  const found = [];
  read(text).forEach((line, i) => {
    if (!added.has(i + 1) || line.trimStart().startsWith("|") || chars(withoutUrls(line)) <= WIDTH) return;
    found.push({ line: i + 1, chars: chars(line) });
  });
  return found;
}

/** Each file's added lines (their text by their number from 1), from `git diff --unified=0 --no-prefix`. A `+++` line
 *  names the file only in the header between `diff --git` and the first hunk: in a hunk, it is an added line that
 *  starts with `++`. Git ends a path that has a space with a tab. */
export function addedLines(diff) {
  const files = new Map();
  let lines = null;
  let header = false;
  let n = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) {
      header = true;
      lines = null;
      continue;
    }
    if (header && line.startsWith("+++ ")) {
      const path = line.slice(4).replace(/\t$/, "");
      lines = path === "/dev/null" ? null : new Map();
      if (lines) files.set(path, lines);
      continue;
    }
    const hunk = line.match(/^@@ -\S+ \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      header = false;
      n = Number(hunk[1]);
    } else if (!header && lines && line.startsWith("+")) lines.set(n++, line.slice(1));
  }
  return files;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const staged = args[0] === "--staged";
  const [from, to = "HEAD"] = staged ? [] : args;
  if (!staged && !from) {
    console.error("usage: node scripts/doc-widths.mjs <from> [<to>] | --staged");
    process.exit(2);
  }
  const git = (...args) =>
    execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  // The index's files: `git show :<path>`. A commit with -a has its own index, which GIT_INDEX_FILE names for git.
  const diff = git("diff", "--unified=0", "--no-prefix", "--no-color", "--no-ext-diff", "--no-textconv",
    "--find-renames", ...(staged ? ["--cached"] : [from, to]), "--", "*.md", ...CODE);
  const files = addedLines(diff);
  let count = 0;
  let refused = 0;
  let named = 0;
  for (const [path, added] of files) {
    count += added.size;
    if (![...added.values()].some(line => chars(line) > WIDTH)) continue; // no git for a file with no long line
    const markdown = path.endsWith(".md");
    const read = markdown ? prose : text => comments(text, path);
    for (const { line, chars: n } of overlong(git("show", staged ? `:${path}` : `${to}:${path}`), added, read)) {
      console.log(`${path}:${line}: ${n} characters (at most ${WIDTH})${markdown ? "" : " in a comment"}`);
      if (markdown || staged || !process.env.GITHUB_ACTIONS) refused++;
      else named++;
    }
  }
  const range = staged ? "the staged changes" : `${from}..${to}`;
  if (refused) {
    console.log(`doc-widths: FAIL ${refused} added lines over ${WIDTH} characters in ${range}`);
    console.log(staged ? `doc-widths: no commit. Wrap the lines at ${WIDTH} characters, stage them, then commit again.`
      : `doc-widths: wrap the lines at ${WIDTH} characters, and commit them.`);
  } else if (!staged) {
    if (named) console.log(`doc-widths: wrap the ${named} comment lines above in a next commit: they refuse nothing here`);
    console.log(`doc-widths: PASS ${count} added lines in ${files.size} files of Markdown and code in ${range}`);
  }
  process.exit(refused ? 1 : 0);
}
