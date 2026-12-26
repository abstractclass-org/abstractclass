// The refusal of a checkout with no finished npm install of its own (installed.mjs), and the commands that make it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { installFault } from "./installed.mjs";

const REPO = join(import.meta.dirname, "..");
const MEND = "npm ci --prefer-offline --no-audit --no-fund";
const LOCK = {
  "": { workspaces: ["packages/*"] },
  "packages/site": { name: "@abstractclass/site", dependencies: { vite: "8.0.0" } },
  "node_modules/@abstractclass/site": { resolved: "packages/site", link: true },
  "node_modules/vite": { version: "8.0.0", integrity: "sha512-a", dev: true },
  "node_modules/vite/node_modules/nested": { version: "1.0.0", integrity: "sha512-b" },
  "node_modules/fsevents": { version: "2.3.3", integrity: "sha512-c", optional: true, os: ["darwin"] },
};
/** npm's hidden file after a right install on Windows or Linux: no root entry, and no package for macOS. */
const { "": _root, "node_modules/fsevents": _mac, ...INSTALLED } = LOCK;

function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof text === "string" ? text : JSON.stringify({ packages: text }));
  }
}

/** A checkout with LOCK and the other `files`, removed after the test. */
function checkout(t, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "installed-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, { "package-lock.json": LOCK, ...files });
  return root;
}
const HIDDEN = "node_modules/.package-lock.json";
const without = path => Object.fromEntries(Object.entries(INSTALLED).filter(([p]) => p !== path));

const UNFINISHED = {
  "no install": {},
  "a half install: packages, and not npm's last file": { "node_modules/vite/package.json": "{}" },
  "an install cut while npm wrote its last file": { [HIDDEN]: '{"packages": {' },
};
for (const [name, files] of Object.entries(UNFINISHED)) {
  test(`${name} is refused`, t => {
    const root = checkout(t, files);
    assert.equal(installFault(root), `no finished npm install here (${HIDDEN}). Run in ${root}: ${MEND}`);
  });
}

const OLD = {
  "another version": ["node_modules/vite", { ...INSTALLED, "node_modules/vite": { version: "7.0.0" } }],
  "a package that the lock added": ["node_modules/vite", without("node_modules/vite")],
  "a workspace that the lock added": ["node_modules/@abstractclass/site", without("node_modules/@abstractclass/site")],
  "a nested package that the lock added":
    ["node_modules/vite/node_modules/nested", without("node_modules/vite/node_modules/nested")],
  "a package that the lock took away":
    ["node_modules/gone", { ...INSTALLED, "node_modules/gone": { version: "1.0.0" } }],
};
for (const [name, [path, installed]] of Object.entries(OLD)) {
  test(`an old install is refused: ${name}`, t => {
    const root = checkout(t, { [HIDDEN]: installed });
    assert.equal(installFault(root),
                 `the npm install here is not package-lock.json's (${path}). Run in ${root}: ${MEND}`);
  });
}

test("a right install passes, with a package for another system left out", t => {
  assert.equal(installFault(checkout(t, { [HIDDEN]: INSTALLED })), undefined);
});

test("a change of the lock that changes no installed package passes", t => {
  const lock = structuredClone(LOCK);
  lock["packages/site"].dependencies.nested = "1.0.0";
  delete lock["node_modules/vite"].dev;
  assert.equal(installFault(checkout(t, { "package-lock.json": lock, [HIDDEN]: INSTALLED })), undefined);
});

/** Runs `script` in `root`, from its own folder's parent, as people run the sites' scripts. */
const run = (root, script, ...args) => spawnSync(process.execPath, [join(root, script), ...args],
                                                 { cwd: join(root, dirname(script), ".."), encoding: "utf8" });
const copy = (root, ...paths) => {
  for (const path of paths) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(REPO, path), join(root, path));
  }
};

test("check:all refuses at its start, before any step", t => {
  const root = checkout(t);
  copy(root, "scripts/check-all.mjs", "scripts/installed.mjs");
  const refused = run(root, "scripts/check-all.mjs", "--only", "hub-sizes");
  assert.deepEqual([refused.status, refused.stdout, refused.stderr.trimEnd()],
                   [2, "", `check:all: ${installFault(root)}`]);
  write(root, { [HIDDEN]: INSTALLED });
  assert.match(run(root, "scripts/check-all.mjs", "--only", "hub-sizes").stdout, /=== check:all: hub-sizes: node/);
});

// Each script runs in a worktree below a main checkout that has every package, as in worktrees/. A stand-in for each
// module that the script imports says that it was called.
const SCRIPTS = ["apps/cyanotype/scripts/engine.mjs", "apps/hedgeschool/scripts/engine.mjs",
                 "apps/mistak/scripts/engine.mjs", "apps/hedgeschool/scripts/social-card.mjs",
                 "apps/hub/scripts/enclosure-board.mjs"];
for (const script of SCRIPTS) {
  test(`${script} refuses, and does not take the main checkout's packages`, t => {
    const main = checkout(t), tree = join(main, "worktrees/tree");
    write(tree, { "package-lock.json": LOCK });
    copy(tree, script, "scripts/installed.mjs");
    mkdirSync(join(main, "node_modules/@abstractclass"), { recursive: true });
    const imports = readFileSync(join(REPO, script), "utf8").matchAll(/^import \{ (.+) \} from "([@.][^"]+)";$/gm);
    for (const [, names, from] of imports) {
      if (from.endsWith("/installed.mjs")) continue;
      const stand = names.split(", ")
        .map(name => `export const ${name} = () => { throw new Error("called"); };`).join("\n");
      const [, pkg, file] = from.match(/^@abstractclass\/([^/]+)\/(.+)$/) ?? [];
      if (!pkg) { write(join(tree, dirname(script)), { [from]: stand }); continue; }
      write(join(main, "packages", pkg), { [file]: stand });
      symlinkSync(join(main, "packages", pkg), join(main, "node_modules/@abstractclass", pkg), "junction");
    }
    const { status, stdout, stderr } = run(tree, script);
    assert.deepEqual([status, stdout, stderr.trimEnd()],
                     [2, "", `${script.match(/([\w-]+)\.mjs$/)[1]}: ${installFault(tree)}`]);
  });
}
