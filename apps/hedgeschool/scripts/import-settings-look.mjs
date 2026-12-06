// The look of abscls-8tl1.121: which settings a game takes when the browser keeps the site's review of it, and the
// player then imports a review file of the same game from an earlier engine with other settings. The switch in
// packages/analysis/src/reviewFile.ts (IMPORT_SETTINGS_LOOK, on this branch only) gives importReview three options:
// - A, as dev: the game takes the file's network and depth, and a new review runs at them.
// - B: the game keeps the settings that it had before the import.
// - B': the game takes the kept review's network and depth.
// For each site (Hedge School on BASE_URL, Cyanotype on CYANOTYPE_BASE_URL) and each option, in a new browser context:
// 1. The Review tab loads the site's stored review of its test game (the review files of tests/fixtures, which the
//    site's engine made), and the review shows done.
// 2. The Review tab loads the same file as an earlier engine's (tests/review-file.ts, earlierReview, as the specs do),
//    with a greater depth (Standard, 1,024 visits a position) and, on Hedge School, another network that it ships
//    (HedgeFund 0.2 Lite). Its results keep their values, under the file's network and depth.
// 3. The crops: the review's status slot and the engine settings panel just after the import, 30 s after it while the
//    review runs, and once the review is done. The time from the file's choice until "Review done".
// With --changed, the game's settings and its kept review differ before the import: after step 1, the player sets the
// game's depth per move to Standard, and the import comes 10 s later, before that review ends. B and B' differ there
// alone. B's new review is not waited for: its crops stop 30 s after the import.
// The engine runs on the CPU: the layout test's launch options (playwright.config.ts), with WebGPU off, and the engine
// settings' GPU Off and 2 workers. Its output: runs/abscls-8tl1.121-look/ (Git ignores runs/), the crops and
// results.json. Run it in apps/hedgeschool, the previews running:
//   BASE_URL=http://127.0.0.1:4185 CYANOTYPE_BASE_URL=http://127.0.0.1:4186 node scripts/import-settings-look.mjs
// Options: --site hs|cy and --option A|B|B' for one of each, --changed for the case above.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { checkLaunch } from "./edge.mjs";
import config from "../playwright.config.ts";
import { earlierReview } from "../tests/review-file.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CY_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { MAP_PREFIX, analysisKey, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";

const OUT = "runs/abscls-8tl1.121-look";
/** The switch's key in local storage (reviewFile.ts, IMPORT_SETTINGS_LOOK, which imports the browser's store). */
const IMPORT_SETTINGS_LOOK = "abscls-8tl1.121:import-settings";
const VISITS = 1024; // the earlier file's depth: Standard, the next step after the kept review's Lite (512)
const ENGINE = { on: true, review: "lite", visits: 512, workers: 2, gpu: "off" };
const DONE_WAIT = 60 * 60_000;

/** A shipped network's id and SHA-256, by its name, from the site's engine lock. */
function locked(lock, name) {
  const n = JSON.parse(readFileSync(lock, "utf8")).artifacts.find(a => a.kind === "model" && a.displayName === name);
  if (!n) throw new Error(`${lock} ships no network ${name}`);
  return { id: n.id, model: n.sha256, name };
}

const SITES = {
  hs: {
    name: "Hedge School", base: process.env.BASE_URL, kept: "tests/fixtures/hedgefund-review.json",
    engineKey: ENGINE_KEY, consent: [CONSENT_KEY, JSON.stringify({ games: "denied" })],
    network: locked("engine.lock.json", "HedgeFund 0.2 Lite"),
  },
  cy: {
    name: "Cyanotype", base: process.env.CYANOTYPE_BASE_URL, kept: "tests/fixtures/cyanotype-review.json",
    engineKey: CY_ENGINE_KEY, consent: ["cyanotype:consent:1", JSON.stringify({ games: "denied" })],
    network: null, // Cyanotype ships one network: the file differs by its depth alone
  },
};
const OPTIONS = ["A", "B", "B'"];

/** The site's stored review as an earlier engine's file (earlierReview), at VISITS and on `network` when given: its
 *  review and its results' keys name them. */
function earlierFile(site) {
  const input = earlierReview(site.kept);
  const file = JSON.parse(input.buffer.toString("utf8"));
  const from = file.review.model, to = site.network?.model ?? from, visits = file.review.visits;
  file.review = { ...file.review, visits: VISITS, ...(site.network
    ? { network: site.network.id, model: site.network.model, networkName: site.network.name } : {}) };
  file.analyses = file.analyses.map(([key, value]) => {
    const r = readAnalysisKey(key); // a map keeps its own short search's visits
    const model = r.model === from ? to : from.startsWith(r.model) ? to.slice(0, r.model.length) : r.model;
    const moves = r.moves ? r.moves.split(" ") : [];
    const next = analysisKey(r.search, model, moves, !r.map && r.visits === visits ? VISITS : r.visits, r.shape);
    return [(r.map ? MAP_PREFIX : "") + next, value];
  });
  return { ...input, buffer: Buffer.from(JSON.stringify(file)) };
}

/** The game's stored entry (its settings and its mark), from the page's store of games. */
const storedGame = (page, id) => page.evaluate(async id => {
  const done = request => new Promise((ok, no) => {
    request.onsuccess = () => ok(request.result);
    request.onerror = no;
  });
  for (const { name } of await indexedDB.databases()) {
    const db = await done(indexedDB.open(name));
    if (!db.objectStoreNames.contains("games")) { db.close(); continue; }
    const game = await done(db.transaction("games").objectStore("games").get(id));
    db.close();
    if (game) return { settings: game.settings ?? null, reviewed: game.reviewed ?? null };
  }
  return null;
}, id);

const gameId = page => new URLSearchParams(new URL(page.url()).hash.slice(1)).get("game");
const fileInput = page => page.locator('input[type="file"][accept*="json"]').and(page.locator("[data-ready]"));

/** Crops the review's status slot and the engine settings panel (opened when shut), as `<stem>-status.png` and
 *  `<stem>-settings.png`, and answers the status slot's text. */
async function crop(page, stem) {
  const bar = page.locator('[role="progressbar"][aria-label="The review"]').first();
  const slot = bar.locator("..");
  const panel = page.getByRole("region", { name: "Engine settings" });
  if (!(await panel.isVisible())) await page.getByRole("button", { name: "Engine settings" }).click();
  await panel.waitFor();
  await slot.screenshot({ path: `${OUT}/${stem}-status.png` });
  await panel.screenshot({ path: `${OUT}/${stem}-settings.png` });
  await page.screenshot({ path: `${OUT}/${stem}-page.png` });
  return (await slot.innerText()).replace(/\s+/g, " ").trim();
}

async function look(browser, key, option, changed) {
  const site = SITES[key], stem = `${key}-${changed ? "ch-" : ""}${option === "B'" ? "B2" : option}`;
  if (!site.base) throw new Error(`no address for ${site.name}'s preview`);
  const context = await browser.newContext({ baseURL: site.base, viewport: { width: 1280, height: 900 } });
  await context.addInitScript(([engineKey, engine, consent, lookKey, option]) => {
    try {
      localStorage.setItem(engineKey, JSON.stringify(engine));
      localStorage.setItem(consent[0], consent[1]);
      localStorage.setItem(lookKey, option);
    } catch { /* about:blank has no storage */ }
  }, [site.engineKey, ENGINE, site.consent, IMPORT_SETTINGS_LOOK, option]);
  const page = await context.newPage();
  const result = { site: site.name, option, changed };
  try {
    // 1. The site's own review, from its stored results
    await page.goto("/review");
    await fileInput(page).setInputFiles(site.kept);
    await page.waitForURL(/#game=/, { timeout: 60_000 });
    await page.getByText(/^Review done/).first().waitFor({ timeout: 120_000 });
    const id = gameId(page);
    result.before = await storedGame(page, id);
    result.keptStatus = await crop(page, `${stem}-0kept`);
    if (changed) { // the game's depth per move to Standard: its review runs again, and the import comes before its end
      const depth = page.getByRole("region", { name: "Engine settings" })
        .getByRole("radiogroup", { name: "Depth per move" });
      await depth.getByRole("radio", { name: "Standard" }).click();
      await page.waitForTimeout(10_000);
      result.changedTo = await storedGame(page, id);
      result.changedStatus = await crop(page, `${stem}-0changed`);
    }
    // 2. The earlier engine's file of the same game
    await page.goto("/review");
    await fileInput(page).waitFor();
    const start = Date.now();
    await fileInput(page).setInputFiles(earlierFile(site));
    await page.waitForURL(/#game=/, { timeout: 60_000 });
    await page.locator('[role="progressbar"][aria-label="The review"]').first().waitFor({ timeout: 60_000 });
    result.shownMs = Date.now() - start;
    result.after = await storedGame(page, gameId(page));
    result.sameGame = gameId(page) === id;
    result.justAfter = await crop(page, `${stem}-1after`);
    const done = page.getByText(/^Review done/).first();
    if (!(await done.isVisible())) {
      await page.waitForTimeout(Math.max(0, 30_000 - (Date.now() - start)));
      if (!(await done.isVisible())) result.during = await crop(page, `${stem}-2during`);
    }
    if (changed && option === "B" && !(await done.isVisible())) result.notWaited = true;
    else {
      await done.waitFor({ timeout: DONE_WAIT });
      result.doneMs = Date.now() - start;
      result.settled = await crop(page, `${stem}-3done`);
    }
    result.end = await storedGame(page, gameId(page));
  } catch (e) { // the context closes after it
    result.error = String(e?.message ?? e).split("\n")[0];
    await page.screenshot({ path: `${OUT}/${stem}-error.png` }).catch(() => {});
  }
  await context.close();
  console.log(JSON.stringify(result));
  return result;
}

const arg = name => { const k = process.argv.indexOf(name); return k < 0 ? null : process.argv[k + 1]; };
const keys = arg("--site") ? [arg("--site")] : Object.keys(SITES);
const options = arg("--option") ? [arg("--option")] : OPTIONS;
const changed = process.argv.includes("--changed");
mkdirSync(OUT, { recursive: true });
// The layout test's launch options, with no GPU and no WebGPU on every platform
const launchOptions = config.projects.find(p => p.name === "chromium").use.launchOptions;
const offGpu = ["--disable-gpu", "--disable-features=WebGPU"].filter(a => !launchOptions.args.includes(a));
const launch = { ...launchOptions, args: [...launchOptions.args, ...offGpu] };
checkLaunch(launch);
const browser = await chromium.launch(launch);
const results = [];
for (const key of keys) for (const option of options) results.push(await look(browser, key, option, changed));
await browser.close();
const path = `${OUT}/results.json`;
let all = [];
try { all = JSON.parse(readFileSync(path, "utf8")); } catch { /* the first run */ }
const same = (a, b) => a.site === b.site && a.option === b.option && !!a.changed === !!b.changed;
all = [...all.filter(r => !results.some(n => same(n, r))), ...results];
writeFileSync(path, JSON.stringify(all, null, 2));
