// Compares the boxes of one page between two builds of a site, at each window width, in the system's font and in
// DejaVu Sans, CI's Linux font (docs/working-notes.md, "A page's boxes in two builds"). Run it in apps/hedgeschool:
//
//   node scripts/compare-boxes.mjs SITE PAGE BEFORE AFTER [options]
//
// SITE     hedgeschool, cyanotype or mistak.
// PAGE     review (the site's stored review, at its last move), practice (a game in progress), analysis (the board at
//          the start), or the path of any other page with no slash before it: about.
// BEFORE   the two builds: each an address (a preview, https://dev.mistak.pages.dev) or the folder of a build, which
// AFTER    this script serves itself.
// --widths FIRST-LAST  the windows' widths, 320-1280 by default.  --step N  each N pixels, 1 by default.
// --height N           the window's height, 900 by default.
// --fonts FOLDER       the folder with DejaVuSans.ttf and DejaVuSans-Bold.ttf. HS_TEST_FONTS by default.
// --font system        the system's font alone. --font dejavu: DejaVu Sans alone.
// --again MS           looks a second time at each width, MS after the first, and not at 15 of them after 300.
// --port N             the folders' servers take the ports N and N + 1. Free ports by default.
//
// It prints the elements where a change begins, with their runs of widths, and counts the others whose box differs. The
// window gets wider from one width to the next. At 15 of them the script looks a second time, later: a box that a timer
// changes is not the same there. Then the window goes back down over those widths and the ends of the runs, and the two
// builds are compared there too: a page can have two layouts at one width, by the way that the window came there.
// Exit 0: no difference. 1: a difference. 2: a page that could not be compared (it did not load, its state was not
// reached, its layout did not stand still, a box changed later, or it had a page error), in which case nothing is
// known.
import { once } from "node:events";
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import { comparePages, sampleOf, widthsOf } from "./box-diff.mjs";
import { buildFiles } from "./measure/speed.mjs";

const SITES = ["hedgeschool", "cyanotype", "mistak"];
/** The most lines of elements for one font, and the most runs of widths in a line. */
const LINES = 20, RUNS = 8;
/** The second look at a width comes this many ms after the first. It is a choice: no layout of the sites waits for a
 *  timer after a change of the window today. --again takes another. */
const LATER = 300;
/** The whole run ends here, in minutes: a page that hangs is a page that could not be compared. */
const LIMIT = 10;

/** Serves the build in `folder` as its host does (buildFiles). Answers the address. */
async function serve(folder, port) {
  const lookup = buildFiles(folder);
  const server = createServer((request, response) => {
    const { found, sent, headers } = lookup(decodeURIComponent(new URL(request.url, "http://localhost").pathname));
    if (!existsSync(sent)) return response.writeHead(404).end(); // a build with no 404.html
    response.writeHead(found ? 200 : 404, headers);
    createReadStream(sent).pipe(response);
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

/** The page of one build in its own thread. Answers the function that asks it for a sweep (compare-boxes-page.mjs). */
function openBuild(data, which) {
  const env = { ...process.env, BASE_URL: data.base, CYANOTYPE_BASE_URL: data.base, MISTAK_BASE_URL: data.base };
  const worker = new Worker(new URL("./compare-boxes-page.mjs", import.meta.url), { workerData: data, env });
  const fail = why => new Error(`${which} (${data.base}) ${why}`);
  const ended = once(worker, "exit").then(() => { throw fail("ended with no result"); }, e => { throw fail(e.message); });
  ended.catch(() => {}); // the sweep that waits for an answer says it
  return async asked => {
    const answer = new Promise(done => worker.once("message", done));
    worker.postMessage(asked);
    const { pages, failed } = await Promise.race([answer, ended]);
    if (failed) throw fail(failed);
    return pages;
  };
}

const runText = runs => runs.slice(0, RUNS).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ") +
  (runs.length > RUNS ? ` and ${runs.length - RUNS} more runs, the last to ${runs.at(-1)[1]}` : "");
const boxText = ([x, y, w, h]) => `${w} x ${h} at ${x},${y}`;
const seconds = ms => `${Math.round(ms / 1000)} s`;
/** An element for a person: its text, or its name where it has none, and the nearest landmark around it. */
const titleOf = ({ tag, name, text, inside }) =>
  `${text ? `"${text}" (${tag}` : `${name} (no text`}${inside ? `, in ${inside}` : ""})`;
const SIDES = ["left", "top", "width", "height"];
const BUILDS = ["BEFORE", "AFTER"];
/** What is another between an element's two boxes, the sizes first. `where` says where the one and the other are. */
const changeText = ({ before, after, width }, where = BUILDS.map(name => `in ${name}`)) => (before && after
  ? [2, 3, 0, 1].filter(i => before[i] !== after[i]).map(i => `${SIDES[i]} ${before[i]} -> ${after[i]}`).join(", ")
  : `only ${where[before ? 0 : 1]}, ${boxText(before ?? after)}`) + `, in a window of ${width}`;

/** The lines of one font's comparison, where the builds differ. */
function report({ begins, widths: differ, followed }, title = "A DIFFERENCE") {
  const lines = begins.slice(0, LINES).map(b =>
    `  ${titleOf(b)}: ${changeText(b)}\n      windows ${runText(b.runs)}; ${b.name}`);
  if (begins.length > LINES) lines.push(`  and ${begins.length - LINES} more elements where a change begins`);
  if (followed) lines.push(`  At one width up to ${followed} more elements differ, inside, around or after these.`);
  return [`  ${title} in windows of ${runText(differ)}. It begins at:`, ...lines].join("\n");
}

/** What `page` showed at `some` of the widths that it was read at, `all`. */
const pick = (page, all, some) => ({ names: page.names, looks: some.map(width => page.looks[all.indexOf(width)]) });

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
  let up, down, results, back;
  try {
    const data = { endpoint: server.wsEndpoint(), site, page, first: widths[0], height, fonts };
    const opened = [before, after].map((base, i) => openBuild({ ...data, base }, BUILDS[i]));
    const ask = asked => Promise.all(opened.map(sweep => sweep(asked)));
    up = await ask({ widths, twice: again ? widths : sampleOf(widths, []), wait: again || LATER });
    results = fonts.map((_, i) => comparePages(widths, up[0][i], up[1][i]));
    back = sampleOf(widths, results).reverse();
    down = await ask({ widths: back, twice: back, wait: LATER });
  } finally { await server.close(); }

  const range = `${widths.length > 1 ? `${widths[0]} to ${widths.at(-1)}` : widths[0]} pixels` +
    (step > 1 ? `, ONLY EACH ${step} PIXELS` : "");
  console.log(`${site} ${page}, windows of ${range}, ${height} high`);
  [before, after].forEach((address, i) =>
    console.log(`  ${BUILDS[i].padEnd(6)} ${builds[i]}${builds[i].startsWith("http") ? "" : ` (${address})`}, build ${versions[i] ?? "of no known version"}`));
  const faults = []; // why what was read is no comparison
  const sample = back.toReversed();
  let different = false;
  fonts.forEach((font, i) => {
    console.log(`${font.name}:`);
    const result = results[i], risen = up.map(pages => pages[i]), returned = down.map(pages => pages[i]);
    if (result.widths.length) console.log(report(result));
    // The widths where the builds are the same on the way up: are they on the way down?
    const same = sample.filter(width => !result.widths.some(([a, b]) => width >= a && width <= b));
    const turned = same.length ? comparePages(same, ...returned.map(shown => pick(shown, back, same))) : { widths: [] };
    if (turned.widths.length) console.log(report(turned, "A DIFFERENCE, as the window gets narrower,"));
    if (result.widths.length || turned.widths.length) different = true; else console.log("  no difference");
    risen.forEach((shown, build) => {
      const [two] = comparePages(sample, pick(shown, widths, sample), pick(returned[build], back, sample)).begins;
      if (two) console.log(`  NOTE: ${BUILDS[build]} has two layouts at one width, by the way that the window came there. ` +
        `From a narrower to a wider one: ${titleOf(two)}: ${changeText(two, ["from the narrower", "from the wider"])}`);
      for (const { late, errors } of [shown, returned[build]]) {
        const which = `${BUILDS[build]} in ${font.name} had`;
        if (late.length) faults.push(`${which} a box that changed while the window stood still, at ${late.length} ` +
          `of the widths: ${titleOf(late[0])}: ${changeText(late[0], ["at first", "later"])}`);
        if (errors.length) faults.push(`${which} ${errors.length} page errors, the first: ${errors[0]}`);
      }
    });
    const most = read => Math.max(...risen.flatMap(read));
    console.log(`  (${risen.map(({ looks }) => Math.max(...looks.map(look => look.ids.length))).join(" and ")} elements ` +
      `at most, still after ${most(p => p.frames)} frames at most; opened in ${seconds(most(p => p.opening))}, swept ` +
      `in ${seconds(most(p => p.time))})`);
  });
  if (faults.length) throw new Error([...new Set(faults)].join("\n  "));
  const one = versions[0] && versions[0] === versions[1] ? " BOTH ARE THE SAME BUILD." : "";
  console.log(`${different ? "A DIFFERENCE" : "NO DIFFERENCE"}: ${site} ${page}, windows of ${range} and back over ` +
    `${sample.length} widths, in ${fonts.map(f => f.name).join(" and ")}; ${seconds(Date.now() - started)}.${one}`);
  return different ? 1 : 0;
}

const notCompared = e => {
  console.error(`NOT COMPARED: ${e?.message ?? e}`);
  process.exit(2);
};
process.on("uncaughtException", notCompared).on("unhandledRejection", notCompared);
setTimeout(() => notCompared(`the run did not end in ${LIMIT} minutes`), LIMIT * 60_000).unref();
main().then(code => process.exit(code), notCompared);
