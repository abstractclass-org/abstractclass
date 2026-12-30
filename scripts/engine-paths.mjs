// A deployed engine path never gets other bytes. Each site's static/_headers lets a browser keep a file under
// /engine/:id/:file for a year and never ask again. So when a path gets other bytes, a visitor's browser keeps the old
// file, and the engine's SHA-256 check fails for that visitor. This check reads each version of each site's
// engine.lock.json in Git's history of HEAD, and the lock in the working tree. It fails on a path (the folder and the
// file) of a site's lock now that has two SHA-256s, and names the path and the first commit with each. Two ways lead
// there: an asset replaced in its release under the same tag, and a network exported again under its name.
//
//   node scripts/engine-paths.mjs [ROOT]
//
// The cure is a new path for the new bytes: a new id in the lock, or a new `dir` for a file that has one
// (docs/hosting.md, "A new engine"). Git's history keeps both SHA-256s of the old path for good. So a path that no lock
// has now does not fail: its line says so, and it fails again if a lock takes it back.
//
// Each site is on its own: it has its own address, and two games' releases can have one tag and different files. The
// check needs the whole history. It fails in one line on a shallow clone, and with no version of a lock in the history.
// It does not cover two kinds of file whose SHA-256s are not in the lock: ONNX Runtime's files, whose folder names the
// npm package's version, and the parts of a file too large to serve, whose names hold a hash of their bytes
// (packages/engine/src/stored-files.ts). It exits 1 on a failure. ROOT is the repository's root (the default: this
// script's).
// Tests: node --test "scripts/*.test.mjs"
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gitEnv } from "./package-imports.mjs";

const LOCK = "engine.lock.json";
/** The sites' locks at earlier paths: Hedge School's before the sites had folders (design 26), and Cyanotype's under
 *  the site's first name. */
const FORMER = { [LOCK]: "apps/hedgeschool", [`apps/drawingboard/${LOCK}`]: "apps/cyanotype" };
const WORKING_TREE = "the working tree";

/** A reason why the check cannot run or read a file: it fails the check with this message. */
class Unreadable extends Error {}

/** The output of a git command in `root`, as bytes. Under a Git hook too, it reads `root`'s repository (gitEnv). */
function git(root, args, input) {
  const run = spawnSync("git", ["-C", root, ...args], { env: gitEnv(), input, maxBuffer: 1 << 30 });
  if (run.status !== 0) {
    const why = run.error?.message ?? run.stderr.toString().trim().split("\n")[0];
    throw new Unreadable(`The engine paths are not checked: git ${args[0]} failed: ${why}`);
  }
  return run.stdout;
}

/** The site of the lock at `path`: its folder, `apps/<name>`. */
const siteOf = path => FORMER[path] ?? path.slice(0, -LOCK.length - 1);

/** The files of a lock's text, each with its path under /engine/ and its SHA-256. `name` names the lock in a
 *  failure. */
function lockFiles(text, name) {
  let lock;
  try {
    lock = JSON.parse(text);
  } catch (e) {
    throw new Unreadable(`${name}: not valid JSON: ${e.message}`);
  }
  if (!Array.isArray(lock?.artifacts)) throw new Unreadable(`${name}: it has no list "artifacts".`);
  return lock.artifacts.map(a => {
    const folder = a.dir ?? a.id;
    if (!folder || !a.file || !a.sha256) throw new Unreadable(`${name}: a file with no id, "file" or "sha256".`);
    return { path: `/engine/${folder}/${a.file}`, sha256: a.sha256 };
  });
}

/** Each version of a lock in the history of HEAD, from the oldest: its commit, its path and its text. A merge counts
 *  too, since it can hold a version that neither of its parents has. The options name the form of a merge's changes
 *  and the length of a hash, so that no setting of the user's Git changes them. */
function history(root) {
  if (git(root, ["rev-parse", "--is-shallow-repository"]).toString().trim() !== "false") {
    throw new Unreadable("The engine paths are not checked: this clone is shallow, and the check needs the whole " +
                         "history (git fetch --unshallow, or fetch-depth: 0 in a workflow's checkout).");
  }
  const log = git(root, ["-c", "core.quotePath=false", "-c", "log.showRoot=true", "log", "HEAD", "--reverse",
                         "--topo-order", "--full-history", "--diff-merges=separate", "--raw", "--no-renames",
                         "--diff-filter=d", "--abbrev=8", "--format=%h", "--", LOCK,
                         `:(glob)apps/*/${LOCK}`]).toString();
  const versions = new Map(); // by path and blob, so that each version counts once, at its first commit
  let commit;
  for (const line of log.split("\n").filter(Boolean)) {
    if (!line.startsWith(":")) { commit = line; continue; }
    const [fields, path] = line.split("\t");
    const blob = fields.split(" ")[3];
    if (!versions.has(`${path} ${blob}`)) versions.set(`${path} ${blob}`, { commit, path, blob });
  }
  if (versions.size === 0) {
    throw new Unreadable(`The engine paths are not checked: Git's history of HEAD has no apps/*/${LOCK}.`);
  }
  const list = [...versions.values()];
  const texts = blobs(root, list.map(v => v.blob));
  return list.map(({ commit, path }, i) => ({ commit, path, text: texts[i] }));
}

/** The texts of the blobs `ids` (short ids too), from one git process. For each it gives `<id> blob <size>`, a line
 *  feed, the bytes and a line feed. */
function blobs(root, ids) {
  const out = git(root, ["cat-file", "--batch"], ids.join("\n") + "\n");
  let at = 0;
  return ids.map(() => {
    const end = out.indexOf("\n", at);
    const header = out.subarray(at, end).toString();
    const [, type, bytes] = header.split(" ");
    if (type !== "blob") throw new Unreadable(`The engine paths are not checked: git cat-file gave "${header}".`);
    const size = Number(bytes);
    at = end + 1 + size + 1;
    return out.subarray(end + 1, end + 1 + size).toString();
  });
}

/** The check's result under `root`: whether it passes, and its lines. */
export function check(root) {
  try {
    const sites = new Map(); // each site: its count of versions, its paths (each SHA-256 with its first place), and
                             // the paths of its lock now
    const notes = [];
    const siteAt = path => {
      const site = siteOf(path);
      if (!sites.has(site)) sites.set(site, { versions: 0, paths: new Map(), now: new Set() });
      return sites.get(site);
    };
    const add = (site, { path, sha256 }, place) => {
      if (!site.paths.has(path)) site.paths.set(path, new Map());
      const places = site.paths.get(path);
      if (!places.has(sha256)) places.set(sha256, place);
    };
    for (const { commit, path, text } of history(root)) {
      const site = siteAt(path);
      let files;
      try {
        files = lockFiles(text, `${path} at ${commit}`);
      } catch (e) {
        // No site was built from such a lock, and no later commit can mend it.
        if (!(e instanceof Unreadable)) throw e;
        notes.push(`Not read: ${e.message}`);
        continue;
      }
      site.versions++;
      for (const file of files) add(site, file, commit);
    }
    for (const found of globSync(`apps/*/${LOCK}`, { cwd: root }).sort()) {
      const path = found.replaceAll("\\", "/");
      const site = siteAt(path);
      for (const file of lockFiles(readFileSync(join(root, path), "utf8"), path)) {
        add(site, file, WORKING_TREE);
        site.now.add(file.path);
      }
    }

    const failures = [], passes = [];
    for (const [name, { versions, paths, now }] of sites) {
      const changed = [...paths].filter(([, places]) => places.size > 1);
      for (const [path, places] of changed) {
        const list = [...places].map(([sha256, place]) => `${sha256} (${place})`).join(", ");
        if (now.has(path)) {
          failures.push(`${name}: ${path} has ${places.size} SHA-256s: ${list}. A browser keeps the first file for a ` +
                        "year: give the new bytes a new path (docs/hosting.md, \"A new engine\").");
        } else {
          notes.push(`${name}: ${path} had ${places.size} SHA-256s: ${list}. The site's lock does not have it now.`);
        }
      }
      if (!changed.some(([path]) => now.has(path))) {
        passes.push(`${name}: ${paths.size} engine paths in ${versions} versions of its lock, and no path of the ` +
                    "lock now has two SHA-256s.");
      }
    }
    return { ok: failures.length === 0, lines: [...passes, ...notes, ...failures] };
  } catch (e) {
    if (e instanceof Unreadable) return { ok: false, lines: [e.message] };
    throw e;
  }
}

if (import.meta.main) {
  const [root = join(import.meta.dirname, ".."), ...rest] = process.argv.slice(2);
  if (rest.length > 0) { console.error("usage: node scripts/engine-paths.mjs [ROOT]"); process.exit(2); }
  const { ok, lines } = check(root);
  for (const line of lines) (ok ? console.log : console.error)(line);
  process.exit(ok ? 0 : 1);
}
