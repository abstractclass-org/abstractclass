// The note of the player's changes that a full store refused (packages/review/src/FullStoreNote.svelte, design 07, item
// 7), on the review of a kept game on the three sites and on Hedge School's Openings: the browser gave the kept lines, the
// store is full, and the player plays a new move. Before, the page said nothing, and the move was lost with the tab. The
// note is over the page, so nothing moves as it comes or goes. It goes once the store keeps a change, which takes the
// refused one along, and it is there again when the game opens again in the tab before that. The texts are written here
// again, so that a change of the words fails the tests.
// @abstractclass/analysis's keptLoad.test.ts and takeFrom.test.ts check the state, and @abstractclass/review's
// LinesOver.test.ts the other lines beside the note.
// The full store is Chromium's (not-kept.ts, fillStorageAfterWrites). The engine is off: the rules worker plays the moves.
// Cyanotype's case runs when CYANOTYPE_BASE_URL gives its preview with the engine's files, and Mistak's when
// MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/full-store-note.spec.ts
import { expect, test, type Page } from "./page-log.ts";
import { OPENINGS_ID } from "../src/lib/game/store.ts";
import { storedBoard } from "./keep-board.ts";
import { fillStorageAfterWrites, freeStorage } from "./not-kept.ts";
import { REVIEW_SITES, gameShown, keepOpenings, openWithVariation } from "./review-file.ts";
import { PLAYS, paths, playFromStart, type Play } from "./start-moves.ts";

const text = (what: string) => `The browser did not keep your latest changes to ${what}, because its storage is full. To `
  + "keep them, make space on this device, or delete the data of other sites in the browser's settings. Then add one more "
  + "move in this tab.";

/** The note, also while the test hides it (a locator by role would not find it then). */
const noteOf = (page: Page) => page.locator('[role="status"]', { hasText: "because its storage is full" });

/** Where the page's parts are: each element of the page's own area that shows, but the note. */
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll("header, main, main [data-path], main svg")]
  .map(el => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height]; }));

/** The page shows its kept lines, which the browser under `id` holds. The store is then full: the first of the player's
 *  moves `plays` from the start is not kept, and the note `words` comes. The store has space again: the second move
 *  keeps both, and the note goes. */
async function expectNote(page: Page, id: string, plays: [Play, Play], words: string) {
  const note = noteOf(page);
  const stored = async () => (await storedBoard(page, id))!.nodes.map(n => n[0]);
  const kept = await stored();
  expect(kept.length).toBeGreaterThan(0);
  expect(await paths(page)).toEqual(expect.arrayContaining(kept));
  await fillStorageAfterWrites(page);
  await expect(note).toHaveCount(0); // nothing is lost yet

  const first = await playFromStart(page, plays[0]);
  await expect(note.locator("p")).toHaveText(words);
  await expect(page.getByRole("alert")).toHaveCount(0); // no error: the page works
  await expect(page.locator("[data-unread-line], [data-tab-only]")).toHaveCount(0);
  expect((await stored()).sort()).toEqual([...kept].sort());
  const shown = await places(page);
  await note.evaluate(el => { el.style.display = "none"; });
  expect(await places(page), "the note moves nothing").toEqual(shown);
  await note.evaluate(el => { el.style.display = ""; });
  await expect(note).toBeVisible();

  await freeStorage(page);
  const second = await playFromStart(page, plays[1]);
  await expect(note).toHaveCount(0);
  await expect.poll(stored).toEqual(expect.arrayContaining([...kept, first, second]));
}

for (const [site, key] of REVIEW_SITES) {
  test(`${site}: a full store that refuses a new variation of a kept game says so, until the browser keeps it`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const skip = await openWithVariation[key](page, context);
    test.skip(!!skip, skip);
    await expectNote(page, gameShown(page), PLAYS[key], text("the variations of this game"));
  });
}

test("Hedge School's openings page: a full store that refuses a new line says so, until the browser keeps it", async ({ page }) => {
  test.setTimeout(300_000);
  const skip = await keepOpenings(page, { version: 2, main: [], nodes: [["D10-F13", 0]] });
  test.skip(!!skip, skip);
  await page.goto("/openings");
  await expect.poll(async () => (await paths(page)).length, { timeout: 60_000 }).toBeGreaterThan(1);
  await expectNote(page, OPENINGS_ID, PLAYS.openings, text("your lines on Openings"));
});

test("Hedge School: the note stays until the player closes it, and is there again when the game opens again in the tab", async ({ page, context }) => {
  test.setTimeout(300_000);
  await openWithVariation.hedgeschool(page, context);
  await fillStorageAfterWrites(page);
  const note = noteOf(page);
  const first = await playFromStart(page, PLAYS.hedgeschool[0]);
  await expect(note).toBeVisible();
  await page.waitForTimeout(11_000); // longer than a toast that closes itself (Toast.svelte)
  await note.getByRole("button", { name: "Close" }).click();
  await expect(note).toHaveCount(0);
  const second = await playFromStart(page, PLAYS.hedgeschool[1]);
  await expect(note).toHaveCount(0); // still the same full store

  // The tab's memory holds both moves, so the way to another page and back loads no page (tab-remount.spec.ts)
  await page.getByRole("banner").getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect.poll(() => paths(page), { timeout: 60_000 }).toEqual(expect.arrayContaining([first, second]));
  await expect(note.locator("p")).toHaveText(text("the variations of this game"));
});
