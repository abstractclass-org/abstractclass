// The engine measure's page (packages/measure; decisions/engine.md, "The engine measure on a visitor's device"), on each
// site: Hedge School's with Enclosure's engine, Cyanotype's with Blueprints' on its preview (CYANOTYPE_BASE_URL), and
// Mistak's with Takumi on its preview (MISTAK_BASE_URL).
// Each site gets the same tests. The page's plan on a device of 16 logical cores: its pool sizes, with fewer above 4.
// A run from Start to its end, at 2 logical cores and 4 seconds for each pool size (the address's `seconds`), so the
// run has two pool sizes and stays short. The test hides the tab during the measure of 2 workers: that measure stops,
// and "Run it again" runs it and ends the run. The block that "Copy results" copies holds every measure. The browser
// here gives no GPU adapter (playwright.config.ts runs Chromium off the GPU), so the GPU part says that it did not run.
// Mistak's build has no GPU module until its GPU path is measured (abscls-shfz.18.28): its block says so.
import { test, expect, type Page } from "./page-log.ts";

const CYANOTYPE = process.env.CYANOTYPE_BASE_URL;
const MISTAK = process.env.MISTAK_BASE_URL;
const PATH = "/lab/measure?seconds=4";
/** The longest wait for the run's end: Cyanotype's searches of 512 visits take about half a minute each on a busy
 *  machine, and each pool size finishes its workers' last search. */
const RUN_WAIT = 8 * 60_000;

/** A device of `cores` logical cores, and a tab whose visibility the test sets (setHidden). */
async function setUp(page: Page, cores = 2) {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(n => {
    Object.defineProperty(navigator, "hardwareConcurrency", { get: () => n });
    const w = window as unknown as { hidden: boolean };
    w.hidden = false;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.hidden ? "hidden" : "visible") });
  }, cores);
}

/** Hides the tab, or shows it again, as the browser tells a page. */
const setHidden = (page: Page, hidden: boolean) => page.evaluate(h => {
  (window as unknown as { hidden: boolean }).hidden = h;
  document.dispatchEvent(new Event("visibilitychange"));
}, hidden);

/** The page's plan before Start: its estimate, on a device of `cores` logical cores, and its pool sizes. */
async function checkPlan(page: Page, url: string, cores: number, sizes: string) {
  await page.goto(url);
  const estimate = page.getByTestId("measure-estimate");
  // A string's whitespace matches any whitespace in the page's text, and a pattern's does not: the text breaks lines.
  await expect(estimate).toContainText(/approximately \d+ minutes?/, { timeout: 60_000 });
  await expect(estimate).toContainText(`on this device (${cores} logical cores). It measures with ${sizes} workers.`);
}

/** Copies the results at the run's end and checks that the block holds every measure: the build, the device, both
 *  pool sizes with their numbers, the GPU part, the memory, the downloads and the run. `gpuModule`: whether the
 *  site's build has a GPU module. */
async function checkResults(page: Page, site: string, gpuModule: boolean) {
  await expect(page.getByText("The measure is done.")).toBeVisible({ timeout: RUN_WAIT });
  await page.getByRole("button", { name: "Copy results" }).click();
  await expect(page.getByText("The results are copied.")).toBeVisible();
  // Windows' clipboard gives each line end back as CR LF.
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  expect(copied).toBe(await page.getByTestId("measure-block").inputValue());
  const number = String.raw`\d+(\.\d+)?`;
  for (const line of [
    new RegExp(`^Engine measure, ${site}, \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC$`),
    /^- Site commit \w+\. Engine module engine-\w+ \(build [^,]+, protocol [\d.]+, search [^)]+\)\.$/,
    gpuModule ? /^- GPU module: engine-\w+-gpu\. Network: .+ \([\w-]+\)\.$/
              : /^- GPU module: none in this build\. Network: .+ \([\w-]+\)\.$/,
    /^- Logical cores: 2\. Memory: (at least \d+ GB|not given)\. Power: .+\.$/,
    /^- Browser: .+ \d+[\d.]*/,
    /^- WebGPU adapter: .+\. JSPI: (present|absent)\.$/,
    /^- User agent: Mozilla/,
    /^- Positions: .+ positions\)\. Searched: after \d+(, \d+)* moves\.$/,
    new RegExp(`^\\| 1 \\| ${number} \\| ${number} \\| \\d+ \\| ${number} min \\| ${number} s \\| \\d+ MB \\|$`),
    new RegExp(`^\\| 2 \\| ${number} \\| ${number} \\| \\d+ \\| ${number} min \\| ${number} s \\| \\d+ MB \\|$`),
    gpuModule ? /^- Not run: (WebGPU gives no adapter \(no GPU\)|this browser has no WebGPU)\.$/
              : /^- Not run: this build has no GPU module\.$/,
    /^- At the end of the largest pool's measure: the whole page .+, the page's JavaScript heap .+\.$/,
    gpuModule ? /^- Download, by the manifest: the CPU workers' files [\d.]+ MB, the GPU's [\d.]+ MB more\./
              : /^- Download, by the manifest: the CPU workers' files [\d.]+ MB\. Transferred/,
    /^- [\d.]+ minutes from Start to the end\./,
  ]) expect(copied.split("\n").some(l => line.test(l)), `the block lacks ${line}:\n${copied}`).toBe(true);
  return copied;
}

/** A run from Start to its end, with the tab hidden during the measure of 2 workers: the block that it copies. */
async function run(page: Page, url: string, site: string, gpuModule = true) {
  await checkPlan(page, url, 2, "1 and 2");
  await page.getByRole("button", { name: "Start" }).click();
  const progress = page.getByTestId("measure-progress");
  await expect(progress).toContainText("2 workers, searching", { timeout: RUN_WAIT });
  await setHidden(page, true);
  await expect(page.getByRole("alert")).toContainText("The tab was hidden, so the measure of 2 workers stopped.");
  await setHidden(page, false);
  await page.getByRole("button", { name: "Run it again" }).click();
  const copied = await checkResults(page, site, gpuModule);
  expect(copied).toMatch(/Stopped because the tab was hidden: 2 workers \(\d\d:\d\d:\d\d UTC\)\.$/);
  return copied;
}

const SIXTEEN = "1, 2, 3, 4, 6, 8, 12 and 16";

test("Hedge School's engine measure measures fewer pool sizes above 4 workers", async ({ page }) => {
  await setUp(page, 16);
  await checkPlan(page, PATH, 16, SIXTEEN);
});

test("Hedge School's engine measure runs to its end, stops while the tab is hidden, and copies every measure", async ({ page }) => {
  await setUp(page);
  const copied = await run(page, PATH, "Hedge School");
  expect(copied).toMatch(/^- Positions: Enclosure, the sample game \(.+, 120 positions\)\./m);
});

test("Cyanotype's engine measure measures fewer pool sizes above 4 workers", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await setUp(page, 16);
  await checkPlan(page, new URL(PATH, CYANOTYPE).href, 16, SIXTEEN);
});

test("Cyanotype's engine measure runs to its end with Blueprints' engine, stops while the tab is hidden, and copies every measure", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await setUp(page);
  const copied = await run(page, new URL(PATH, CYANOTYPE).href, "Cyanotype");
  expect(copied).toMatch(/^- Positions: Blueprints, the review's test game \(StampDuty against itself, 120 positions\)\./m);
});

test("Mistak's engine measure measures fewer pool sizes above 4 workers", async ({ page }) => {
  test.skip(!MISTAK, "MISTAK_BASE_URL gives no Mistak preview");
  await setUp(page, 16);
  await checkPlan(page, new URL(PATH, MISTAK).href, 16, SIXTEEN);
});

test("Mistak's engine measure runs to its end with Takumi on the processor, stops while the tab is hidden, and copies every measure", async ({ page }) => {
  test.skip(!MISTAK, "MISTAK_BASE_URL gives no Mistak preview");
  await setUp(page);
  const copied = await run(page, new URL(PATH, MISTAK).href, "Mistak", false);
  expect(copied).toMatch(/^- Positions: Tak 5x5, komi 2, the review's test game \(15 positions\)\./m);
});
