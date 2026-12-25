// Cyanotype's home board (its design 33, as Hedge School's design 22) on its preview (CYANOTYPE_BASE_URL): the scenes
// of apps/cyanotype/src/lib/home/replay.json, which its scripts/home-replay.mjs writes from stored reviews. The home
// page asks the engine for nothing while the board plays: no worker, no message to a worker and no request for the
// engine's files. And each scene's labels are the Review tab's labels by move for the same game, reviewed there from the
// same stored review with the engine off. The label's badge of each scene's labelled move is no smaller than on Hedge
// School's home board. The zoom onto the move is a cut with reduced motion, and moves nothing else on the page. The
// cases of the badge and the zoom step the page's clock: in real time they wait only for the page to load, with its
// fonts and its scenes. Without the engine's files the tests skip, with a message. Run:
// npm run test:layout -- tests/cyanotype-home.spec.ts, with CYANOTYPE_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { countEngineWork, engineWork } from "./engine-work.ts";
import { CYANOTYPE, OTHER_STORED, STORED, TEST_GAME, TURNS, noReview, pasteRecord, readStored, storeReview,
         testRecord } from "./cyanotype-review.ts";
import { turnFromCount } from "../../../packages/analysis/src/turns.ts";
import { LABEL_TEXT } from "../../../packages/analysis/src/model.ts";
import { BAD_LABELS, type Label } from "../../../packages/analysis/src/labels.ts";

/** A scene's frame, with only what the tests read: the labels on the moves of the turn so far, the last move first, and
 *  the holds before and on the scene's labelled move. */
type Frame = { m: { label: Label }[]; hold?: "before" | "moment" };
/** The replay: the scenes, and where each comes from (`made.games`, by scene): the stored review's file, the game's
 *  record (a file in apps/cyanotype/src/lib/review/fixtures) and the scene's first position in the game. */
const REPLAY = JSON.parse(readFileSync(new URL("../../cyanotype/src/lib/home/replay.json", import.meta.url), "utf8")) as {
  made: { games: { review: string; record: string; from: number }[] }; scenes: { frames: Frame[] }[];
};

/** The stored review of a file name in `made.games`, with its game and its turns: STORED, or one of OTHER_STORED. */
function storedOf(review: string) {
  const all = [{ file: STORED, game: TEST_GAME, turns: TURNS }, ...OTHER_STORED];
  const found = all.find(s => s.file.split("/").pop() === review);
  if (!found) throw new Error(`replay.json's scene comes from ${review}, which is no stored review of the tests`);
  return found;
}

/** The Review tab's labels by move of its game, in the order of the moves: each move's title starts with its label's
 *  word when the review judges by move (ReviewView.svelte, turnMoves). */
async function reviewLabels(page: Page): Promise<(Label | null)[]> {
  const byWord = new Map(Object.entries(LABEL_TEXT).map(([label, word]) => [word, label as Label]));
  const titles = await page.locator("button.mv[data-path]").evaluateAll(es => es.map(e => e.getAttribute("title") ?? ""));
  return titles.map(t => byWord.get(t.split(":")[0]) ?? null);
}

test.beforeEach(async ({ context, page }) => {
  await declineGames(context); // the consent banner would cover the page (cyanotype-consent.ts)
  const skipped = await noReview(page);
  test.skip(!!skipped, skipped);
});

test("the home board asks the engine for nothing", async ({ page }) => {
  // Each worker that the page makes, each message to one, and each request for the engine's files
  await page.addInitScript(countEngineWork);
  const engine: string[] = [];
  page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/engine/")) engine.push(r.url()); });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(new URL("/", CYANOTYPE).href);
  // The scenes load, and the board plays them: a move every 1 to 2 seconds (@abstractclass/site/Replay.svelte). The
  // build names the scenes' file by its hash, so the board's change shows that they loaded.
  const board = page.getByRole("img", { name: "Blueprints board" });
  const still = await board.innerHTML();
  await expect.poll(() => board.innerHTML(), { timeout: 30_000 }).not.toBe(still);
  await page.waitForTimeout(8_000);
  expect(await engineWork(page), "the workers that the home page made, and the messages to them")
    .toEqual({ workers: 0, messages: 0, searches: 0 });
  expect(engine, "the home page's requests for the engine's files").toEqual([]);
});

/** How long each frame shows, in ms (@abstractclass/site/Replay.svelte), with Math.random at 0 (openStepped). */
const showsFor = ({ hold }: Frame) => (hold === "before" ? 2600 : hold === "moment" ? 4000 : 1000);
/** How long the cases look at a labelled move's moment, in ms, in steps of LOOK_STEP: longer than the zoom onto it
 *  (HomeBoard.svelte, ZOOM_MS), and less than the moment. */
const LOOK = 1000, LOOK_STEP = 50;
/** How long before a labelled move the cases look at the frame before it, in ms. */
const LEAD = 200;
/** The least diameter of the label's badge in px, at a desktop's width and a phone's: that of Hedge School's home
 *  board, where its mark is easy to read. Without the zoom onto the move, the badges on the field have 3.9 to 6.4 px.
 *  Their size comes from the board's width alone, which no text sets: it is the same in Linux's font as in Windows'. */
const SIZES = [{ width: 1280, height: 900, badge: 13.3 }, { width: 390, height: 844, badge: 11 }];

/** The badges on the home board, on the field and in the hands: each one's label, and its diameter in px. */
const badgesOf = (page: Page) => page.locator('main circle[style*="-fill"]').evaluateAll(es => es.map(e =>
  ({ label: /--([\w-]+)-fill/.exec(e.getAttribute("style")!)![1], size: e.getBoundingClientRect().width })));
/** The part of the board that the field shows, as its viewBox. */
const viewOf = (page: Page) => page.getByRole("img", { name: "Blueprints board" }).getAttribute("viewBox");
/** The labels of `badges` or of a frame's moves, in the order of their names: the board draws the hands' apart. */
const labelsIn = (labelled: { label: string }[]) => labelled.map(l => l.label).sort();

/** Opens the home page with its clock stopped: only `page.clock.runFor` moves its timers and its animation frames. */
async function openStepped(page: Page) {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(new URL("/", CYANOTYPE).href);
}

/** Plays the scenes on the page of openStepped, and stops at each scene's labelled move. It calls `step` LEAD ms before
 *  the move. At the move it runs the clock LOOK ms on, and calls `step` after each LOOK_STEP, then `end` with the
 *  scene's name. */
async function eachMoment(page: Page,
                          { step, end }: { step?: () => Promise<void>; end?: (name: string) => Promise<void> }) {
  const [first, second] = REPLAY.scenes[0].frames;
  expect(labelsIn(first.m), "the first two frames differ by their labels").not.toEqual(labelsIn(second.m));
  // The scenes load in real time, and their first timer starts then. So the clock runs in short steps until the second
  // frame shows: from there each frame's time is known, to one of these steps.
  await expect.poll(async () => {
    await page.clock.runFor(100);
    return labelsIn(await badgesOf(page));
  }, { message: "the scenes play", timeout: 60_000, intervals: [20] }).toEqual(labelsIn(second.m));
  let skip = -showsFor(first);
  for (const [k, { frames }] of REPLAY.scenes.entries()) {
    const at = frames.findIndex(f => f.hold === "moment"), name = `scene ${k + 1}`;
    await page.clock.runFor(frames.slice(0, at).reduce((sum, f) => sum + showsFor(f), skip - LEAD));
    expect(labelsIn(await badgesOf(page)), `${name}: the labels before its labelled move`)
      .toEqual(labelsIn(frames[at - 1].m));
    await step?.();
    await page.clock.runFor(LEAD);
    for (let t = 0; t < LOOK; t += LOOK_STEP) {
      await page.clock.runFor(LOOK_STEP);
      await step?.();
    }
    expect(labelsIn(await badgesOf(page)), `${name}: the labels at its labelled move`).toEqual(labelsIn(frames[at].m));
    await end?.(name);
    skip = frames.slice(at).reduce((sum, f) => sum + showsFor(f), 0) - LOOK;
  }
}

for (const { badge, ...viewport } of SIZES) {
  test(`each labelled move's badge is as big as Hedge School's at ${viewport.width} pixels`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openStepped(page);
    await eachMoment(page, { end: async name => {
      for (const { label, size } of await badgesOf(page))
        expect.soft(size, `${name}: the ${label} badge's diameter`).toBeGreaterThanOrEqual(badge);
    } });
  });

  test(`the board's zoom moves nothing else on the page at ${viewport.width} pixels`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openStepped(page);
    // The place and the size of each element outside the board, the page's heading and its footer among them
    const places = () => page.getByRole("img", { name: "Blueprints board" }).evaluate(field => {
      const board = field.closest(".board")!;
      return [...document.body.querySelectorAll("*")].filter(e => !board.contains(e)).map(e => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return `${e.localName} ${[x, y, width, height].join(" ")}`;
      });
    });
    // The page's fonts load in real time, and a late one would move its text
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    let first: string[] | undefined; // before the first scene's labelled move
    const views = new Set<string | null>();
    await eachMoment(page, { step: async () => {
      views.add(await viewOf(page));
      const now = await places();
      first ??= now;
      expect(now, "the elements outside the board").toEqual(first);
    } });
    expect(first!.some(e => e.startsWith("h1 ")), "the page's heading is outside the board").toBe(true);
    // More views than each scene's own and its labelled move's: the steps saw the zoom on its way
    expect(views.size, "the views of the board in the steps").toBeGreaterThan(2 * REPLAY.scenes.length);
  });
}

test("with reduced motion the board cuts to the first labelled move", async ({ page }) => {
  const [{ badge, ...viewport }] = SIZES, { frames } = REPLAY.scenes[0], moment = frames.find(f => f.hold === "moment")!;
  expect(labelsIn(frames[0].m), "the first frame differs from the labelled move's by its labels")
    .not.toEqual(labelsIn(moment.m));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize(viewport);
  await openStepped(page);
  await expect.poll(async () => labelsIn(await badgesOf(page)), { message: "the labelled move shows", timeout: 60_000 })
    .toEqual(labelsIn(moment.m));
  // The clock has not run since the page opened, so a zoom would still be at its start
  const view = await viewOf(page), [{ size: shown }] = await badgesOf(page);
  expect(shown, "the badge's diameter at once").toBeGreaterThanOrEqual(badge);
  for (let t = 0; t < LOOK; t += LOOK_STEP) {
    await page.clock.runFor(LOOK_STEP);
    expect(await viewOf(page), `the board's view ${t + LOOK_STEP} ms later`).toBe(view);
  }
});

for (const [k, { review, record, from }] of REPLAY.made.games.entries()) {
  test(`scene ${k + 1}'s labels are the Review tab's for ${record}`, async ({ page }) => {
    test.setTimeout(5 * 60_000);
    const { file, game, turns } = storedOf(review);
    expect(game, `${review}'s game`).toBe(record);
    // The game reviewed from the stored review's results alone, judged by move
    await storeReview(page, { judge: "edge" }, { results: readStored(file).analyses });
    await pasteRecord(page, testRecord(turns, game));
    await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
    const labels = await reviewLabels(page);

    const frames = REPLAY.scenes[k].frames;
    expect(frames.some(f => f.m.some(m => BAD_LABELS.includes(m.label))),
           "the scene shows a bad move's label").toBe(true);
    frames.forEach((frame, f) => {
      const i = from + f; // the frame's position: the moves of its turn so far are i - 1, and i - 2 when i - 1 is second
      const moves = i === 0 ? [] : turnFromCount(i - 1).first ? [i - 1] : [i - 1, i - 2];
      const shown = moves.map(j => labels[j]).filter(l => l !== null);
      expect(frame.m.map(m => m.label), `the labels of frame ${f + 1}, the position after move ${i}`).toEqual(shown);
    });
  });
}
