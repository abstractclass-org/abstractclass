// The refusal of a checkout with no finished npm install of its own (installed.mjs), and the commands that make it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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

/** A checkout with LOCK and the other `files`, removed after the test. Its path has no link in it, as a script's own
 *  path has none: macOS's temporary folder is a link. */
function checkout(t, files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "installed-")));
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

// These trees hold no package, nor any other module that the script loads. Node finds the file of each static import
// before it runs a line, so the script gives its line only when it checks the install before it loads anything.
for (const script of ["apps/cyanotype/scripts/engine.mjs", "apps/hedgeschool/scripts/engine.mjs",
                      "apps/mistak/scripts/engine.mjs", "apps/hedgeschool/scripts/social-card.mjs",
                      "apps/hub/scripts/enclosure-board.mjs"]) {
  test(`${script} refuses before it loads a package`, t => {
    const root = checkout(t);
    copy(root, script, "scripts/installed.mjs");
    const { status, stdout, stderr } = run(root, script);
    assert.deepEqual([status, stdout, stderr.trimEnd()],
                     [2, "", `${script.match(/([\w-]+)\.mjs$/)[1]}: ${installFault(root)}`]);
  });
}
