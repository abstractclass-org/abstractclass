// The length of a kept game in the Review tab, on the three sites: "1 edge" or "1 move" for a game of one move, else
// the plural, in the game's row and in "Continue your last review" (packages/review's ReviewTab.svelte, with each
// site's words in its src/lib/review/gameFacts.ts). The games go straight into the site's store, so no engine runs.
// Also the tab's box for a game: its description for a screen reader is the hint beside its button.
// And the review's own address of a kept game from a set-up start, on Hedge School and Cyanotype, whose review takes
// only games from the standard start (packages/review's SetUpRefusal.svelte): the page refuses the game, starts no
// worker for it, and its link opens the game on the Analysis board. A game whose record writes the standard start out
// opens its review: this case plays the moves in the rules worker, with the engine off, so it needs the engine's files.
// Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives none.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { KEPT_ID, keptRows, openKeptGames } from "./kept-game.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, noReview, testRecord } from "./cyanotype-review.ts";
import { countEngineWork, engineWork } from "./engine-work.ts";
import { answeredAndOff, keepAll } from "./keep-before.ts";
import { expectBoard } from "./keep-board.ts";
import { MISTAK, THREE_MOVES, atMistak } from "./mistak-review.ts";
import { paths } from "./start-moves.ts";
import { STANDARD_START } from "../src/lib/engine/notation.ts";
import { LAST_REVIEW } from "../src/lib/game/store.ts";
import type { SitePosition } from "../../cyanotype/src/lib/board/position.ts";
import { STANDARD_START as CYANOTYPE_START, writePosition } from "../../cyanotype/src/lib/game/position.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY, LAST_REVIEW_KEY as CYANOTYPE_LAST } from "../../cyanotype/src/lib/site.ts";
import { LAST_REVIEW_KEY as MISTAK_LAST } from "../../mistak/src/lib/site.ts";

/** Each site: its Review tab, the key of its last review, and a game's record by the length that the tab gives it. */
const SITES: { name: string; url: () => string; last: string; missing?: boolean; lengths: Record<string, string> }[] = [
  { name: "Hedge School", url: () => "/review", last: LAST_REVIEW,
    lengths: { "1 edge": "1. D10-G10 *", "3 edges": "1. D10-G10 2. N11-Q10 L10-N11 *" } },
  { name: "Cyanotype", url: () => new URL("/review", CYANOTYPE).href, last: CYANOTYPE_LAST, missing: !CYANOTYPE,
    lengths: { "1 move": testRecord(1), "3 moves": testRecord(2) } },
  { name: "Mistak", url: () => atMistak("/review"), last: MISTAK_LAST, missing: !MISTAK,
    lengths: { "1 move": '[Size "6"]\n[Komi "2"]\n\n1. a1', "3 moves": THREE_MOVES } },
];

for (const { name, url, last, missing = false, lengths } of SITES) {
  test(`${name}: the box for a game has the hint beside its button as its description`, async ({ page }) => {
    test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
    await page.goto(url());
    const hint = page.locator("#game-hint");
    await expect(hint).toContainText(/\w/);
    await expect(page.getByRole("textbox", { name: /game record$/ })).toHaveAccessibleDescription((await hint.textContent())!);
  });

  for (const [length, record] of Object.entries(lengths)) {
    test(`${name}: a game of ${length} says so in its row and in "Continue your last review"`, async ({ page }) => {
      test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
      await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [last, KEPT_ID]);
      await openKeptGames(page, url(), record);
      await expect(keptRows(page)).toHaveText(new RegExp(`(^|\\D)${length} · added `));
      await expect(page.getByRole("link", { name: /^Continue your last review/ })).toHaveText(new RegExp(`, ${length}$`));
    });
  }
}

/** Cyanotype's board editor's test position, and a legal move there (the engine's). */
const middle = (JSON.parse(readFileSync("../cyanotype/src/lib/board/fixtures.json", "utf8")).fixtures as
  { name: string; position: SitePosition; legal: string[] }[]).find(f => f.name === "A middle game")!;

/** The two sites whose review takes only games from the standard start: a set-up start with a game's moves from it, and
 *  a record that writes the standard start out, with its number of moves. `prepare` turns the engine off and answers the
 *  consent, and answers why the review cannot run, or "". */
const STANDARD_ONLY = [
  { name: "Hedge School", at: (path: string) => path, last: LAST_REVIEW, missing: false,
    start: "A10-D10,D10-E13* Q10-T10 r2 0/0 1", turns: "2. Q10-R8 O11-Q10", moves: ["Q10-R8", "O11-Q10"],
    standard: `[Position "${STANDARD_START}"]\n\n1. D10-G10 2. N11-Q10 L10-N11 *`, length: 3,
    prepare: async (_: Page, context: BrowserContext) => { await answeredAndOff(context); return ""; } },
  { name: "Cyanotype", at: (path: string) => new URL(path, CYANOTYPE).href, last: CYANOTYPE_LAST, missing: !CYANOTYPE,
    start: writePosition(middle.position), turns: `6. ${middle.legal[0]}`, moves: [middle.legal[0]],
    standard: `[Position "${CYANOTYPE_START}"]\n\n${testRecord(2).replace(/^(\[.*\]\s*)+/, "")}`, length: 3,
    async prepare(page: Page, context: BrowserContext) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await keepAll(context, { [CYANOTYPE_ENGINE_KEY]: { ...LITE, on: false } });
      return "";
    } },
];

for (const { name, at, last, missing, start, turns, moves, standard, length, prepare } of STANDARD_ONLY) {
  test(`${name}: the review's address refuses a kept game from a set-up start, and its link opens the game on the board`, async ({ page }) => {
    test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
    test.setTimeout(180_000);
    await openKeptGames(page, at("/review"), `[Position "${start}"]\n\n${turns} *`);
    await expect(keptRows(page)).toHaveCount(1, { timeout: 60_000 });
    // The page's own count: Playwright can miss a worker that the page ends at once
    await page.addInitScript(countEngineWork);
    await page.goto(at("/about")); // a change after the # alone would not load the review page
    const manifest = page.waitForResponse(/\/engine\/manifest\.json/, { timeout: 60_000 });
    await page.goto(at(`/review#game=${KEPT_ID}`));
    const refusal = page.getByRole("alert");
    await expect(refusal).toHaveText(`This game starts from another position. ${name} reviews only games from the standard `
                                     + "start. Open this game on the Analysis board.", { timeout: 60_000 });
    await expect(refusal).toHaveCount(1);
    await (await manifest).finished();
    await page.waitForTimeout(500); // a worker that the manifest starts has come by then
    expect((await engineWork(page))?.workers, "a worker started for a game that the review refuses").toBe(0);
    expect(await paths(page), "the review shows no move").toEqual([]);
    expect(await page.evaluate(key => localStorage.getItem(key), last), "a refused game is no last review").toBeNull();

    await refusal.getByRole("link", { name: "the Analysis board", exact: true }).click();
    await page.waitForURL(url => url.pathname === "/analysis" && !url.hash, { timeout: 60_000 });
    await expectBoard(page, { start, main: moves });
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test(`${name}: a kept game whose record writes the standard start out opens its review`, async ({ page, context }) => {
    test.skip(missing, `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);
    test.setTimeout(300_000);
    const skip = await prepare(page, context);
    test.skip(!!skip, skip);
    await openKeptGames(page, at("/review"), standard);
    await expect(keptRows(page)).toHaveCount(1, { timeout: 60_000 });
    await page.goto(at("/about"));
    await page.goto(at(`/review#game=${KEPT_ID}`));
    await expect.poll(async () => (await paths(page)).length, { timeout: 150_000 }).toBe(length);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}
