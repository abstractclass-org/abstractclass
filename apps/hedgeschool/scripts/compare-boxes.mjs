// Compares the boxes of one page between two builds of a site, at each window width, in the system's font and in
// DejaVu Sans, CI's Linux font (docs/working-notes.md, "A page's boxes in two builds"). Run it in apps/hedgeschool:
//
//   node scripts/compare-boxes.mjs SITE PAGE BEFORE AFTER [options]
//
// SITE     hedgeschool, cyanotype or mistak.
// PAGE     review (the site's stored review, at its last move), practice (a game in progress), analysis (the board at
//          the start), or the path of any other page with no slash before it: about, openings.
// BEFORE   the two builds: each an address (a preview, https://dev.mistak.pages.dev) or the folder of a build, which
// AFTER    this script serves itself.
// --widths FIRST-LAST  the windows' widths, 320-1280 by default.  --step N  each N pixels, 1 by default.
// --height N           the window's height, 900 by default.
// --fonts FOLDER       the folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf. HS_TEST_FONTS by default.
// --font system        the system's font alone. --font dejavu: DejaVu Sans alone.
// --again MS           checks the waiting: reads each width again after MS more, and fails when a box has changed.
// --port N             the folders' servers take the ports N and N + 1. Free ports by default.
//
// It prints each element where a change begins, with its runs of widths, and counts those that only follow.
// Exit 0: no difference. 1: a difference. 2: a page that could not be compared (it did not load, its state was not
// reached, its layout did not stand still, or it had a page error), in which case nothing is known.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";

const SITES = ["hedgeschool", "cyanotype", "mistak"];
/** The most lines of elements for one font, and the most runs of widths in a line. */
const LINES = 20, RUNS = 8;
/** The whole run ends here, in minutes: a page that hangs is a page that could not be compared. */
const LIMIT = 10;

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json" };

/** Serves the build in `folder` as its host does: the file, the path's .html, its index.html, or 404.html. Answers the
 *  address. */
async function serve(folder, port) {
  const server = createServer((request, response) => {
    let path;
    try { path = resolve(join(folder, decodeURIComponent(new URL(request.url, "http://localhost").pathname))); }
    catch { path = ""; }
    const inside = path === folder || path.startsWith(folder + sep);
    const file = inside && [path, `${path}.html`, join(path, "index.html")].find(f => existsSync(f) && statSync(f).isFile());
    const found = file || join(folder, "404.html");
    if (!existsSync(found)) return response.writeHead(404).end();
    response.writeHead(file ? 200 : 404, { "content-type": TYPES[extname(found)] ?? "application/octet-stream" });
    createReadStream(found).pipe(response);
  });
  await new Promise((done, failed) => server.once("error", failed).listen(port, "127.0.0.1", done));
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}

/** The address of a build that the command line gives as an address or as a folder. */
async function addressOf(build, port) {
  if (/^https?:\/\//.test(build)) return new URL(build).origin;
  const folder = resolve(build);
  if (!existsSync(join(folder, "index.html"))) throw new Error(`${folder} holds no build (no index.html)`);
  return serve(folder, port);
}

/** SvelteKit's name of the build at `address`. */
const versionOf = address => fetch(`${address}/_app/version.json`).then(r => r.json()).then(v => v.version)
  .catch(() => undefined);

/** Reads the page of one build in its own thread: what compare-boxes-page.mjs sends. */
const readBuild = (data, which) => new Promise((done, failed) => {
  const env = { ...process.env, BASE_URL: data.base, CYANOTYPE_BASE_URL: data.base, MISTAK_BASE_URL: data.base };
  const worker = new Worker(new URL("./compare-boxes-page.mjs", import.meta.url), { workerData: data, env });
  const fail = why => failed(new Error(`${which} (${data.base}) ${why}`));
  worker.once("message", ({ looks, failed: why }) => {
    if (looks) done(looks); else fail(why);
  }).once("error", e => fail(e.message)).once("exit", () => fail("ended with no result"));
});

const runText = runs => runs.slice(0, RUNS).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ") +
  (runs.length > RUNS ? ` and ${runs.length - RUNS} more runs, the last to ${runs.at(-1)[1]}` : "");
const boxText = ([x, y, w, h]) => `${w} x ${h} at ${x},${y}`;
const seconds = ms => `${Math.round(ms / 1000)} s`;

/** The lines of one font's comparison. */
function report({ begins, widths: differ, followed }) {
  if (!differ.length) return ["  no difference"];
  const lines = begins.slice(0, LINES).map(b => {
    const where = `  ${b.name}${b.text ? ` "${b.text}"` : ""}${b.inside.length ? `, in ${b.inside.slice(0, 3).join(" in ")}` : ""}`;
    const alone = b.before ? "in BEFORE alone" : "in AFTER alone";
    const what = b.before && b.after ? `at ${b.width}: ${boxText(b.before)} -> ${boxText(b.after)}`
      : `${alone}, at ${b.width}: ${boxText(b.before ?? b.after)}`;
    return `${where}\n    ${runText(b.runs)}; ${what}`;
  });
  if (begins.length > LINES) lines.push(`  and ${begins.length - LINES} more elements where a change begins`);
  if (followed) lines.push(`  At most ${followed} other elements at one width only moved or changed size with these.`);
  return [`  A DIFFERENCE at ${runText(differ)}. It begins at:`, ...lines];
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    widths: { type: "string", default: "320-1280" }, step: { type: "string", default: "1" },
    height: { type: "string", default: "900" }, fonts: { type: "string", default: process.env.HS_TEST_FONTS ?? "" },
    font: { type: "string", default: "both" }, again: { type: "string", default: "0" }, port: { type: "string", default: "" },
  } });
  const [site, page, ...builds] = positionals, started = Date.now();
  if (!SITES.includes(site) || !page || /^[/\\.]|:/.test(page) || builds.length !== 2 ||
      !["both", "system", "dejavu"].includes(values.font))
    throw new Error("usage: node scripts/compare-boxes.mjs hedgeschool|cyanotype|mistak PAGE BEFORE AFTER [options]: " +
                    "the script's header has them. PAGE has no slash before it");
  const { TOLERANCE, comparePages, widthsOf } = await import("./box-diff.mjs");
  const number = (name, least) => {
    const n = Number(values[name]);
    if (!Number.isInteger(n) || n < least) throw new Error(`--${name} is a whole number of ${least} or more`);
    return n;
  };
  const step = number("step", 1), height = number("height", 100), again = number("again", 0);
  const port = values.port ? number("port", 1024) : 0, widths = widthsOf(values.widths, step);
  const fonts = [{ name: "the system's font" }, { name: "DejaVu Sans", folder: resolve(values.fonts) }]
    .filter((_, i) => values.font === "both" || values.font === ["system", "dejavu"][i]);
  if (values.font !== "system" && !(values.fonts && existsSync(join(values.fonts, "DejaVuSans-Bold.ttf"))))
    throw new Error("--fonts or HS_TEST_FONTS names no folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf: " +
                    "docs/working-notes.md, \"A layout in Linux's font\", says how to make one");
  const [before, after] = [await addressOf(builds[0], port), await addressOf(builds[1], port && port + 1)];
  const versions = await Promise.all([before, after].map(versionOf));
  // The helpers read their fixtures from here
  process.chdir(fileURLToPath(new URL("..", import.meta.url)));
  const { chromium } = await import("@playwright/test");
  const { default: config } = await import("../playwright.config.ts");

  const server = await chromium.launchServer(config.projects.find(p => p.name === "chromium").use.launchOptions);
  let results;
  try {
    const data = { endpoint: server.wsEndpoint(), site, page, widths, height, fonts, again };
    results = await Promise.all([readBuild({ ...data, base: before }, "BEFORE"), readBuild({ ...data, base: after }, "AFTER")]);
  } finally { await server.close(); }

  console.log(`${site} ${page}, windows of ${values.widths} by ${height} pixels` +
    `${step > 1 ? `, ONLY EACH ${step} PIXELS` : ", each width"}, differences over ${TOLERANCE} pixels`);
  [before, after].forEach((address, i) =>
    console.log(`  ${["BEFORE", "AFTER "][i]} ${builds[i]}${builds[i].startsWith("http") ? "" : ` (${address})`}, build ${versions[i] ?? "of no known version"}`));
  if (versions[0] && versions[0] === versions[1]) console.log("  Both are the SAME BUILD.");
  let different = false;
  const faults = []; // why what was read is no comparison
  fonts.forEach((font, i) => {
    const [a, b] = results.map(r => r[i]), result = comparePages(widths, a, b);
    console.log(`${font.name}:`);
    console.log(report(result).join("\n"));
    different ||= result.widths.length > 0;
    const frames = [...a.frames, ...b.frames];
    const most = ({ looks }) => Math.max(...looks.map(look => look.ids.length));
    console.log(`  ${most(a)} and ${most(b)} elements at most. Still after ` +
      `${Math.min(...frames)} to ${Math.max(...frames)} frames. Opened in ${seconds(Math.max(a.opening, b.opening))}, ` +
      `swept in ${seconds(Math.max(a.sweep, b.sweep))}.`);
    for (const [which, { errors, late: lateAt }] of [["BEFORE", a], ["AFTER", b]]) {
      if (errors.length) faults.push(`${which} in ${font.name} had ${errors.length} page errors, the first: ${errors[0]}`);
      if (lateAt.length)
        faults.push(`${which} in ${font.name} had a box that changed in the ${again} ms after the page stood still, ` +
                    `at ${lateAt.length} widths, the first ${lateAt[0]}`);
    }
  });
  if (faults.length) throw new Error(faults.join("\n  "));
  if (again) console.log(`Each width was read again ${again} ms later, with the same boxes.`);
  console.log(`${different ? "A DIFFERENCE" : "NO DIFFERENCE"} in ${seconds(Date.now() - started)}.`);
  return different ? 1 : 0;
}

const notCompared = e => {
  console.error(`NOT COMPARED: ${e?.message ?? e}`);
  process.exit(2);
};
process.on("uncaughtException", notCompared).on("unhandledRejection", notCompared);
setTimeout(() => notCompared(`the run did not end in ${LIMIT} minutes`), LIMIT * 60_000).unref();
main().then(code => process.exit(code), notCompared);
