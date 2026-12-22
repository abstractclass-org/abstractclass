// Cloudflare Pages limits what one upload may hold (https://developers.cloudflare.com/pages/platform/limits/, read on
// 2026-12-23). `npm run check:all` runs this check after each site's build, so that the Tests workflow fails on a build
// over a limit, and a release does not take it. The Deploy workflow does not wait for Tests: each of its jobs runs this
// check on the folder that it uploads (the hub's too), just before the upload.
//
//   node scripts/build-sizes.mjs DIR
//
// It prints a line for each limit that the build breaks, with the number found, and exits 1. Without one, it prints
// one line with each number beside its limit, and exits 0.
// Tests: node --test "scripts/*.test.mjs"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const PAGE = "https://developers.cloudflare.com/pages/platform/limits/";

// docs/hosting.md, section 2, has these numbers in a table: change both.
const LIMITS = {
  // The free plan's number. The account's plans are the free ones (docs/hosting.md, "The parts" and section 4). On a
  // paid plan (100,000 files), this check would be too strict, never too loose. It counts each file, and Wrangler
  // leaves out `_headers` and the like.
  files: 20_000,
  fileBytes: 25 * 1024 * 1024,
  // `wrangler pages deploy` reads no rule of `_headers` and `_redirects`, and says nothing about one over a limit. So
  // this check is the only one before the upload (docs/decisions/product.md, "The build check holds Pages' other
  // limits").
  headerRules: 100,
  headerLine: 2000,
  staticRedirects: 2000,
  dynamicRedirects: 100,
  // Wrangler's own parser takes 2,000 characters here. The page's number is the lower one, so it holds.
  redirectLine: 1000,
};

const mib = bytes => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
const num = n => n.toLocaleString("en-US");
const count = (n, noun) => `${num(n)} ${noun}${n === 1 ? "" : "s"}`;

/** The lines of the build's file `name` that are not blank or a comment, each with its number and its length, or null
 *  without the file. The length counts the spaces too, as Cloudflare's page on `_headers` says. */
function ruleLines(dir, name) {
  if (!existsSync(join(dir, name))) return null;
  return readFileSync(join(dir, name), "utf8").split(/\r?\n/)
    .map((line, i) => ({ text: line.trim(), number: i + 1, length: line.length }))
    .filter(line => line.text && !line.text.startsWith("#"));
}

/** The number of rules in `_headers`: a path or a whole address starts one. The other lines are the rule's headers. */
const headerRules = lines => lines.filter(line => /^(\/|\S+:\/\/)/.test(line.text)).length;

/** The number of static redirects. A dynamic one has a `*` or a `:placeholder` in its source. Wrangler counts each
 *  redirect after the first dynamic one as dynamic too, and Cloudflare says to put the static ones first. */
function staticRedirects(lines) {
  const first = lines.findIndex(line => /\*|:[A-Za-z]/.test(line.text.split(/\s+/)[0]));
  return first < 0 ? lines.length : first;
}

/** The lines that the check prints for the build in `dir`, and whether it passes. A test gives lower `limits`. */
export function check(dir, limits = {}) {
  const max = { ...LIMITS, ...limits };
  const files = (existsSync(dir) ? readdirSync(dir, { recursive: true }) : [])
    .map(name => ({ name: name.split(sep).join("/"), stat: statSync(join(dir, name)) }))
    .filter(f => f.stat.isFile())
    .map(f => ({ name: f.name, bytes: f.stat.size }))
    .sort((a, b) => b.bytes - a.bytes);
  if (files.length === 0) return { ok: false, lines: [`${dir}: no files. Build the site first.`] };
  const over = [];
  /** Notes a number over its limit: what was found, what Pages allows, and the section of Cloudflare's page. */
  const hold = (n, limit, found, allowed, section) => {
    if (n > limit) over.push(`${dir}: ${found}, over Cloudflare Pages' ${allowed} (${PAGE}#${section}).`);
  };
  /** Holds a rule file against its limits, and gives its part of the line of a build that passes. `kinds` gives the
   *  number, the name and the limit of each kind of rule in the file's lines. */
  const ruleFile = (name, kinds, lineLimit) => {
    const lines = ruleLines(dir, name), section = name.slice(1);
    if (!lines) return `No ${name}.`;
    const parts = kinds(lines).map(([n, noun, limit]) => {
      hold(n, limit, `${name} has ${count(n, noun)}`, num(limit), section);
      return `${count(n, noun)} of ${num(limit)}`;
    });
    for (const line of lines) {
      hold(line.length, lineLimit, `${name}, line ${line.number}, has ${num(line.length)} characters`,
           `${num(lineLimit)} for one line`, section);
    }
    const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);
    return `${name}: ${parts.join(", ")}, the longest line ${count(longest, "character")} of ${num(lineLimit)}.`;
  };
  hold(files.length, max.files, count(files.length, "file"), `${count(max.files, "file")} for one site`, "files");
  for (const f of files) {
    hold(f.bytes, max.fileBytes, `${f.name} is ${mib(f.bytes)} (${f.bytes} bytes)`,
         `${mib(max.fileBytes)} for one file`, "file-size");
  }
  const headers = ruleFile("_headers", lines => [[headerRules(lines), "rule", max.headerRules]], max.headerLine);
  const redirects = ruleFile("_redirects", lines => {
    const fixed = staticRedirects(lines);
    return [[fixed, "static redirect", max.staticRedirects],
            [lines.length - fixed, "dynamic redirect", max.dynamicRedirects]];
  }, max.redirectLine);
  if (over.length > 0) return { ok: false, lines: over };
  const [top] = files;
  return { ok: true, lines: [
    `${dir}: ${count(files.length, "file")} of ${num(max.files)}. The largest: ${top.name}, ${mib(top.bytes)} ` +
    `(${top.bytes} bytes) of ${mib(max.fileBytes)}. ${headers} ${redirects}`,
  ] };
}

if (import.meta.main) {
  const [dir, ...rest] = process.argv.slice(2);
  if (!dir || rest.length > 0) { console.error("usage: node scripts/build-sizes.mjs DIR"); process.exit(2); }
  const { ok, lines } = check(dir);
  for (const line of lines) (ok ? console.log : console.error)(line);
  process.exit(ok ? 0 : 1);
}
