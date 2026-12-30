import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { check } from "./engine-paths.mjs";
import { gitEnv } from "./package-imports.mjs";

const script = join(import.meta.dirname, "engine-paths.mjs");
const X = "apps/x/engine.lock.json";

/** Git in the folder `cwd`, with none of the machine's own settings, and with `input` on its standard input. Without
 *  gitEnv, a run under a Git hook would write these commits over the branch `dev` of the hook's repository. */
function git(cwd, args, input) {
  const run = spawnSync("git", args, {
    cwd, input, encoding: "utf8", env: { ...gitEnv(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });
  assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
}

/** A folder of its own, removed after the test. */
function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "engine-paths-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

/** A lock's text with one file for each path of `files` ({ "engine-1/a.wasm": SHA-256 }). */
const lock = files => JSON.stringify({
  artifacts: Object.entries(files).map(([path, sha256]) => {
    const [id, file] = path.split("/");
    return { id, file, sha256 };
  }),
});

function write(root, path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A new repository with a commit for each of `commits`, the last one in its working tree. A commit is its files
 *  ({ path: text, or null for a file to delete }) on the commit before, or [its files, the numbers of its parents from
 *  1]. Returns its folder and the commits' short hashes. One git process writes them all (git fast-import): a process
 *  for each step made these tests slow on Windows. */
function repository(t, ...commits) {
  const root = folder(t);
  git(root, ["init", "--quiet", "--initial-branch=dev"]);
  const data = text => `data ${Buffer.byteLength(text)}\n${text}\n`;
  const stream = commits.map((commit, i) => {
    const [files, ...parents] = Array.isArray(commit) ? commit : [commit, ...(i > 0 ? [i] : [])];
    return `commit refs/heads/dev\nmark :${i + 1}\ncommitter Test <test@example.com> ${i + 1} +0000\n` +
      data("A lock") +
      parents.map((parent, k) => `${k === 0 ? "from" : "merge"} :${parent}\n`).join("") +
      Object.entries(files).map(([path, text]) =>
        text === null ? `D ${path}\n` : `M 100644 inline ${path}\n${data(text)}`).join("");
  });
  git(root, ["fast-import", "--quiet", "--force", "--export-marks=.git/marks"], stream.join(""));
  const last = commits.at(-1);
  for (const [path, text] of Object.entries(Array.isArray(last) ? last[0] : last)) {
    if (text !== null) write(root, path, text);
  }
  const marks = readFileSync(join(root, ".git/marks"), "utf8").trim().split("\n").map(line => line.slice(1).split(" "));
  const hashes = [];
  for (const [mark, hash] of marks) hashes[mark - 1] = hash.slice(0, 8);
  return { root, hashes };
}

test("a history where each path keeps its SHA-256 passes", t => {
  const { root } = repository(t, { [X]: lock({ "engine-1/a.wasm": "aa" }) },
                              { [X]: lock({ "engine-2/a.wasm": "bb", "net/model.bin": "cc" }) });
  assert.deepEqual(check(root), {
    ok: true,
    lines: ["apps/x: 3 engine paths in 2 versions of its lock, and no path of the lock now has two SHA-256s."],
  });
});

test("a path with two SHA-256s fails, with the path and the first commit of each", t => {
  const { root, hashes } = repository(t, { [X]: lock({ "engine-1/a.wasm": "aa" }) },
                                      { [X]: lock({ "engine-1/a.wasm": "aa", "net/model.bin": "cc" }) },
                                      { [X]: lock({ "engine-1/a.wasm": "bb", "net/model.bin": "cc" }) });
  const run = spawnSync(process.execPath, [script, root], { encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, "");
  assert.equal(run.stderr.trim().split("\n").length, 1);
  assert.ok(run.stderr.startsWith(
    `apps/x: /engine/engine-1/a.wasm has 2 SHA-256s: aa (${hashes[0]}), bb (${hashes[2]}). `), run.stderr);
});

test("a path that goes back to its first bytes fails too", t => {
  const { root } = repository(t, { [X]: lock({ "n/m": "aa" }) }, { [X]: lock({ "n/m": "bb" }) },
                              { [X]: lock({ "n/m": "aa" }) });
  assert.equal(check(root).ok, false);
});

test("a change that is not committed yet fails, and names the working tree", t => {
  const { root, hashes } = repository(t, { [X]: lock({ "n/m": "aa" }) });
  write(root, X, lock({ "n/m": "bb" }));
  const { ok, lines } = check(root);
  assert.equal(ok, false);
  assert.match(lines.at(-1), new RegExp(`aa \\(${hashes[0]}\\), bb \\(the working tree\\)`));
});

test("new bytes on a new path cure it, and the old path stays in a line", t => {
  const { root, hashes } = repository(t, { [X]: lock({ "n/m": "aa" }) }, { [X]: lock({ "n/m": "bb" }) },
                                      { [X]: lock({ "n-2/m": "bb" }) });
  const { ok, lines } = check(root);
  assert.equal(ok, true);
  assert.equal(lines.at(-1), `apps/x: /engine/n/m had 2 SHA-256s: aa (${hashes[0]}), bb (${hashes[1]}). The site's ` +
                             "lock does not have it now.");
  write(root, X, lock({ "n/m": "bb" }));
  assert.equal(check(root).ok, false);
});

test("a file's dir is its folder, before its id", t => {
  const file = (id, sha256) => JSON.stringify({ artifacts: [{ id, dir: "lib", file: "a.mjs", sha256 }] });
  const { root } = repository(t, { [X]: file("one", "aa") }, { [X]: file("two", "bb") });
  assert.match(check(root).lines.at(-1), /^apps\/x: \/engine\/lib\/a\.mjs has 2 SHA-256s/);
});

test("two sites can have one path with different bytes", t => {
  const { root } = repository(t, { [X]: lock({ "n/m": "aa" }), "apps/y/engine.lock.json": lock({ "n/m": "bb" }) });
  assert.equal(check(root).ok, true);
});

test("a site's lock at its earlier path counts for the site", t => {
  for (const [former, now] of [["engine.lock.json", "apps/hedgeschool"],
                               ["apps/drawingboard/engine.lock.json", "apps/cyanotype"]]) {
    const { root } = repository(t, { [former]: lock({ "n/m": "aa" }) },
                                { [former]: null, [`${now}/engine.lock.json`]: lock({ "n/m": "bb" }) });
    const { ok, lines } = check(root);
    assert.equal(ok, false);
    assert.ok(lines.at(-1).startsWith(`${now}: /engine/n/m has 2 SHA-256s`), lines.at(-1));
  }
});

test("a version on a merged branch counts, and so does one that only the merge has", t => {
  const { root, hashes: [base, side, , merge] } = repository(
    t, { [X]: lock({ "n/m": "aa" }) }, [{ [X]: lock({ "n/m": "bb" }) }, 1], [{ other: "text" }, 1],
    [{ [X]: lock({ "n/m": "cc" }) }, 3, 2]);
  git(root, ["config", "log.diffMerges", "off"]); // a user's setting that hides a merge's changes from git log
  const line = check(root).lines.at(-1);
  for (const place of [`aa (${base})`, `bb (${side})`, `cc (${merge})`]) assert.ok(line.includes(place), line);
});

test("a shallow clone fails in one line", t => {
  const { root } = repository(t, { [X]: lock({ "n/m": "aa" }) }, { [X]: lock({ "n/m": "bb" }) });
  const clone = join(folder(t), "clone");
  git(root, ["clone", "--quiet", "--depth=1", pathToFileURL(root).href, clone]);
  const run = spawnSync(process.execPath, [script, clone], { encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^The engine paths are not checked: this clone is shallow, .*\n$/);
});

test("the check reads its root's repository, not the one that a Git hook names in GIT_DIR", t => {
  const { root } = repository(t, { [X]: lock({ "n/m": "aa" }) });
  const other = repository(t, { [X]: lock({ "n/m": "aa" }) }, { [X]: lock({ "n/m": "bb" }) });
  const run = spawnSync(process.execPath, [script, root], {
    encoding: "utf8", env: { ...process.env, GIT_DIR: join(other.root, ".git") },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^apps\/x: 1 engine path/);
});

test("a folder that is no repository, and a history with no lock, fail in one line", t => {
  const none = check(folder(t));
  assert.equal(none.ok, false);
  assert.equal(none.lines.length, 1);
  assert.match(none.lines[0], /^The engine paths are not checked: git rev-parse failed: /);
  const { root } = repository(t, { other: "text" });
  assert.deepEqual(check(root), {
    ok: false, lines: ["The engine paths are not checked: Git's history of HEAD has no apps/*/engine.lock.json."],
  });
});

test("a lock that is not JSON fails now, and is only named in the history", t => {
  const { root, hashes } = repository(t, { [X]: "<<<<<<<" });
  assert.match(check(root).lines[0], /^apps\/x\/engine\.lock\.json: not valid JSON: /);
  write(root, X, lock({ "n/m": "aa" }));
  const { ok, lines } = check(root);
  assert.equal(ok, true);
  assert.ok(lines.at(-1).startsWith(`Not read: ${X} at ${hashes[0]}: not valid JSON: `), lines.at(-1));
});
