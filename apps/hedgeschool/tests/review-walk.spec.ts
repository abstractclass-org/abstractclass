// A walk through the stored reviews of the three sites, with the arrow keys from the start to the end and back, judged
// by turn and then by move, with the display's layers on. A page error at one position alone stops the page there. A
// test that opens a review at a few positions does not meet it: two labels at one address of Cyanotype's hand did so.
//
// Each step waits until the move list marks the position's move. A fault names the game, the way, the position and its
// move, with what each of two detectors saw: the browser's `pageerror`, and the site's error page ("An error stopped
// this page."). A page that stays where it was, with neither, is a fault too. The error's own text comes from the
// browser's debugger (readErrors). The engine is off, so nothing searches.
//
// The layers: the board's own, the notes, the quality labels and both chart lines are on all the way. On the way to the
// end, a click on the first candidate at each position draws the engine's line. On the way back, the threat is on: with
// no search it shows its note's row alone. The two take turns, as a drawn line takes the threat's place on the board.
// Hedge School's area map changes its style at each turn of the walk, so all three styles show, and "After vs before"
// by turn and by move. No walk here shows these:
// - the threat's line, which needs a search after a pass: no stored review holds one,
// - the weak walls, which need an evaluation by the engine (Hedge School only: the switch is on, with no marks),
// - an area map on Cyanotype or on Mistak: neither site has one.
// Mistak judges by move alone, as its turn is one move. Its walk stays on the game: it opens no kept variation.
//
// Left out, to keep the file under about 2 minutes:
// - Hedge School's book-left and book-never: 25 positions with cuts each, as book-trap,
// - Cyanotype's whole games cyanotype-whole, cyanotype-seed12-whole, cyanotype-seed13 and cyanotype-seed16 (121
//   positions each), and cyanotype-seed12, the first 23 turns of one of them. Their kinds of moves are those of
//   cyanotype-seed14, which has the most edits.
// Run: npx playwright test tests/review-walk.spec.ts, with CYANOTYPE_BASE_URL and MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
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
import { expect, test, type Page } from "./page-log.ts";
import { openReviewFile } from "./review-file.ts";

/** Every layer that the display settings hold, on each site: a site takes those that it has. The engine's line draws at
 *  once, not one move at a time, so a step waits for no timer. */
const EVERY_LAYER = {
  judge: "turn", reviewFor: "both", lineSteps: false, notes: true, scoreLine: true, areaLine: true,
  layers: { regions: true, protected: true, candidates: true, marks: true, coordinates: true },
  areaMap: { review: true, board: true }, weakWalls: { review: true, board: true },
  mapStyle: "difference", mapMin: { ownership: 0, change: 0, difference: 0 },
};
/** The longest wait for one position, in ms. */
const STEP_WAIT = 20_000;

/** What a walk counts: the positions that showed the engine's line, and those that showed the area map. */
type Seen = { lines: number; maps: number };
/** The page's errors: those of `pageerror`, and the text of the last error that the page's code threw. */
type Errors = { uncaught: string[]; thrown: string };

/** Reads the page's errors from now on. The site's error page takes the place of an error that SvelteKit caught: its
 *  text goes to the error report alone, not to `pageerror` or the console. So Chromium's debugger gives the text: it
 *  stops at each error that the code throws, caught or not, and goes on at once. A caught error alone is no fault. */
async function readErrors(page: Page): Promise<Errors> {
  const errors: Errors = { uncaught: [], thrown: "" };
  page.on("pageerror", e => errors.uncaught.push(String(e)));
  const debug = await page.context().newCDPSession(page);
  debug.on("Debugger.paused", ({ data }) => {
    errors.thrown = String(data?.description ?? data?.value ?? "").split("\n    at ")[0];
    debug.send("Debugger.resume").catch(() => { /* the page went on, or closed */ });
  });
  await debug.send("Debugger.enable");
  await debug.send("Debugger.setPauseOnExceptions", { state: "all" });
  return errors;
}

/** Waits, in the page, until the move list marks the move at `path` (none at the start), then draws the engine's line
 *  if `draw`, and gives the page one frame to show it. Answers what the page shows. */
const atPosition = (page: Page, path: string, draw: boolean) => page.evaluate(async ({ path, draw, stoppedLine, wait }) => {
  const frame = () => new Promise(done => requestAnimationFrame(done));
  const review = () => document.querySelector("main.review");
  const stopped = () => !review() && document.body.innerText.includes(stoppedLine);
  const here = () => review()
    && (document.querySelector('[data-path][aria-current="location"]')?.getAttribute("data-path") ?? "") === path;
  const end = performance.now() + wait;
  while (!here() && !stopped() && performance.now() < end) await frame();
  const reached = here();
  if (reached && draw) document.querySelector<HTMLElement>('tr[data-rank="1"]')?.click();
  await frame();
  return {
    reached, stopped: stopped(), line: !!document.querySelector('tr[data-rank][class*="inset_3px"]'),
    map: !!document.querySelector('.map-legend[aria-label="Area map"]'),
  };
}, { path, draw, stoppedLine: STOPPED_LINE.text, wait: STEP_WAIT });

/** Walks the open review of `moves` from the start to the end and back. Answers the first fault, or "", and counts in
 *  `seen` the positions that showed the engine's line and the area map. */
async function walk(page: Page, moves: string[], errors: Errors, seen: Seen): Promise<string> {
  const step = async (k: number, way: string, draw: boolean) => {
    const at = await atPosition(page, moves.slice(0, k).join(" "), draw);
    if (at.line) seen.lines++;
    if (at.map) seen.maps++;
    if (at.reached && !at.stopped && !errors.uncaught.length) return "";
    return `${way}, position ${k} of ${moves.length} (${k ? `after ${moves[k - 1]}` : "the start"}): `
      + `${at.reached ? "the page showed it" : `the page did not show it${at.stopped ? "" : ` in ${STEP_WAIT / 1000} s`}`}. `
      + `The error page: ${at.stopped ? "yes" : "no"}. pageerror: ${errors.uncaught.join(" | ") || "none"}. `
      + `The last error thrown: ${errors.thrown || "none"}`;
  };
  await page.keyboard.press("Home");
  let fault = await step(0, "to the end", true);
  for (let k = 1; k <= moves.length && !fault; k++) {
    await page.keyboard.press("ArrowRight");
    fault = await step(k, "to the end", true);
  }
  if (fault) return fault;
  await page.keyboard.press("x");
  await expect(page.getByRole("button", { name: "Show threat" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Shift+T");
  for (let k = moves.length; k >= 0 && !fault; k--) {
    if (k < moves.length) await page.keyboard.press("ArrowLeft");
    fault = await step(k, "back", false);
  }
  await page.keyboard.press("x");
  await page.keyboard.press("Shift+T");
  return fault;
}

/** Walks the open review of `game` by turn, then by move where the site offers it (`byMove`, the choice's word). */
async function walkBoth(page: Page, game: string, moves: string[], errors: Errors,
                        { byMove, map = false }: { byMove?: string; map?: boolean }) {
  // The rows can come after the review's first frame (ReviewView.svelte, `rowsDrawn`)
  await expect(page.locator(`[data-path="${moves.join(" ")}"]`).first()).toBeAttached({ timeout: 60_000 });
  for (const unit of byMove ? ["Turn", byMove] : [""]) {
    if (unit === byMove) {
      await page.getByRole("button", { name: "Display settings" }).click();
      const settings = page.getByRole("region", { name: "Display settings" });
      const choice = settings.getByRole("radiogroup", { name: "Review by" }).getByRole("radio", { name: unit, exact: true });
      await choice.click();
      await expect(choice).toBeChecked();
      await settings.getByRole("button", { name: "Done" }).click();
    }
    const seen = { lines: 0, maps: 0 };
    const fault = await walk(page, moves, errors, seen);
    expect(fault && `${game}${unit && `, by ${unit.toLowerCase()}`}, ${fault}`).toBe("");
    expect(seen.lines, "the positions with the engine's line drawn").toBeGreaterThanOrEqual(moves.length);
    if (map) expect(seen.maps, "the positions with the area map, to the end and back").toBeGreaterThan(moves.length);
  }
  await expectNoSearch(page);
}

for (const name of ["hedgefund", "book-trap", "book-turn-label", "twin-turn"]) {
  test(`Hedge School's stored review ${name} shows each position with no page error`, async ({ page }) => {
    const file = `tests/fixtures/${name}-review.json`, errors = await readErrors(page);
    await page.addInitScript(countEngineWork);
    await openReviewFile(page, file, { engine: { on: false, gpu: "off" }, display: EVERY_LAYER, consent: { games: "denied" } });
    const { moves } = readEnclosure(JSON.parse(readFileSync(file, "utf8")).record);
    await walkBoth(page, name, moves, errors, { byMove: "Edge", map: true });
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
      await pasteRecord(page, record);
      await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
    } else {
      await reviewStoredFile(page, STORED, EVERY_LAYER);
    }
    await walkBoth(page, name, readBlueprints(record).moves, errors, { byMove: "Move" });
  });
}

test("Mistak's stored review shows each position with no page error", async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  const errors = await readErrors(page);
  await declineMistakGames(context);
  await keepBefore(page, MISTAK_DISPLAY_KEY, EVERY_LAYER);
  await openMistakReview(page);
  await walkBoth(page, "mistak", readTak(JSON.parse(readFileSync(MISTAK_REVIEW, "utf8")).record).moves, errors, {});
});
