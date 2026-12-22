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

export const LIMITS = {
  // The free plan's number, which is this account's plan (docs/hosting.md). A paid plan has 100,000. Wrangler refuses
  // an upload over the account's number. It does not count `_headers` and the like, and this check counts each file.
  files: 20_000,
  // Wrangler refuses the whole upload for one larger file.
  fileBytes: 25 * 1024 * 1024,
  // `wrangler pages deploy` uploads `_headers` and `_redirects` as they are: it reads no rule, and gives no error or
  // warning for one over a limit (read in the source of 4.144.0, the version of deploy.yml). So this check is the only
  // one before the upload. Wrangler has a parser of the two files for its other commands. It ignores a line that is too
  // long, and skips the rules over the number.
  headerRules: 100,
  headerLine: 2000,
  staticRedirects: 2000,
  dynamicRedirects: 100,
  // Wrangler's parser takes 2,000 characters here. The page's number is the lower one, so it holds.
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

/** The lines of `_headers` that start a rule: a path, or a whole address. The others are the rule's headers. */
const headerRules = lines => lines.filter(line => /^(\/|\S+:\/\/)/.test(line.text));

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
  if (files.length > max.files) {
    over.push(`${count(files.length, "file")}, over Cloudflare Pages' ${count(max.files, "file")} for one site ` +
              `(${PAGE}#files).`);
  }
  for (const f of files.filter(f => f.bytes > max.fileBytes)) {
    over.push(`${f.name} is ${mib(f.bytes)} (${f.bytes} bytes), over Cloudflare Pages' ${mib(max.fileBytes)} ` +
              `for one file (${PAGE}#file-size).`);
  }
  /** Notes a rule file's line over the limit, and gives the text of the longest line beside the limit. */
  const lengths = (name, lines, limit) => {
    for (const line of lines.filter(line => line.length > limit)) {
      over.push(`${name}, line ${line.number}, has ${num(line.length)} characters, over Cloudflare Pages' ` +
                `${num(limit)} for one line (${PAGE}#${name.slice(1)}).`);
    }
    const longest = lines.reduce((most, line) => Math.max(most, line.length), 0);
    return `the longest line ${count(longest, "character")} of ${num(limit)}`;
  };
  /** Notes a number of rules over the limit. */
  const rules = (name, n, noun, limit) => {
    if (n <= limit) return;
    over.push(`${name} has ${count(n, noun)}, over Cloudflare Pages' ${num(limit)} (${PAGE}#${name.slice(1)}).`);
  };
  let headersText = "No _headers.", redirectsText = "No _redirects.";
  const headers = ruleLines(dir, "_headers");
  if (headers) {
    const n = headerRules(headers).length;
    rules("_headers", n, "rule", max.headerRules);
    headersText = `_headers: ${count(n, "rule")} of ${num(max.headerRules)}, ` +
                  `${lengths("_headers", headers, max.headerLine)}.`;
  }
  const redirects = ruleLines(dir, "_redirects");
  if (redirects) {
    const fixed = staticRedirects(redirects), dynamic = redirects.length - fixed;
    rules("_redirects", fixed, "static redirect", max.staticRedirects);
    rules("_redirects", dynamic, "dynamic redirect", max.dynamicRedirects);
    redirectsText = `_redirects: ${num(fixed)} static of ${num(max.staticRedirects)}, ` +
                    `${num(dynamic)} dynamic of ${num(max.dynamicRedirects)}, ` +
                    `${lengths("_redirects", redirects, max.redirectLine)}.`;
  }
  if (over.length > 0) return { ok: false, lines: over.map(line => `${dir}: ${line}`) };
  const [top] = files;
  return { ok: true, lines: [
    `${dir}: ${count(files.length, "file")} of ${num(max.files)}. The largest: ${top.name}, ${mib(top.bytes)} ` +
    `(${top.bytes} bytes) of ${mib(max.fileBytes)}. ${headersText} ${redirectsText}`,
  ] };
}

if (import.meta.main) {
  const [dir, ...rest] = process.argv.slice(2);
  if (!dir || rest.length > 0) { console.error("usage: node scripts/build-sizes.mjs DIR"); process.exit(2); }
  const { ok, lines } = check(dir);
  for (const line of lines) (ok ? console.log : console.error)(line);
  process.exit(ok ? 0 : 1);
}
