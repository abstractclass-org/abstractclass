import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { check } from "./build-sizes.mjs";

const script = join(import.meta.dirname, "build-sizes.mjs");

const page = "https://developers.cloudflare.com/pages/platform/limits/";

/** A build in a folder of its own with these files, removed after the test: a number is a file's size, and a text is
 *  what it holds. A file of a size is made by truncation, so that a file of 25 MiB writes no 25 MiB. */
function build(t, files) {
  const dir = mkdtempSync(join(tmpdir(), "build-sizes-"));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const [path, file] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), typeof file === "string" ? file : "");
    if (typeof file === "number") truncateSync(join(dir, path), file);
  }
  return dir;
}

test("a file at the limit passes, and the largest is named", t => {
  const result = check(build(t, { "index.html": 10, "_app/a.wasm": 100 }), { fileBytes: 100 });
  assert.equal(result.ok, true);
  assert.match(result.lines[0], /The largest: _app\/a\.wasm, 0\.0 MiB \(100 bytes\) of 0\.0 MiB/);
});

test("each file over the limit is named with its size, the largest first", t => {
  const result = check(build(t, { "index.html": 10, "_app/workers/assets/ort.wasm": 101, "engine/x.bin": 200 }),
                       { fileBytes: 100 });
  assert.equal(result.ok, false);
  assert.equal(result.lines.length, 2);
  assert.match(result.lines[0], /: engine\/x\.bin is .* \(200 bytes\)/);
  assert.match(result.lines[1], /: _app\/workers\/assets\/ort\.wasm is .* \(101 bytes\)/);
});

test("as many files as the limit pass, and one more fails with the number and the page", t => {
  const dir = build(t, { "index.html": 0, "_app/a.js": 0, "_app/b/c.js": 0 });
  const at = check(dir, { files: 3 });
  assert.equal(at.ok, true);
  assert.match(at.lines[0], /: 3 files of 3\./);
  assertOver(check(dir, { files: 2 }), /: 3 files, over Cloudflare Pages' 2 files for one site/, "#files");
});

/** The check of a build that holds this one file beside its page. */
const checkFile = (t, name, text) => check(build(t, { "index.html": 10, [name]: text }));

/** `n` lines or blocks, each made from its number. */
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join("\n");

/** A line of the text with this many characters. */
const long = (start, length) => start.padEnd(length, "x");

/** The one line of a build that breaks one limit: it holds the number found and the limit, and the page's address. */
function assertOver(result, pattern, section) {
  assert.equal(result.ok, false);
  assert.equal(result.lines.length, 1);
  assert.match(result.lines[0], pattern);
  assert.ok(result.lines[0].includes(page + section), result.lines[0]);
}

test("100 header rules pass, and 101 fail", t => {
  const rules = n => many(n, i => `/p${i}/*\n  X-A: 1\n  X-B: https://a.example/`);
  const at = checkFile(t, "_headers", `# a comment\n\n${rules(100)}\n`);
  assert.equal(at.ok, true);
  assert.match(at.lines[0], /_headers: 100 rules of 100,/);
  assertOver(checkFile(t, "_headers", rules(101)), /: _headers has 101 rules, over Cloudflare Pages' 100/, "#headers");
});

test("each valid form in _headers passes, and only a path or a whole address counts as a rule", t => {
  // A byte order mark, a detached header, an indented comment and a last line with no end.
  const result = checkFile(t, "_headers", "\uFEFF/*\n  ! X-A\n   # https://a.example/\n" +
                                          "https://:project.pages.dev/*\n  X-B: https://b.example/");
  assert.equal(result.ok, true);
  assert.match(result.lines[0], /_headers: 2 rules of 100,/);
});

test("a line of 2,000 characters in _headers passes, and one of 2,001 fails with its number", t => {
  const file = length => `/*\r\n${long("  X-A: ", length)}\r\n`;
  const at = checkFile(t, "_headers", file(2000));
  assert.equal(at.ok, true);
  assert.match(at.lines[0], /the longest line 2,000 characters of 2,000/);
  assertOver(checkFile(t, "_headers", file(2001)),
             /: _headers, line 2, has 2,001 characters, over Cloudflare Pages' 2,000/, "#headers");
});

test("2,000 static and 100 dynamic redirects pass, and one more of either fails", t => {
  const fixed = n => many(n, i => `/s${i} /t 301`);
  const dynamic = n => many(n, i => (i % 2 ? `/d${i}/* /t/:splat` : `/d${i}/:id /t/:id`));
  const at = checkFile(t, "_redirects", `# a comment\n${fixed(2000)}\n\n${dynamic(100)}\n`);
  assert.equal(at.ok, true);
  assert.match(at.lines[0], /_redirects: 2,000 static redirects of 2,000, 100 dynamic redirects of 100,/);
  assertOver(checkFile(t, "_redirects", fixed(2001)),
             /: _redirects has 2,001 static redirects, over Cloudflare Pages' 2,000/, "#redirects");
  assertOver(checkFile(t, "_redirects", dynamic(101)),
             /: _redirects has 101 dynamic redirects, over Cloudflare Pages' 100/, "#redirects");
});

test("a static redirect after a dynamic one counts as dynamic, as Wrangler counts it", t => {
  const result = checkFile(t, "_redirects", "/a /b\n/c/* /d\n/e /f\n");
  assert.match(result.lines[0], /_redirects: 1 static redirect of 2,000, 2 dynamic redirects of 100,/);
});

test("a redirect of 1,000 characters passes, and one of 1,001 fails with its line", t => {
  const at = checkFile(t, "_redirects", `${long("/a /", 1000)}\n`);
  assert.equal(at.ok, true);
  assert.match(at.lines[0], /the longest line 1,000 characters of 1,000/);
  assertOver(checkFile(t, "_redirects", `/a /b\n${long("/c /", 1001)}\n`),
             /: _redirects, line 2, has 1,001 characters, over Cloudflare Pages' 1,000/, "#redirects");
});

test("a build over several limits names each of them", t => {
  const dir = build(t, { "big.bin": 11, "_headers": long("/", 2001), "_redirects": long("/a /", 1001) });
  assert.equal(check(dir, { files: 2, fileBytes: 2001 }).lines.length, 3);
});

test("a build without _headers or _redirects passes, and its line says so", t => {
  assert.match(check(build(t, { "index.html": 10 })).lines[0], /No _headers\. No _redirects\.$/);
});

test("an empty or missing build fails: no build is not a pass", t => {
  const dir = build(t, {});
  assert.equal(check(dir).ok, false);
  assert.equal(check(join(dir, "build")).ok, false);
});

test("the command fails on a file one byte over 25 MiB, and passes without it", t => {
  const dir = build(t, { "index.html": 10, "big.wasm": 25 * 1024 * 1024 + 1 });
  const over = spawnSync(process.execPath, [script, dir], { encoding: "utf8" });
  assert.equal(over.status, 1);
  assert.match(over.stderr, /big\.wasm is 25\.0 MiB \(26214401 bytes\), over Cloudflare Pages' 25\.0 MiB/);
  assert.ok(over.stderr.includes(`${page}#file-size`));
  rmSync(join(dir, "big.wasm"));
  const under = spawnSync(process.execPath, [script, dir], { encoding: "utf8" });
  assert.equal(under.status, 0);
  assert.match(under.stdout, /: 1 file of 20,000\. The largest: index\.html, .* of 25\.0 MiB/);
});

/** The Deploy workflow, or another text of one, without its comment lines. */
const deployWorkflow = (text = readFileSync(join(import.meta.dirname, "../.github/workflows/deploy.yml"), "utf8")) =>
  text.replaceAll("\r", "").replace(/^ *#.*\n/gm, "");

/** The folder that the `defaults:` block at this indent gives to the steps under it. */
const defaultFolder = (yaml, indent) => yaml.match(
  new RegExp(`^${indent}defaults:\n${indent}  run:\n${indent}    working-directory: (\\S+)`, "m"))?.[1];

/** A step's lines without its name, which is free. */
const linesButName = step => step.replace("- ", "").split("\n").map(line => line.trim())
  .filter(line => line && !line.startsWith("name:"));

// The root has no YAML parser, so the test reads the jobs and the steps by their indent. A job that it cannot read
// fails: it is not a pass. The check's step holds these two lines and no other, such as an `if:` that skips it.
test("each job of the Deploy workflow checks the folder that it uploads, in the step before the upload", () => {
  const [top, jobs] = deployWorkflow().split("\njobs:\n");
  for (const job of jobs.split(/^(?=  \S)/m)) {
    const name = job.trim().split(":")[0], steps = job.split(/^(?=      - )/m);
    const uploads = steps.flatMap((step, i) =>
      [...step.matchAll(/pages deploy (\S+)/g)].map(([, dir]) => ({ i, dir })));
    assert.ok(uploads.length > 0, `the job ${name} has no "pages deploy" that this test can read`);
    for (const { i, dir } of uploads) {
      const own = steps[i].match(/^ {8}working-directory: (\S+)/m)?.[1];
      const folder = `${own ?? defaultFolder(job, "    ") ?? defaultFolder(top, "")}/${dir}`;
      assert.deepEqual(linesButName(steps[i - 1]),
                       [`run: node scripts/build-sizes.mjs ${folder}`, "working-directory: ."],
                       `the job ${name} uploads ${folder}: the step before must be the check of its files' sizes`);
    }
  }
});

/** What keeps Wrangler's version from standing once, in the workflow's own `env`, for every job. */
function wranglerFaults(workflow) {
  const faults = [], read = "wrangler@${WRANGLER_VERSION:?";
  const version = workflow.split("\njobs:\n")[0].match(/^env:\n(?:  .*\n)*?  WRANGLER_VERSION: *(.*)/m)?.[1];
  if (!/^(["']?)\d+\.\d+\.\d+\1(?: +#.*)?$/.test(version ?? "")) faults.push(`no exact version: ${version}`);
  if (workflow.match(/\bWRANGLER_VERSION(?:: |=)/g)?.length > 1) faults.push("the variable is set twice");
  for (const line of workflow.split("\n").map(line => line.trim())) {
    if (line.replaceAll(read, "").includes("wrangler@")) faults.push(`a version of its own: ${line}`);
    else if (line.includes("pages deploy") && !line.includes(read)) faults.push(`reads no version: ${line}`);
  }
  return faults;
}

test("the Deploy workflow names Wrangler's version once, and each upload reads it", () => {
  assert.deepEqual(wranglerFaults(deployWorkflow()), []);
});

test("a Wrangler version that is set twice, is not exact or is not read is a fault, and other right forms pass", () => {
  const good = 'npx --yes "wrangler@${WRANGLER_VERSION:?}" pages deploy build';
  const faults = (version, run = good, env = "") => wranglerFaults(deployWorkflow(
    `name: Deploy\n\nenv:\n  OTHER: a\n${version}\n\n` +
    `jobs:\n  a:\n${env}    steps:\n      - run: |\n          ${run}\n`));
  const pinned = '  WRANGLER_VERSION: "4.144.0"';
  for (const right of [
    [pinned],
    ["  WRANGLER_VERSION: 4.144.0 # exact"],
    ["  WRANGLER_VERSION: '10.0.12'\n  LAST: b"],
    [pinned, "npx --yes wrangler@${WRANGLER_VERSION:?no version} pages deploy build"],
    [pinned, `${good}\n          npx "wrangler@\${WRANGLER_VERSION:?}" d1 list`],
    [pinned, `# once wrangler@4.1.0 pages deploy\n          ${good}`],
    [pinned, good, "    env:\n      BRANCH: main\n"],
  ]) assert.deepEqual(faults(...right), [], right.join("\n"));
  for (const [fault, ...wrong] of [
    [/^a version of its own/, pinned, "npx --yes wrangler@4.144.0 pages deploy build"],
    [/^a version of its own/, pinned, `${good}\n          npx wrangler@latest d1 list`],
    // Not guarded: with the variable empty, npx takes the newest.
    [/^a version of its own/, pinned, "npx --yes wrangler@$WRANGLER_VERSION pages deploy build"],
    [/^reads no version/, pinned, "npx --yes wrangler pages deploy build"],
    [/^no exact version: 4\.144$/, "  WRANGLER_VERSION: 4.144"],
    [/^no exact version: "\^4\.144\.0"$/, '  WRANGLER_VERSION: "^4.144.0"'],
    [/^no exact version: $/, "  WRANGLER_VERSION:"],
    [/^no exact version: undefined$/, "  LAST: b"],
    [/^the variable is set twice$/, pinned, good, '    env:\n      WRANGLER_VERSION: "4.1.0"\n'],
    [/^the variable is set twice$/, pinned, `echo "WRANGLER_VERSION=4.1.0" >> "$GITHUB_ENV"\n          ${good}`],
  ]) {
    const found = faults(...wrong);
    assert.equal(found.length, 1, `${wrong.join("\n")}: ${found}`);
    assert.match(found[0], fault);
  }
});
