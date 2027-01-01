// An open review whose game the store keeps later, on the three sites (design 04, item 1, and design 07, item 7): what
// the page says of a full store goes with the write that keeps it, at no move of the player's:
// - the note of a refused move (NotKeptNote.svelte), when the move goes to the store with the variations of an import
//   that the full store refused too;
// - the line of a game that this tab alone holds (TabOnlyLine.svelte).
// Before, both stayed until the next load or the next move, and the line said that a load would lose a game which the
// store had. The write here is a change of the review's depth and back, which writes the game's settings or its mark
// again. In a player's visit, the mark at the review's end does the same. The engine is off, as the results are stored.
// @abstractclass/analysis's keptLater.test.ts checks the states, also those that must stay. The full store is
// Chromium's (not-kept.ts, fillStorageAfterWrites).
// Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine's files, and Mistak's when
// MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/kept-later.spec.ts
import { expect, test, type Page } from "./page-log.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { keptGame } from "./cyanotype-review.ts";
import { storedBoard } from "./keep-board.ts";
import { fillStorageAfterWrites, freeStorage, noteOf, tabOnlyText } from "./not-kept.ts";
import { REVIEW_SITES, VARIATION_FILES, gameShown, loadReviewFile, openWithVariation, type ReviewFileInput }
  from "./review-file.ts";
import { closeSettings, settingsPanel } from "./settings-panel.ts";
import { PLAYS, paths, playFromStart } from "./start-moves.ts";

/** Opens the Review tab, fills the store, and brings the game of `file`, whose review opens from the tab's memory. */
async function bringWhileFull(page: Page, file: ReviewFileInput) {
  await page.goto(new URL("/review", page.url()).href);
  await fillStorageAfterWrites(page);
  await loadReviewFile(page, file);
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 60_000 });
}

/** Writes the game again from the open review, with room in the store: the review's depth to Standard, and back. */
async function writeGame(page: Page) {
  await freeStorage(page);
  const depth = (await settingsPanel(page)).getByRole("radiogroup", { name: "Depth per move" });
  for (const name of ["Standard", "Lite"]) {
    await depth.getByRole("radio", { name }).click();
    await expect(depth.getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
  }
  await closeSettings(page);
}

/** Takes the games and their variations out of the store, as a browser that never had them. */
const forgetGames = (page: Page) => page.evaluate(([name, stores]) => new Promise<void>((resolve, reject) => {
  const open = indexedDB.open(name);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const tx = open.result.transaction(stores, "readwrite");
    for (const store of stores) tx.objectStore(store).clear();
    tx.oncomplete = () => { open.result.close(); resolve(); };
    tx.onabort = () => reject(tx.error);
  };
}), [NAME, [STORES.games, STORES.branches]] as const);

const storedPaths = async (page: Page, id: string) => (await storedBoard(page, id))?.nodes.map(n => n[0]) ?? [];

for (const [site, key] of REVIEW_SITES) {
  test(`${site}: the note of a refused move goes when the store keeps it with the game`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const skip = await openWithVariation[key](page, context);
    test.skip(!!skip, skip);
    const id = gameShown(page), kept = await storedPaths(page, id);
    expect(kept.length).toBeGreaterThan(0);
    await bringWhileFull(page, VARIATION_FILES[key]());
    const move = await playFromStart(page, PLAYS[key][0]);
    await expect(noteOf(page)).toBeVisible();
    expect(await storedPaths(page, id)).toEqual(kept);

    await writeGame(page);
    await expect.poll(() => storedPaths(page, id)).toEqual(expect.arrayContaining([...kept, move]));
    await expect(noteOf(page)).toHaveCount(0);
  });

  test(`${site}: the line of a game in this tab alone goes when the store keeps it`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const skip = await openWithVariation[key](page, context);
    test.skip(!!skip, skip);
    const id = gameShown(page), kept = await storedPaths(page, id);
    await page.goto(new URL("/about", page.url()).href);
    await forgetGames(page);
    await bringWhileFull(page, VARIATION_FILES[key]());
    const line = page.locator("[data-tab-only]");
    await expect(line).toHaveText(tabOnlyText("full"));
    expect(await keptGame(page, id)).toBeUndefined();

    await writeGame(page);
    await expect.poll(async () => !!await keptGame(page, id)).toBe(true);
    await expect(line).toHaveCount(0);
    await expect.poll(() => storedPaths(page, id)).toEqual(expect.arrayContaining(kept));
    expect(await paths(page)).toEqual(expect.arrayContaining(kept)); // the page still shows them
    await expect(noteOf(page)).toHaveCount(0);
  });
}
