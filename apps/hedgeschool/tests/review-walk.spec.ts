// A walk through the stored reviews of the three sites, with the arrow keys from the start to the end and back, judged
// by turn and then by move, with the display's layers on. A page error at one position alone stops the page there. A
// test that opens a review at a few positions does not meet it: two labels at one address of Cyanotype's hand did so.
//
// Each step waits until the move list marks the position's move. A fault is a page that stays where it was, a
// `pageerror`, or the site's error page ("An error stopped this page."). It names the game, the way, the position and
// its move, and the errors thrown since the look before (readErrors). An error that comes after a step's look, from a
// timer or a worker's answer, shows at the next step, and the walk ends with a look after a rest (REST). The engine is
// off, so nothing searches.
//
// The layers: the board's own, the notes, the quality labels and both chart lines are on all the way. A click on the
// first candidate at each position pins the engine's line. The rules' worker answers with the line's cuts and captures,
// often after the walk has gone on. The page keeps the answer, so the way back draws them at once. The threat is on all
// the way back: with no search it shows its note's row alone. Hedge School's area map changes its style at the end of
// each way, so all three styles show, and "After vs before" by turn and by move. No walk here shows these:
// - the threat's line, which needs a search after a pass: no stored review holds one,
// - the weak walls, which need an evaluation by the engine (Hedge School only: the switch is on, with no marks),
// - an area map on Cyanotype or on Mistak: neither site has one.
// Mistak judges by move alone, as its turn is one move. Its walk stays on the game: it opens no kept variation.
//
// Left out, to keep the file under about 2 minutes:
// - Hedge School's book-left and book-never: 25 positions with cuts each, as book-trap,
// - Cyanotype's whole games cyanotype-whole, cyanotype-seed12-whole, cyanotype-seed13 and cyanotype-seed16 (121
//   positions each), and cyanotype-seed12, the first 23 turns of one of them. Their kinds of moves are those of
//   cyanotype-seed14, which has the most edits,
// - cyanotype-seed14 by move: cyanotype and cyanotype-twin-turn go by move too, and have each of its kinds of turns but
//   its last, one placement that ends the game.
// Run: npx playwright test tests/review-walk.spec.ts, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import type { Display } from "../../../packages/review/src/game.ts";
import { STOPPED_LINE } from "../../../packages/site/src/pageError.ts";
import { parseRecord as readBlueprints } from "../../cyanotype/src/lib/game/record.ts";
import { parseRecord as readTak } from "../../mistak/src/lib/game/record.ts";
import { DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";
import { parseRecord as readEnclosure } from "../src/lib/game/record.ts";
import { declineGames } from "./cyanotype-consent.ts";
import {
  OTHER_STORED, STORED, noReview, pasteRecord, readStored, reviewStoredFile, storeReview, testRecord,
} from "./cyanotype-review.ts";
import { countEngineWork, expectNoSearch } from "./engine-work.ts";
import { keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { openReviewFile } from "./review-file.ts";

/** Every layer that the display settings hold, on each site: a site takes those that it has. The engine's line draws at
 *  once, not one move at a time, so a step waits for no timer. The type holds the settings' names. walkBy checks the
 *  switches on the page, which hold the names of the board's layers too. */
const EVERY_LAYER = {
  judge: "turn", reviewFor: "both", lineSteps: false, notes: true, scoreLine: true, areaLine: true,
  layers: { regions: true, protected: true, candidates: true, marks: true, coordinates: true },
  areaMap: { review: true, board: true }, weakWalls: { review: true, board: true },
  mapStyle: "difference", mapMin: { ownership: 0, change: 0, difference: 0 },
} satisfies Partial<Omit<Display, "layers">> & { layers: Record<string, boolean> };
/** The longest wait for one position, and the rest before a walk's last look, in ms. */
const STEP_WAIT = 20_000, REST = 300;

/** What a walk counts, there and back: the positions with the first candidate pinned, those where the board draws its
 *  line (a line of few visits is not drawn), and those with the area map. */
type Seen = { pinned: number; lines: number; maps: number };
/** The page's errors: those of `pageerror`, and the text of each error that the page's code threw since the last good
 *  step. The first is the cause: the review's end, as the error page takes its place, can throw more. */
type Errors = { uncaught: string[]; thrown: string[] };

/** Reads the page's errors from now on. The site's error page takes the place of an error that SvelteKit caught: its
 *  text goes to the error report alone, not to `pageerror` or the console. So Chromium's debugger gives the text: it
 *  stops at each error that the code throws, caught or not, and goes on at once. A caught error alone is no fault. */
async function readErrors(page: Page): Promise<Errors> {
  const errors: Errors = { uncaught: [], thrown: [] };
  page.on("pageerror", e => errors.uncaught.push(String(e)));
  const debug = await page.context().newCDPSession(page);
  debug.on("Debugger.paused", ({ data }) => {
    const text = String(data?.description ?? data?.value ?? "").split("\n    at ")[0];
    if (!errors.thrown.includes(text)) errors.thrown.push(text);
    debug.send("Debugger.resume").catch(() => { /* the page went on, or closed */ });
  });
  await debug.send("Debugger.enable");
  await debug.send("Debugger.setPauseOnExceptions", { state: "all" });
  return errors;
}

/** Waits, in the page, until the move list marks the move at `path` (none at the start), then pins the first candidate,
 *  whose line the board draws, and gives the page one frame to show it, and `rest` ms more. Answers what it shows. */
const atPosition = (page: Page, path: string, rest: number) => page.evaluate(async ({ path, rest, stoppedLine, wait }) => {
  const frame = () => new Promise(done => requestAnimationFrame(done));
  const review = () => document.querySelector("main.review");
  const stopped = () => !review() && document.body.innerText.includes(stoppedLine);
  const here = () => review()
    && (document.querySelector('[data-path][aria-current="location"]')?.getAttribute("data-path") ?? "") === path;
  const pinned = () => !!document.querySelector('tr[data-rank][class*="inset_3px"]');
  const end = performance.now() + wait;
  while (!here() && !stopped() && performance.now() < end) await frame();
  const reached = here();
  // A second click would unpin it
  if (reached && !pinned()) document.querySelector<HTMLElement>('tr[data-rank="1"]')?.click();
  await frame();
  if (rest) await new Promise(done => setTimeout(done, rest));
  return {
    reached, stopped: stopped(), pinned: pinned(), line: !!document.querySelector(".line, .line-piece, .line-arrow"),
    map: !!document.querySelector('.map-legend[aria-label="Area map"]'),
  };
}, { path, rest, stoppedLine: STOPPED_LINE.text, wait: STEP_WAIT });

/** Walks the open review of `moves` from the start to the end and back. Answers the first fault, or "", and counts in
 *  `seen` what the positions showed. */
async function walk(page: Page, moves: string[], errors: Errors, seen: Seen): Promise<string> {
  const step = async (k: number, way: string, rest = 0) => {
    const at = await atPosition(page, moves.slice(0, k).join(" "), rest);
    if (at.reached && !at.stopped && !errors.uncaught.length) {
      errors.thrown = [];
      seen.pinned += Number(at.pinned);
      seen.lines += Number(at.line);
      seen.maps += Number(at.map);
      return "";
    }
    const showed = at.reached ? "the page showed it"
      : `the page did not show it${at.stopped ? "" : ` in ${STEP_WAIT / 1000} s`}`;
    return `${way}, position ${k} of ${moves.length} (${k ? `after ${moves[k - 1]}` : "the start"}): ${showed}. `
      + `The error page: ${at.stopped ? "yes" : "no"}. pageerror: ${errors.uncaught.join(" | ") || "none"}. `
      + `Thrown since the look at the position before: ${errors.thrown.join(" | ") || "none"}`;
  };
  errors.thrown = []; // the errors that the page caught as it opened
  await page.keyboard.press("Home");
  let fault = await step(0, "to the end");
  for (let k = 1; k <= moves.length && !fault; k++) {
    await page.keyboard.press("ArrowRight");
    fault = await step(k, "to the end");
  }
  if (fault) return fault;
  await page.keyboard.press("x"); // the threat on
  await page.keyboard.press("Shift+T"); // the area map's next style
  for (let k = moves.length; k >= 0 && !fault; k--) {
    if (k < moves.length) await page.keyboard.press("ArrowLeft");
    fault = await step(k, "back");
  }
  if (fault) return fault;
  await expect(page.getByRole("button", { name: "Show threat" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("x"); // the threat off
  await page.keyboard.press("Shift+T");
  return step(0, "after the way back", REST);
}

/** Opens the display settings, does `use` there and closes them. */
async function inSettings(page: Page, use: (settings: Locator) => Promise<void>) {
  await page.getByRole("button", { name: "Display settings" }).click();
  const settings = page.getByRole("region", { name: "Display settings" });
  await use(settings);
  await settings.getByRole("button", { name: "Done" }).click();
}

/** Walks the open review of `game` once by each of `units`, the site's words for what the labels judge. `choice`: the
 *  site has the choice of the unit. `map`: it has an area map. */
async function walkBy(page: Page, units: string[], game: string, moves: string[], errors: Errors,
                      { choice = true, map = false } = {}) {
  // The rows can come after the review's first frame (ReviewView.svelte, `rowsDrawn`)
  await expect(page.locator(`[data-path="${moves.join(" ")}"]`).first()).toBeAttached({ timeout: 60_000 });
  for (const unit of units) {
    await inSettings(page, async settings => {
      // The site took EVERY_LAYER
      await expect(settings.getByRole("radio", { name: "Static" }), "the lines on the board").toBeChecked();
      await expect(settings.getByRole("switch", { checked: false }), "the layers that are off").toHaveCount(0);
      if (!choice) return;
      const by = settings.getByRole("radiogroup", { name: "Review by" }).getByRole("radio", { name: unit, exact: true });
      await by.click();
      await expect(by).toBeChecked();
    });
    const seen = { pinned: 0, lines: 0, maps: 0 };
    const fault = await walk(page, moves, errors, seen);
    expect(fault && `${game}, by ${unit.toLowerCase()}, ${fault}`).toBe("");
    // Every position there and back, and the last look: the end of a finished game alone has no candidate
    expect(seen.pinned, "the positions with the first candidate pinned").toBeGreaterThan(2 * moves.length);
    expect(seen.lines, "the positions with the engine's line on the board").toBeGreaterThan(moves.length / 2);
    if (map) expect(seen.maps, "the positions with the area map").toBeGreaterThan(moves.length);
  }
  await expectNoSearch(page);
}

for (const name of ["hedgefund", "book-trap", "book-turn-label", "twin-turn"]) {
  test(`Hedge School's stored review ${name} shows each position with no page error`, async ({ page }) => {
    const file = `tests/fixtures/${name}-review.json`, errors = await readErrors(page);
    await page.addInitScript(countEngineWork);
    await openReviewFile(page, file, { engine: { on: false, gpu: "off" }, display: EVERY_LAYER, consent: { games: "denied" } });
    const { moves } = readEnclosure(JSON.parse(readFileSync(file, "utf8")).record);
    await walkBy(page, ["Turn", "Edge"], name, moves, errors, { map: true });
  });
}

for (const name of ["cyanotype", "cyanotype-twin-turn", "cyanotype-seed14"]) {
  test(`Cyanotype's stored review ${name} shows each position with no page error`, async ({ page, context }) => {
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    const errors = await readErrors(page), file = `tests/fixtures/${name}-review.json`;
    const other = OTHER_STORED.find(o => o.file === file), record = testRecord(other?.turns, other?.game);
    await declineGames(context);
    if (other) {
      await storeReview(page, EVERY_LAYER, { results: readStored(file).analyses });
      await pasteRecord(page, record, 60_000);
      await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
    } else {
      await reviewStoredFile(page, STORED, EVERY_LAYER);
    }
    await walkBy(page, name === "cyanotype-seed14" ? ["Turn"] : ["Turn", "Move"], name, readBlueprints(record).moves, errors);
  });
}

test("Mistak's stored review shows each position with no page error", async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  const errors = await readErrors(page);
  await declineMistakGames(context);
  await keepBefore(page, MISTAK_DISPLAY_KEY, EVERY_LAYER);
  await openMistakReview(page);
  await walkBy(page, ["Move"], "mistak", readTak(JSON.parse(readFileSync(MISTAK_REVIEW, "utf8")).record).moves, errors,
               { choice: false });
});
