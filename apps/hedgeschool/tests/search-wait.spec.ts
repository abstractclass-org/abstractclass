// A move that the player asked to evaluate, with no label yet (design 07, item 11), with the engine off: no search can
// run, so the move says "Not analyzed yet" and why, and shows no pulsing "…". The unit test of the rule is
// packages/review/src/searchWait.test.ts, which also holds the states where a search can run ("Evaluating…"). On the
// Analysis board, a link with the main line's first move and a variation of three moves (the first turn's other move,
// then a turn of two), each evaluated. In a review, the same variation, with "Review for" set to Blue: Red's moves show
// no wait, by edge and by turn. One case turns the engine on, on the CPU, and fails one move's search. Only that
// move says that the engine has an error, and the panel says the engine's error. A new search of its position clears
// both (GameAnalysis.judgeFailed and engineError). No position of the game makes the engine fail by itself. So the
// page's Worker gives the engine's error reply to the first search of that position, and that search never reaches
// the engine (failFirstSearch). Cyanotype's and Mistak's cases open each site's stored review, with two variation moves in
// the place of the game's first move, on its preview (CYANOTYPE_BASE_URL, MISTAK_BASE_URL). They skip, with a message,
// without the preview, and Cyanotype's without its engine's files.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { boardLink } from "../src/lib/game/board.ts";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { openReviewFile } from "./review-file.ts";
import { chooseReviewFile, noReview, STORED, storeReview } from "./cyanotype-review.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { CONSENT_KEY, DISPLAY_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";

test.describe.configure({ timeout: 120_000 });

const OFF = "Not analyzed yet. The engine is off. To evaluate this move, set the engine switch to on.";
const board: KeptBoard = {
  version: 2, main: [],
  nodes: [["A10-D9", 0, 1], ["A10-D9 N11-Q10", 0], ["A10-D9 N11-Q10 K9-N11", 0],
          ["D10-G12", 1, 1], ["D10-G12 N11-Q10", 0, 1], ["D10-G12 N11-Q10 K9-N11", 0, 1]],
};
/** The review's variation: the same moves, the first in the place of the game's A10-D9. */
const variation: [string, number, 1][] = [["D10-G12", 0, 1], ["D10-G12 N11-Q10", 0, 1],
                                          ["D10-G12 N11-Q10 K9-N11", 0, 1]];

/** Sets the consent, the engine off and the display settings before the page loads. */
async function settings(page: Page, display: Record<string, string>) {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false });
  await keepBefore(page, DISPLAY_KEY, display);
}

async function open(page: Page, unit: "edge" | "turn", branchForm = "text") {
  await settings(page, { judge: unit, branchForm });
  await page.goto(boardLink("", board, 0));
  await expect(page.locator("button.mv[data-path]").first()).toBeVisible({ timeout: 60_000 });
}

/** The titles that say the engine is off, by the path of the move or the turn's cell that holds them. In pills and dots a
 *  variation move's title starts with the turn's number and the move. */
const offTitles = (page: Page) => page.locator(`[title*="${OFF}"]`);
const title = (page: Page, path: string) => page.locator(`button.mv[data-path="${path}"]`).getAttribute("title");
/** Nothing pulses, and no title says "Evaluating…": the text shows only in titles. */
async function noWait(page: Page) {
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
  await expect(page.locator('[title*="Evaluating"]')).toHaveCount(0);
}

test("by edge: with the engine off, every evaluated move with no label says why, and none pulses", async ({ page }) => {
  await open(page, "edge");
  for (const path of ["A10-D9", "D10-G12", "D10-G12 N11-Q10", "D10-G12 N11-Q10 K9-N11"])
    expect(await title(page, path), path).toContain(OFF);
  expect((await title(page, "A10-D9 N11-Q10")) ?? "", "a move that was not asked for")
    .not.toContain("Not analyzed yet");
  await expect(offTitles(page)).toHaveCount(4);
  await noWait(page);
});

// By turn the text is the turn's. A variation's turn with no button of its own (no label, no "…", no ◆, design 07,
// item 11) gives the turn's tooltip to the move that ends the turn, in each form, as here. Where the turn has a button,
// the button holds it, and the move does not (book-review.spec.ts, "a variation's label and ◆").
for (const branchForm of ["text", "pills", "dots"]) {
  test(`by turn, variations as ${branchForm}: the same texts, on the turn that ends in each evaluated move`, async ({ page }) => {
    await open(page, "turn", branchForm);
    // The variation's turns end in D10-G12 and K9-N11, and the game's first turn in A10-D9: its cell holds the text.
    for (const path of ["D10-G12", "D10-G12 N11-Q10 K9-N11"]) expect(await title(page, path), path).toContain(OFF);
    // In the middle of a turn, the move only: in pills and dots the turn's number and the move, in text no title
    expect(await title(page, "D10-G12 N11-Q10"), "the middle of a turn").toBe(branchForm === "text" ? null : "2. N11-Q10");
    await expect(offTitles(page)).toHaveCount(3);
    await noWait(page);
  });
}

for (const unit of ["edge", "turn"] as const) {
  test(`in a review by ${unit}, "Review for" Blue hides the wait of Red's evaluated moves`, async ({ page }) => {
    await settings(page, { judge: unit, branchForm: "text", reviewFor: "blue" });
    const file = JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8"));
    await openReviewFile(page, {
      name: "search-wait-review.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...file, branches: { version: 2, nodes: variation } })),
    }, { ready: 60_000 });
    // At Playwright's 1,280 pixels, the Analysis has its own column: the tabs come below 1,260.
    await expect(page.locator('button.mv[data-path="D10-G12"]')).toBeVisible();
    // Blue's D10-G12 is a turn of one edge: by edge and by turn, it says why. Red's turn of two says nothing.
    expect(await title(page, "D10-G12")).toContain(OFF);
    for (const path of ["D10-G12 N11-Q10", "D10-G12 N11-Q10 K9-N11"])
      expect((await title(page, path)) ?? "", path).not.toContain("Not analyzed yet");
    await expect(offTitles(page)).toHaveCount(1);
    await noWait(page);
  });
}

const ERROR = "Not analyzed yet. The engine has an error.";

/** A page that holds a search (failFirstSearch): what sends the search to its worker. */
type Holds = { sendHeldSearch?: () => void };

/** Makes the page's first search of the position after `moves` fail with the engine's error reply: the request never
 *  reaches the engine worker. Every later search of the position runs. `held`: the moves of another position, whose
 *  first search waits in the page until releaseSearch. The search's worker is busy until then. */
const failFirstSearch = (page: Page, moves: string[], held?: string[]) => page.addInitScript(({ target, held }) => {
  let failed = false;
  const holds = window as Holds;
  const Real = window.Worker;
  window.Worker = class extends Real {
    postMessage(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
      const m = message as { id: number; request?: { maxVisits?: number; moves?: string[] } };
      if (!failed && m.request?.maxVisits && m.request.moves?.join(" ") === target) {
        failed = true;
        // The engine's error reply, as the worker sends it (packages/engine/src/worker.ts, and channel.ts's
        // searchInSlices, which sends the search as `q` and the message's id): the channel's message keeps that id too.
        const reply = { id: `q${m.id}`, error: "the test failed this search" };
        const data = { type: "reply", id: m.id, reply, ms: 0, memory: 0 };
        setTimeout(() => this.dispatchEvent(new MessageEvent("message", { data })));
        return;
      }
      // Both of Worker's forms, as in cyanotype-home.spec.ts: the if only picks super's overload for each form.
      const send = () => {
        if (Array.isArray(options)) super.postMessage(message, options); else super.postMessage(message, options);
      };
      if (held !== undefined && !holds.sendHeldSearch && m.request?.maxVisits && m.request.moves?.join(" ") === held)
        holds.sendHeldSearch = send;
      else send();
    }
  };
}, { target: moves.join(" "), held: held?.join(" ") }); // an object: in an array, JSON makes a missing `held` null
/** Waits until the page holds the search that failFirstSearch holds. */
const searchHeld = (page: Page) => page.waitForFunction(() => !!(window as Holds).sendHeldSearch, null, { timeout: 60_000 });
/** Sends the held search to its worker, which then runs it. */
const releaseSearch = (page: Page) => page.evaluate(() => (window as Holds).sendHeldSearch!());

/** The stored review at `path` with the two first moves `moves` in the place of the game's, both evaluated, as a file:
 *  its results hold the position before them, and not the positions after them. */
const withVariations = (path: string, moves: [string, string]) => ({
  name: "search-wait-review.json", mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")),
                                       branches: { version: 2, nodes: moves.map((move, i) => [move, i, 1]) } })),
});

/** Checks a review (withVariations) in which the first search of the move `fails` failed and the search of the move
 *  `runs` has not ended. Only `fails` says the error, `runs` says "Evaluating…", and the panel says that `engine` has
 *  an error. Then a new search of the position after `fails` clears both. `release` runs once the texts are read. */
async function onlyFailedMoveSaysError(page: Page, { fails, runs, engine, release }:
                                         { fails: string; runs: string; engine: string; release?: () => Promise<void> }) {
  await expect(page.locator(`button.mv[data-path="${fails}"]`))
    .toHaveAttribute("title", new RegExp(ERROR), { timeout: 120_000 });
  expect(await title(page, runs), "the move whose search runs").toContain("Evaluating…");
  await expect(page.locator(`[title*="${ERROR}"]`), "the game's moves too say no error").toHaveCount(1);
  const alert = page.getByRole("alert").filter({ hasText: `${engine} has an error. Load the page again.` });
  await expect(alert).toBeVisible();
  await expect(page.getByText("the test failed this search")).toHaveCount(0); // the code's message: the report only
  await release?.();
  // The position on screen gets a new search: the move says the error no more, and the panel's line goes
  await page.locator(`button.mv[data-path="${fails}"]`).click();
  await expect.poll(() => title(page, fails), { timeout: 60_000 }).not.toContain(ERROR);
  await expect(alert).toHaveCount(0);
}

/** Checks a review (withVariations) with the engine off: only the two moves say why they have no label. */
async function bothSayOff(page: Page, moves: [string, string]) {
  await expect(offTitles(page)).toHaveCount(2);
  for (const path of moves) expect(await title(page, path), path).toContain(OFF);
  await noWait(page);
}

test("with the engine on, a failed search marks only its own move, until a new search of its position", async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: true, review: "lite", gpu: "off" });
  await keepBefore(page, DISPLAY_KEY, { judge: "edge", branchForm: "text", areaMap: { review: false, board: false } });
  await failFirstSearch(page, ["D10-G12"]);
  // The main line's A10-D9 and the variation D10-G12, both evaluated, from the start on screen
  await page.goto(boardLink("", { version: 2, main: [], nodes: [["A10-D9", 0, 1], ["D10-G12", 1, 1]] }, 0));
  await expect(page.locator('button.mv[data-path="D10-G12"]')).toHaveAttribute("title", new RegExp(`^${ERROR}`), { timeout: 180_000 });
  await expect(page.getByRole("alert").filter({ hasText: "The engine has an error. Load the page again." })).toBeVisible();
  await expect(page.getByText("the test failed this search")).toHaveCount(0); // the code's message: the report only
  // The other move's searches run on: it says no error
  expect(await title(page, "A10-D9")).not.toContain(ERROR);
  // The position on screen gets a new search: the move says the error no more
  await page.locator('button.mv[data-path="D10-G12"]').click();
  await expect.poll(() => title(page, "D10-G12"), { timeout: 60_000 }).not.toContain(ERROR);
  // No failure holds: the panel's line goes too (GameAnalysis.engineError)
  await expect(page.getByRole("alert").filter({ hasText: "The engine has an error." })).toHaveCount(0);
});

test.describe("Cyanotype's review", () => {
  /** Two first moves in the place of the game's 1:-1,1>2:0,-1 (withVariations). */
  const FAILS = "1:0,0>2:-2,3", RUNS = "1:1,1>2:2,1";

  /** Opens the stored review with the two moves, by edge, with the engine on (Lite, on the CPU) or off, and waits until
   *  the list shows them. The game's own moves take their stored results. */
  async function openVariations(page: Page, on: boolean) {
    await storeReview(page, { judge: "edge", branchForm: "text", areaMap: { review: false, board: false } }, { on });
    await chooseReviewFile(page, withVariations(STORED, [FAILS, RUNS]));
    for (const path of [FAILS, RUNS])
      await expect(page.locator(`button.mv[data-path="${path}"]`)).toBeVisible({ timeout: 120_000 });
  }

  test.beforeEach(async ({ page, context }) => {
    test.setTimeout(300_000);
    const skip = await noReview(page);
    test.skip(!!skip, skip);
    await declineGames(context);
  });

  test("Cyanotype: a failed search marks only its own move, until a new search of its position", async ({ page }) => {
    await failFirstSearch(page, [FAILS]);
    await openVariations(page, true);
    // The other move's search takes seconds: the move still waits for it, with its own text
    await onlyFailedMoveSaysError(page, { fails: FAILS, runs: RUNS, engine: "StampDuty" });
  });

  test("Cyanotype: with the engine off, each evaluated move with no label says why, and none pulses", async ({ page }) => {
    await openVariations(page, false);
    await bothSayOff(page, [FAILS, RUNS]);
  });
});

test.describe("Mistak's review", () => {
  /** Two first moves in the place of the game's a1 (withVariations). */
  const FAILS = "b2", RUNS = "c3";

  /** Opens the stored review with the two moves, by edge, with the engine on (Lite, on the CPU, with one worker) or
   *  off, and waits until the review is done and the list shows them. The game's own moves take their stored results. */
  async function openVariations(page: Page, on: boolean) {
    await keepBefore(page, MISTAK_DISPLAY_KEY, { judge: "edge", branchForm: "text", areaMap: { review: false, board: false } });
    await openMistakReview(page, withVariations(MISTAK_REVIEW, [FAILS, RUNS]),
                           { on, review: "lite", visits: 512, workers: 1, gpu: "off" });
    for (const path of [FAILS, RUNS]) await expect(page.locator(`button.mv[data-path="${path}"]`)).toBeVisible();
  }

  test.beforeEach(async ({ context }) => {
    test.skip(!MISTAK, NO_MISTAK);
    test.setTimeout(300_000);
    await declineMistakGames(context);
  });

  test("Mistak: a failed search marks only its own move, until a new search of its position", async ({ page }) => {
    // The page holds the other move's search until the case has read that move's text. How long the search takes depends
    // on the network (2 to 7 s with the untrained test network), and a fast one can end before the read: the case would
    // then pass or fail by luck. The one worker takes the searches in the moves' order, so the failure comes first.
    await failFirstSearch(page, [FAILS], [RUNS]);
    await openVariations(page, true);
    await searchHeld(page);
    await onlyFailedMoveSaysError(page, { fails: FAILS, runs: RUNS, engine: "Takumi", release: () => releaseSearch(page) });
  });

  test("Mistak: with the engine off, each evaluated move with no label says why, and none pulses", async ({ page }) => {
    await openVariations(page, false);
    await bothSayOff(page, [FAILS, RUNS]);
  });
});
