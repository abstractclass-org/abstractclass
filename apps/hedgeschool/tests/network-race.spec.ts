// A network chosen while the first network loads (abscls-pthl): the page's start work runs once, whichever network
// loads first, and no position is searched twice (@abstractclass/analysis/session.svelte.ts, EngineSession.start and
// sweep). The cases hold each network's file until the case lets it go, in either order: the network chosen first, as
// from the browser's cache, or the first network first. On the review: review_open and review_done once each, and on
// Review again on a review snapshot the line that says why the game is reviewed again, with no second review_open (the
// snapshot counted the open). That line shows only for the network of the game's last review: there the game's network
// changes on the snapshot, and the case chooses the last review's network again after the click. On the Analysis
// board: analysis_open and its import_game once each. A count of the analysis requests to the engine's workers finds no
// request sent twice. The events come from PostHog's requests and beacons, on check:all's build with its made-up
// PostHog key (tests/posthog.ts). Cyanotype and Mistak ship one network each (their engine.lock.json, so their
// manifest), a pool loads no network that the manifest lacks (EnginePool.start), and every way to another network
// checks that the site ships it (settingsStore, ownSettingsOf, addressNetwork): their pages cannot reach the race, and
// packages/analysis/src/session.test.ts holds their case. The games are the first turns of the layout test's game, and
// the engine runs on the CPU. Run:
// npm run test:layout -- --project=chromium tests/network-race.spec.ts, with BASE_URL.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { firstTurns } from "./records.ts";
import { earlierReview, EARLIER_REVIEWED, openReviewFile } from "./review-file.ts";
import { NETWORK_WORDS } from "./network-hold.ts";
import { keepBefore } from "./keep-before.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE_PATH = "tests/fixtures/hedgefund-review.json";
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as Record<string, unknown> & { record: string };
/** The game's first three turns: five moves. */
const TURNS = 3, MOVES = 5;
const RECORD = firstTurns(FIXTURE.record, TURNS);

/** Hedge School's networks, from its engine lock. */
const LOCK = JSON.parse(readFileSync(new URL("../engine.lock.json", import.meta.url), "utf8")) as
  { artifacts: { id: string; kind: string; displayName?: string }[] };
const network = (name: string) => LOCK.artifacts.find(a => a.kind === "model" && a.displayName === name)!.id;
/** The network of the settings, which the page loads first, and the network that the case chooses meanwhile: the
 *  two on the menu. */
const FIRST = network("HedgeFund 0.2"), CHOSEN = network("HedgeFund 0.2 Lite");
/** The two networks' choices in the Network setting: each its name, then its download, with no-break spaces. */
const FIRST_RADIO = /^HedgeFund\s0\.2\s\(/, CHOSEN_RADIO = /^HedgeFund\s0\.2\sLite\s\(/;
/** The engine's settings: on at the lite review, on the CPU, with two workers. */
const ENGINE = { on: true, review: "lite", visits: 512, gpu: "off", workers: 2, network: FIRST };

/** The game's record alone, as a review file with no review and no results: the review starts from the rules. */
const NEW_GAME = { name: "new-game.json", mimeType: "application/json",
                   buffer: Buffer.from(JSON.stringify({ ...FIXTURE, record: RECORD, review: null, branches: null, analyses: [] })) };
/** The same game as a review by an earlier engine, which opens as a review snapshot (review-file.ts, earlierReview).
 *  Its review names the chosen network. A file's game keeps the network that it came with (src/routes/review/
 *  +page.svelte, `own`), and the line that says why the game is reviewed again shows only for the network of the
 *  game's last review (reviewAgainWhy, packages/analysis/src/games.ts). */
function earlierGame() {
  const file = earlierReview(FIXTURE_PATH, { keep: edges => edges <= MOVES }) as { buffer: Buffer };
  const json = JSON.parse(file.buffer.toString("utf8"));
  const review = { ...json.review, network: CHOSEN, networkName: "HedgeFund 0.2 Lite" };
  return { name: "earlier-game.json", mimeType: "application/json",
           buffer: Buffer.from(JSON.stringify({ ...json, record: RECORD, branches: null, review })) };
}
/** The line under the review's progress for a game reviewed again because the engine or its network changed
 *  (againFor in src/routes/review/+page.svelte). */
const AGAIN_LINE = /^We updated .+ after this game's last review, so the engine reviews the game again\.$/;

lookLikeAVisitor();

/** A network's file held until `release` runs. `asked` says whether the page asked for it. */
type Held = { asked: () => boolean; release: () => void };
async function hold(page: Page, id: string): Promise<Held> {
  let release!: () => void, asked = false;
  const released = new Promise<void>(resolve => (release = resolve));
  await page.route(new RegExp(`/engine/${id}/model[^/]*$`), async route => {
    asked = true;
    await released;
    await route.continue().catch(() => {}); // the pool that asked may have ended meanwhile
  });
  return { asked: () => asked, release };
}

/** Counts each analysis request that the page sends to the engine's workers, by the request itself: a message
 *  `search`, or a `call` whose request is an analysis (packages/engine/src/client.ts, analyse). A search in slices
 *  goes on in the worker, with no other message. The map stage's searches (32 visits, in slices) are left out: one
 *  that gives way runs again (design 05). */
function countAnalyses() {
  const sent: Record<string, number> = {};
  (window as unknown as { analyses: Record<string, number> }).analyses = sent;
  const post = Worker.prototype.postMessage as (this: Worker, ...args: unknown[]) => void;
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
    const { type, request } = (args[0] ?? {}) as { type?: string; request?: { id?: string; maxVisits?: number; slice?: object } };
    const map = !!request?.slice && request.maxVisits === 32;
    if (!map && (type === "search" || (type === "call" && request?.id === "a"))) {
      const key = JSON.stringify(request);
      sent[key] = (sent[key] ?? 0) + 1;
    }
    post.apply(this, args);
  };
}
/** The analysis requests that the page sent, with the count of each. */
const analyses = (page: Page) =>
  page.evaluate(() => (window as unknown as { analyses: Record<string, number> }).analyses);

/** Chooses a network in the engine settings' panel: the chosen network, or the network that `radio` names. */
async function chooseNetwork(page: Page, radio = CHOSEN_RADIO) {
  const button = page.getByRole("button", { name: "Engine settings" }), panel = page.getByRole("region", { name: "Engine settings" });
  if (!(await panel.isVisible())) await button.click();
  await panel.getByRole("radiogroup", { name: "Network" }).getByRole("radio", { name: radio }).click();
}

let sent: Sent[];
test.beforeEach(async ({ page, context }) => {
  sent = await answerPostHog(context);
  await keepBeacons(context);
  await page.addInitScript(countAnalyses);
  // No opening book: it holds the game's first positions, and the review would take their values from it, with no
  // search (book-review.spec.ts, "the book not loaded")
  await page.route("**/test-book/**", route => route.abort());
});

/** The site's parameters of each event named `name` that the pages in the tab of `page` sent so far. */
const events = async (page: Page, name: string) => named(await withBeacons(page, sent), name);
/** Waits until the pages in the tab of `page` sent the event `name` once. */
const sentOnce = (page: Page, name: string) => () =>
  expect.poll(async () => (await events(page, name)).length, { timeout: 60_000 }).toBe(1);

/** Leaves the page for the About page, and waits for its page leave: PostHog's client sends the events that it holds
 *  as the page goes. */
async function leave(page: Page) {
  const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave").length;
  const before = await leaves();
  await page.goto("/about");
  await expect.poll(leaves, { timeout: 15_000 }).toBeGreaterThan(before);
}

/** Lets the two networks load in the order of the case. `started` waits until the page's start has answered, once
 *  the first network loaded. The page says that the network loads until the chosen network's pool takes over. */
async function loadInOrder(page: Page, first: Held, chosen: Held, chosenFirst: boolean, started: () => Promise<void>) {
  await expect.poll(first.asked, { message: "the page asks for the first network", timeout: 60_000 }).toBe(true);
  await expect.poll(chosen.asked, { message: "the page asks for the chosen network", timeout: 60_000 }).toBe(true);
  const loads = page.getByText(NETWORK_WORDS);
  await expect(loads.first()).toBeVisible();
  if (chosenFirst) {
    chosen.release();
    await expect(loads).toHaveCount(0, { timeout: 180_000 });
    first.release();
    await page.waitForTimeout(3000); // the first network loads meanwhile, and its start answers
  } else {
    first.release();
    await started();
    chosen.release();
    await expect(loads).toHaveCount(0, { timeout: 180_000 });
  }
}

/** Fails when the page sent an analysis request twice, or sent `least` requests at most. */
async function eachSearchedOnce(page: Page, least = 0) {
  const counts = await analyses(page);
  expect(Object.keys(counts).length, "the analysis requests that the count saw").toBeGreaterThan(least);
  expect(Object.entries(counts).filter(([, n]) => n > 1), "the analysis requests sent more than once").toEqual([]);
}

for (const chosenFirst of [true, false]) {
  const order = chosenFirst ? "the chosen network loads first" : "the first network loads first";

  test(`the review's start, with a network chosen while the first loads, ${order}: review_open and review_done once, no search twice`, async ({ page }) => {
    test.setTimeout(360_000);
    const first = await hold(page, FIRST), chosen = await hold(page, CHOSEN);
    await openReviewFile(page, NEW_GAME, { engine: ENGINE });
    await chooseNetwork(page);
    await loadInOrder(page, first, chosen, chosenFirst, sentOnce(page, "review_open"));
    await expect(page.getByText(/^Review done:/)).toBeVisible({ timeout: 240_000 });
    await eachSearchedOnce(page, MOVES);
    await leave(page);
    const review = (await withBeacons(page, sent)).filter(e => e.event.startsWith("review_"))
      .map(e => `${e.event} done_before=${e.properties.done_before}`);
    expect(review).toEqual(["review_open done_before=false", "review_done done_before=undefined"]);
  });

  test(`Review again on a review snapshot, with a network chosen while the first loads, ${order}: the line says why, and no second review_open`, async ({ page }) => {
    test.setTimeout(240_000);
    const first = await hold(page, FIRST), chosen = await hold(page, CHOSEN);
    await openReviewFile(page, earlierGame(), { engine: { ...ENGINE, on: false } });
    await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 60_000 });
    // The game's network changed on the review snapshot, which searches nothing: Review again starts with it
    await chooseNetwork(page, FIRST_RADIO);
    // The start reads the settings' network as the click runs: the game's last network, chosen after it, loads for its
    // analysis
    await page.getByRole("button", { name: "Review again" }).click();
    await chooseNetwork(page);
    await loadInOrder(page, first, chosen, chosenFirst,
                      () => expect(page.getByText(AGAIN_LINE)).toBeVisible({ timeout: 60_000 }));
    await expect(page.getByText(AGAIN_LINE)).toBeVisible({ timeout: 60_000 });
    await leave(page);
    expect(await events(page, "review_open")).toEqual([expect.objectContaining({ done_before: true })]);
  });

  test(`the Analysis board's start, with a network chosen while the first loads, ${order}: analysis_open and import_game once, no search twice`, async ({ page }) => {
    test.setTimeout(240_000);
    const first = await hold(page, FIRST), chosen = await hold(page, CHOSEN);
    await keepBefore(page, ENGINE_KEY, ENGINE);
    await page.goto("/analysis#" + new URLSearchParams({ record: RECORD, via: "pasted_record" }));
    await expect(page.locator("main.review:not([aria-busy])")).toBeVisible({ timeout: 120_000 });
    await chooseNetwork(page);
    await loadInOrder(page, first, chosen, chosenFirst, sentOnce(page, "analysis_open"));
    await page.waitForTimeout(3000); // a second search of the position on screen would start meanwhile
    await eachSearchedOnce(page);
    await leave(page);
    expect(await events(page, "analysis_open")).toHaveLength(1);
    expect(await events(page, "import_game")).toEqual([expect.objectContaining({ import_to: "analysis", import_source: "pasted_record" })]);
  });
}
