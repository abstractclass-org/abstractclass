// Whether this checkout has a finished npm install of its own, made from its package-lock.json. Without one, Node and
// tsc look for a package in the folders above. For a worktree in worktrees/ those are the main checkout's, so a check
// there passes or fails for another tree. check-all.mjs, the tests in scripts/ that read a package, and the scripts of
// its steps that import one (engine.mjs, social-card.mjs, enclosure-board.mjs) call this first. It reads two files, and
// starts no program.
//
// npm writes node_modules/.package-lock.json last: a run that was cut leaves packages and not that file. The file holds
// the installed packages in package-lock.json's form, so the two tell an install from before a rebase or a merge. The
// files' times do not: Git writes package-lock.json anew also when no package changed. Only what npm put into
// node_modules counts, not the workspaces' own entries, which change with each package.json. npm leaves out an optional
// package for another system, so a missing optional package is no fault, and one that failed to install is not seen.
// A workspace's own `npm run check` and `npm test` do not call this. Nor does a site's release-check.mjs, which runs
// after each merge, also in a checkout with an old install. Tests: node --test "scripts/*.test.mjs"
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** What tells one installed package from another, in an entry of either file. */
const idOf = ({ version, integrity, resolved, link }) => JSON.stringify([version, integrity, resolved, link]);

/** What is wrong with the npm install of the checkout `root`, in one line with the command that mends it. Undefined
 *  when nothing is. */
export function installFault(root = ROOT) {
  const mend = `Run in ${root}: npm ci --prefer-offline --no-audit --no-fund`;
  const locked = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")).packages;
  let installed;
  try {
    installed = JSON.parse(readFileSync(join(root, "node_modules/.package-lock.json"), "utf8")).packages;
  } catch {
    return `no finished npm install here (node_modules/.package-lock.json). ${mend}`;
  }
  const old = Object.keys({ ...locked, ...installed }).find(path => /(^|\/)node_modules\//.test(path)
    && (path in locked && path in installed ? idOf(locked[path]) !== idOf(installed[path]) : !locked[path]?.optional));
  return old && `the npm install here is not package-lock.json's (${old}). ${mend}`;
}

/** Ends the program with exit code 2 and one line that starts with `name`, when the install has a fault. */
export function needInstall(name, root = ROOT) {
  const fault = installFault(root);
  if (!fault) return;
  console.error(`${name}: ${fault}`);
  process.exit(2);
}
