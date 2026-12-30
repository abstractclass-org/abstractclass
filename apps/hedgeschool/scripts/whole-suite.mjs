// The guard of playwright.config.ts on a call that names no test: outside CI, `playwright test` with nothing to run
// stops at once, and does not take the whole suite unseen. HS_WHOLE_SUITE=1 asks for the whole suite. A script that
// passes an empty variable as its file filter is the usual way there (decisions/architecture.md, "A local Playwright
// call that names no test stops"). Its tests: scripts/whole-suite.test.mjs, at the repository's root.
import { parseArgs } from "node:util";

/** The options of `playwright test` that take a value in the next argument, which is then no file filter. The test
 *  compares them with `playwright test --help`. */
export const VALUE_OPTIONS = {
  "add-reporter": {}, browser: {}, config: { short: "c" }, grep: { short: "g" }, "grep-invert": { short: "G" },
  "global-timeout": {}, workers: { short: "j" }, "last-failed-file": {}, "max-failures": {}, output: {}, project: {},
  "repeat-each": {}, reporter: {}, retries: {}, "run-agents": {}, shard: {}, "test-list": {}, "test-list-invert": {},
  timeout: {}, trace: {}, tsconfig: {}, "ui-host": {}, "ui-port": {}, "update-source-method": {},
};

const FAULT = "This call names no test, so it would run the whole suite. Give a spec file (tests/narrow.spec.ts), " +
  "-g TITLE, --last-failed or --list. An empty file filter matches every file. To run the whole suite on purpose, set " +
  "HS_WHOLE_SUITE=1.";

/** What is wrong with a command line `argv` that would run the whole suite unasked, in one line. Undefined for each
 *  other one, and for a process that is not `playwright test`: a worker process loads the config again, and has no
 *  arguments. */
export function wholeSuiteFault(argv = process.argv, env = process.env) {
  if (argv[2] !== "test" || env.CI || env.HS_WHOLE_SUITE === "1") return undefined;
  // Playwright takes no filter from the arguments after "--"
  const end = argv.indexOf("--");
  const { values, positionals: files } = parseArgs({
    args: argv.slice(3, end < 0 ? undefined : end), strict: false,
    options: Object.fromEntries(Object.entries(VALUE_OPTIONS).map(([name, o]) => [name, { type: "string", ...o }])),
  });
  // Playwright runs what any one of the files matches, and an empty one matches every file
  const named = files.length > 0 && files.every(file => file.trim());
  return named || String(values.grep ?? "").trim() || values["last-failed"] || values.list ? undefined : FAULT;
}
