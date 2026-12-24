// The line of the player's changes that the browser does not keep, because it fails to read the kept variations of the
// game (packages/review/src/UnreadLine.svelte, design 07, item 7), over the review on the three sites and over the board
// of Hedge School's Openings. The page opens without the kept lines, and says nothing before the player's first change:
// nothing is lost until then. The line comes with that change and goes once a later change reads the kept lines and
// writes them all. Its room is there from the opening, so nothing moves. A game that this tab alone holds has the line
// of that instead (TabOnlyLine.svelte). The texts are written here again, so that a change of the words fails the tests.
// @abstractclass/analysis's keptLoad.test.ts and takeFrom.test.ts check the state.
// The engine is off: the rules worker plays the moves. Cyanotype's case runs when CYANOTYPE_BASE_URL gives its preview
// with the engine's files, and Mistak's when MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/unread-line.spec.ts
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { STORES } from "../../../packages/storage/src/db.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { OPENINGS_ID } from "../src/lib/game/store.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { keepBoard, storedBoard } from "./keep-board.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { expectFaultReview, faultWrites } from "./not-kept.ts";
import { openReviewFile, type ReviewFileInput } from "./review-file.ts";
import { PLAYS, paths, playFromStart, type Play } from "./start-moves.ts";

const text = (read: string) => `The browser did not read ${read}, so it does not keep your new ones. It still keeps the `
  + "earlier ones. Load the page again to see them.";

/** The tab's key that lets the reads through again (letReads). */
const READS = "test:reads";
/** Fails each read of the kept lines alone, as an error of the browser does, in each page of `page`'s tab from its next
 *  load, until letReads. The site's own reads are the ones of the store alone, by a list of its one name (db.ts,
 *  attempt): storedBoard names the store itself, and still reads. */
const failReads = (page: Page) => page.addInitScript(([store, key]) => {
  const { transaction } = IDBDatabase.prototype;
  IDBDatabase.prototype.transaction = function (names, mode, options) {
    if (Array.isArray(names) && names.length === 1 && names[0] === store && mode === "readonly" && !sessionStorage.getItem(key))
      throw new DOMException("unread", "UnknownError");
    return transaction.call(this, names, mode, options);
  };
}, [STORES.branches, READS] as const);
const letReads = (page: Page) => page.evaluate(key => sessionStorage.setItem(key, "yes"), READS);

/** The line's room: its height, and how far under its top the page goes on after it. */
const room = (page: Page) => page.locator("[data-unread-line]").evaluate(line => {
  let over: Element = line;
  while (!over.nextElementSibling) over = over.parentElement!;
  const at = line.getBoundingClientRect();
  return { height: at.height, next: over.nextElementSibling.getBoundingClientRect().top - at.top };
});

/** The page is open without its kept lines `kept`, which the browser under `id` still has. Two of the player's moves
 *  from the start, `plays`: the first is not kept, and the line `words` comes. The browser then reads again, and the
 *  second move keeps both, and the line goes. */
async function expectLine(page: Page, id: string, kept: string[], plays: [Play, Play], words: string) {
  const line = page.locator("[data-unread-line]"), said = line.locator("p");
  const stored = async () => ((await storedBoard(page, id))?.nodes ?? []).map(n => n[0]);
  await expect(line).toHaveAttribute("role", "status", { timeout: 120_000 });
  await expect(page.locator("[data-path]").first()).toBeVisible({ timeout: 60_000 });
  await expect(said).toBeHidden();
  expect(await paths(page)).not.toEqual(expect.arrayContaining(kept));
  const before = await room(page);
  expect(before.height).toBeGreaterThan(0);

  const first = await playFromStart(page, plays[0]);
  await expect(said).toBeVisible();
  await expect(said).toHaveText(words);
  await expect(page.getByRole("alert")).toHaveCount(0); // no error: the page works
  expect(await room(page)).toEqual(before);
  expect((await stored()).sort()).toEqual([...kept].sort());

  await letReads(page);
  const second = await playFromStart(page, plays[1]);
  await expect(said).toBeHidden();
  expect(await room(page)).toEqual(before);
  await expect.poll(stored).toEqual(expect.arrayContaining([...kept, first, second]));

  await page.reload();
  await expect.poll(() => paths(page), { timeout: 120_000 }).toEqual(expect.arrayContaining([...kept, first, second]));
  await expect(line).toHaveCount(0);
}

/** The review file at `path` with one variation, the single move `move` from the start. */
function withVariation(path: string, move: string): ReviewFileInput {
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.branches = { version: 2, nodes: [[move, 0]] };
  return { name: "review.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}
const FIXTURE = "tests/fixtures/hedgefund-review.json";

/** A finished review with a kept variation on each site. `open` opens it, and answers why the case cannot run, or "". */
const REVIEWS: { site: string; plays: [Play, Play]; open(page: Page, context: BrowserContext): Promise<string> }[] = [
  {
    site: "Hedge School", plays: PLAYS.hedgeschool,
    async open(page) {
      await openReviewFile(page, withVariation(FIXTURE, "D10-F13"),
                           { engine: { on: false, gpu: "off" }, consent: { games: "denied" } });
      return "";
    },
  },
  {
    site: "Cyanotype", plays: PLAYS.cyanotype,
    async open(page, context) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await reviewStoredFile(page, withVariation(STORED, "1@-13,-1"));
      return "";
    },
  },
  {
    site: "Mistak", plays: PLAYS.mistak, // its stored review has variations of its own
    async open(page, context) {
      if (!MISTAK) return NO_MISTAK;
      await declineMistakGames(context);
      await openMistakReview(page);
      return "";
    },
  },
];

for (const { site, plays, open } of REVIEWS) {
  test(`${site}: a review whose kept variations the browser does not read says so at the first move that it does not keep`, async ({ page, context }) => {
    test.setTimeout(240_000);
    const skip = await open(page, context);
    test.skip(!!skip, skip);
    const id = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("game")!;
    const kept = (await storedBoard(page, id))!.nodes.map(n => n[0]);
    expect(kept.length).toBeGreaterThan(0);
    await expect(page.locator("[data-unread-line]")).toHaveCount(0); // the browser gave them
    await failReads(page);
    await page.reload();
    await expectLine(page, id, kept, plays, text("your variations of this game"));
  });
}

test("Hedge School's openings page: the player's first move that is not kept brings the line, and the book's lines do not", async ({ page }) => {
  test.setTimeout(240_000);
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  await page.goto("/about");
  test.skip(!(await page.locator('header a[href="/openings"]').count()), "a build without Openings");
  const kept: KeptBoard = { version: 2, main: [], nodes: [["D10-F13", 0], ["D10-F13 N11-Q10", 0]] };
  await keepBoard(page, kept, undefined, OPENINGS_ID);
  await failReads(page);
  await page.goto("/openings");
  // The page has put the book's main line on the board, which it could not keep
  await expect.poll(async () => (await paths(page)).length, { timeout: 60_000 }).toBeGreaterThan(1);
  await expectLine(page, OPENINGS_ID, kept.nodes.map(n => n[0]), PLAYS.openings, text("your lines on Openings"));
});

test("Hedge School: a game that this tab alone holds has the line of that alone, also where its variations are not read", async ({ page }) => {
  test.setTimeout(120_000);
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  await faultWrites(page);
  await failReads(page);
  await openReviewFile(page, FIXTURE, { ready: false });
  await expectFaultReview(page);
  await expect(page.locator("[data-path]").first()).toBeVisible({ timeout: 60_000 });
  await playFromStart(page, PLAYS.hedgeschool[0]);
  await expect(page.locator("[data-unread-line]")).toHaveCount(0);
});
