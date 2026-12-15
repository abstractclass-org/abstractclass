// A network chosen that does not load (abscls-61561): the analysis goes back to the network that it used before
// (@abstractclass/analysis/session.svelte.ts, EngineSession's #goBack), on the review and on the Analysis board. The
// case aborts the chosen network's download once the page has results from the first. The line above the analysis says
// that the network did not load (packages/site/src/engineLines.ts, networkBackLine), the engine settings name the first
// network again, and so do the settings kept in the browser. The positions get results again: the review is done again,
// and the board's position on screen has its search again. The engine's error report of kind "load" goes once, on
// check:all's build with its made-up PostHog key (tests/posthog.ts). Cyanotype and Mistak ship one network each (their
// engine.lock.json): their pages cannot choose another, and packages/analysis/src/session.test.ts holds their case
// (network-race.spec.ts says why, path by path). The games are the first turns of the layout test's game, and the
// engine runs on the CPU. Run:
// npm run test:layout -- --project=chromium tests/network-failure.spec.ts, with BASE_URL.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { firstTurns } from "./records.ts";
import { openReviewFile } from "./review-file.ts";
import { keepBefore } from "./keep-before.ts";
import { NETWORK_WORDS } from "./network-hold.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE_PATH = "tests/fixtures/hedgefund-review.json";
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Record<string, unknown> & { record: string };
const RECORD = firstTurns(FIXTURE.record, 3);

/** Hedge School's networks, from its engine lock. */
const LOCK = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; displayName?: string }[] };
const network = (name: string) => LOCK.artifacts.find(a => a.kind === "model" && a.displayName === name)!.id;
/** The network of the settings, which loads, and the network that the case chooses, which does not load. */
const FIRST = network("HedgeFund 0.2"), CHOSEN = network("HedgeFund 0.2 Lite");
/** The two networks' choices in the Network setting: each its name, then its download, with no-break spaces. */
const FIRST_RADIO = /^HedgeFund\s0\.2\s\(/, CHOSEN_RADIO = /^HedgeFund\s0\.2\sLite\s\(/;
/** The engine's settings: on at the lite review, on the CPU, with two workers. */
const ENGINE = { on: true, review: "lite", visits: 512, gpu: "off", workers: 2, network: FIRST };

/** The game's record alone, as a review file with no review and no results: the review starts from the rules. */
const NEW_GAME = { name: "new-game.json", mimeType: "application/json",
                   buffer: Buffer.from(JSON.stringify({ ...FIXTURE, record: RECORD, review: null, branches: null,
                                                         analyses: [] })) };
/** The line above the analysis once it went back to the first network. */
const BACK_LINE = "The engine did not load the network that you selected. " +
  "It continues with the network that it used before.";

lookLikeAVisitor();

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
  // No opening book: it holds the game's first positions, and the review would take their values from it, with no
  // search (book-review.spec.ts, "the book not loaded")
  await page.route("**/test-book/**", route => route.abort());
});

/** Opens the engine settings' panel, and gives its Network setting. */
async function networks(page: Page) {
  const button = page.getByRole("button", { name: "Engine settings" });
  const panel = page.getByRole("region", { name: "Engine settings" });
  if (!(await panel.isVisible())) await button.click();
  return panel.getByRole("radiogroup", { name: "Network" });
}

/** Chooses the network that does not load. Its download fails once `fail` runs: until then the analysis has dropped
 *  the first network's results and waits. */
async function chooseFailing(page: Page): Promise<{ fail: () => void }> {
  let fail!: () => void;
  const failed = new Promise<void>(resolve => (fail = resolve));
  await page.route(new RegExp(`/engine/${CHOSEN}/model[^/]*$`), async route => {
    await failed;
    await route.abort().catch(() => {});
  });
  await (await networks(page)).getByRole("radio", { name: CHOSEN_RADIO }).click();
  return { fail };
}

/** The line shows, the settings name the first network again, on the page and in the browser, and the error goes in
 *  the report once. */
async function wentBack(page: Page) {
  await expect(page.getByRole("alert").filter({ hasText: BACK_LINE })).toBeVisible({ timeout: 60_000 });
  const menu = await networks(page);
  await expect(menu.getByRole("radio", { name: FIRST_RADIO })).toBeChecked();
  await expect(menu.getByRole("radio", { name: CHOSEN_RADIO })).not.toBeChecked();
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}").network, ENGINE_KEY))
    .toBe(FIRST);
}

/** The engine's error reports of kind "load" that the pages in the tab of `page` sent, once it left for the About
 *  page: PostHog's client sends the events that it holds as the page goes. */
async function loadErrors(page: Page) {
  const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave").length;
  const before = await leaves();
  await page.goto("/about");
  await expect.poll(leaves, { timeout: 15_000 }).toBeGreaterThan(before);
  return named(await withBeacons(page, sent), "engine_error").filter(e => e.error_kind === "load");
}

test("the review: a network chosen that does not load gives the analysis back to the first network, " +
     "which reviews again", async ({ page }) => {
  test.setTimeout(360_000);
  await openReviewFile(page, NEW_GAME, { engine: ENGINE });
  const done = page.getByText(/^Review done:/);
  await expect(done).toBeVisible({ timeout: 240_000 });
  const chosen = await chooseFailing(page);
  await expect(done).toHaveCount(0); // the review starts again for the network chosen
  chosen.fail();
  await wentBack(page);
  // The review is done again: the first network's results come from the store
  await expect(done).toBeVisible({ timeout: 120_000 });
  expect(await loadErrors(page)).toHaveLength(1);
});

test("the Analysis board: a network chosen that does not load gives the analysis back to the first network",
     async ({ page }) => {
  test.setTimeout(240_000);
  await keepBefore(page, ENGINE_KEY, ENGINE);
  await page.goto("/analysis#" + new URLSearchParams({ record: RECORD, via: "pasted_record" }));
  await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
  // The line beside the position's search: its visits once the search is done (at its time limit on a slow machine),
  // the network's load while it loads
  const searched = page.getByText(/^[\d,]+ visits( · time limit)?$/), loads = page.getByText(NETWORK_WORDS);
  await expect(searched).toBeVisible({ timeout: 120_000 });
  const chosen = await chooseFailing(page);
  await expect(loads).toBeVisible(); // the analysis starts again for the network chosen
  await expect(searched).toHaveCount(0);
  chosen.fail();
  await wentBack(page);
  await expect(searched).toBeVisible({ timeout: 120_000 });
  await expect(loads).toHaveCount(0);
  expect(await loadErrors(page)).toHaveLength(1);
});
