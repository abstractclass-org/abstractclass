// The note of the player's changes that the browser did not keep, with the reason (NotKeptNote.svelte in packages/review,
// design 07, item 7), on the three sites: on the review of a kept game, on the Analysis board, and on Hedge School's
// Openings. Before, a page said nothing, or gave help that is not true in that case, and the changes were lost with the
// tab. The reasons:
// - A full store refuses the change. The note goes once the store keeps a change, which takes the refused one along,
//   and it is there again when the game opens again in the tab before that.
// - A write that fails in another way (UnknownError). The next change that the store keeps takes the change along too.
// - No store opens in the visit, because it is full, or because the browser blocks site data. One more move does not
//   help.
// - Another tab deleted the game.
// The note is over the page, so nothing moves as it comes or goes. The texts are written here again, so that a change
// of the words fails the tests. kept-result.spec.ts has the note beside the line of a full store over the review.
// @abstractclass/analysis's keptLoad.test.ts, takeFrom.test.ts and fullAtOpen.test.ts check the state, also for a
// deleted game whose reads fail, and @abstractclass/review's LinesOver.test.ts the other lines beside the note.
// Some cases check the toast itself (Toast.svelte), which the Export menu and the image's note show too. Its status is
// in the page before its text. A close gives a key's focus back. A new toast has its whole time.
// @abstractclass/site's Toast.test.ts checks the empty status.
// The full store is Chromium's (not-kept.ts, fillStorageAfterWrites), and one that does not open is a simulation
// (fullAtOpen). The engine is off: the rules worker plays the moves.
// Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine's files, and Mistak's when
// MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/not-kept-note.spec.ts
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { BOARD_ID, OPENINGS_ID } from "../src/lib/game/store.ts";
import { STANDARD_START } from "../src/lib/engine/notation.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import type { KeptBoard } from "../../../packages/analysis/src/kept.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, LITE, noReview } from "./cyanotype-review.ts";
import { answeredAndOff, keepBefore } from "./keep-before.ts";
import { keepBoard, storedBoard } from "./keep-board.ts";
import { generateImage } from "./line-image.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { MISTAK, NO_MISTAK, keepEngineOff } from "./mistak-review.ts";
import { blockStorage, faultWritesNow, fillStorageAfterWrites, freeStorage, fullAtOpen, noteOf } from "./not-kept.ts";
import { REVIEW_SITES, gameShown, keepOpenings, openWithVariation } from "./review-file.ts";
import { PLAYS, paths, playFromStart, type Play } from "./start-moves.ts";

const SPACE = "make space on this device, or delete the data of other sites in the browser's settings.";
/** The note's text for changes to `what`, by the reason. */
const TEXT = {
  full: (what: string) => `The browser did not keep your latest changes to ${what}, because its storage is full. To keep `
    + `them, ${SPACE} Then add one more move in this tab.`,
  fault: (what: string) => `The browser did not keep your latest changes to ${what}, because its storage had an error. To `
    + "try again, add one more move in this tab.",
  fullAtOpen: (what: string) => `The browser did not keep your latest changes to ${what}, because its storage is full. To `
    + `keep your next changes, ${SPACE} Then load the page again. That load removes your latest changes.`,
  blocked: (what: string) => `The browser did not keep your latest changes to ${what}, because it does not let this site `
    + "keep data. You lose them when you close this tab or load the page again. To keep your next changes, open this site "
    + "in a window that is not private. Make sure that the browser's settings let the site keep data.",
  deleted: (what: string) => `The browser did not keep your latest changes to ${what}, because you deleted the game in `
    + "another tab. You lose them when you leave this page or load it again.",
};
const VARIATIONS = "the variations of this game", OPENINGS = "your lines on Openings", ANALYSIS = "this analysis";

/** Where the page's parts are: each element of the page's own area that shows, but the note. */
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll("header, main, main [data-path], main svg")]
  .map(el => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height]; }));

/** The page that has just opened has no note. A toast that comes into the page with its text holds the text back for
 *  100 ms (Toast.svelte), so this looks after that time, by the page's own clock. */
async function expectNoNoteAtOpen(page: Page) {
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 200)));
  await expect(noteOf(page)).toHaveCount(0);
}

/** Counts, from the page's next load, each status that came into the page with `words` already in it. Some screen
 *  readers do not say such a text. Answers the call that reads the count. */
async function lateStatuses(page: Page, words: string) {
  await page.addInitScript(words => {
    const found = window as { lateStatuses?: number };
    found.lateStatuses = 0;
    new MutationObserver(changes => {
      for (const node of changes.flatMap(c => [...c.addedNodes])) {
        if (!(node instanceof Element)) continue;
        for (const el of [node, ...node.querySelectorAll("*")]) {
          if (el.matches('[role="status"]') && el.textContent!.includes(words)) found.lateStatuses!++;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, words);
  return () => page.evaluate(() => (window as { lateStatuses?: number }).lateStatuses);
}

/** The two failures that a later change gets over, each in the page on screen: it answers the call that ends it. */
const FAILURES = {
  async full(page: Page) {
    await fillStorageAfterWrites(page);
    return () => freeStorage(page);
  },
  fault: faultWritesNow,
};

/** The page shows its kept lines, which the browser under `id` holds. The store then fails (`why`): the first of the
 *  player's moves `plays` from the start is not kept, and the note for `what` comes. The store works again: the second
 *  move keeps both, and the note goes. */
async function expectNote(page: Page, id: string, plays: [Play, Play], what: string, why: "full" | "fault" = "full") {
  const note = noteOf(page);
  const stored = async () => (await storedBoard(page, id))!.nodes.map(n => n[0]);
  const kept = await stored();
  expect(kept.length).toBeGreaterThan(0);
  expect(await paths(page)).toEqual(expect.arrayContaining(kept));
  const end = await FAILURES[why](page);
  await expect(note).toHaveCount(0); // nothing is lost yet

  const first = await playFromStart(page, plays[0]);
  await expect(note.locator("p")).toHaveText(TEXT[why](what));
  await expect(page.getByRole("alert")).toHaveCount(0); // no error: the page works
  await expect(page.locator("[data-unread-line], [data-tab-only]")).toHaveCount(0);
  expect((await stored()).sort()).toEqual([...kept].sort());
  const shown = await places(page);
  await note.evaluate(el => { el.style.display = "none"; });
  expect(await places(page), "the note moves nothing").toEqual(shown);
  await note.evaluate(el => { el.style.display = ""; });
  await expect(note).toBeVisible();

  await end();
  const second = await playFromStart(page, plays[1]);
  await expect(note).toHaveCount(0);
  await expect.poll(stored).toEqual(expect.arrayContaining([...kept, first, second]));
}

for (const [site, key] of REVIEW_SITES) {
  test(`${site}: a full store that refuses a new variation of a kept game says so, until the browser keeps it`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const skip = await openWithVariation[key](page, context);
    test.skip(!!skip, skip);
    await expectNote(page, gameShown(page), PLAYS[key], VARIATIONS);
  });
}

test("Hedge School's openings page: a full store that refuses a new line says so, until the browser keeps it", async ({ page }) => {
  test.setTimeout(300_000);
  const skip = await keepOpenings(page, { version: 2, main: [], nodes: [["D10-F13", 0]] });
  test.skip(!!skip, skip);
  await page.goto("/openings");
  await expect.poll(async () => (await paths(page)).length, { timeout: 60_000 }).toBeGreaterThan(1);
  await expectNote(page, OPENINGS_ID, PLAYS.openings, OPENINGS);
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
  expect(await page.evaluate(() => document.activeElement === document.body), "a close by mouse moves no focus").toBe(true);
  const second = await playFromStart(page, PLAYS.hedgeschool[1]);
  await expect(note).toHaveCount(0); // still the same full store

  // The tab's memory holds both moves, so the way to another page and back loads no page (tab-remount.spec.ts)
  await page.getByRole("banner").getByRole("link", { name: "About", exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect.poll(() => paths(page), { timeout: 60_000 }).toEqual(expect.arrayContaining([first, second]));
  await expect(note.locator("p")).toHaveText(TEXT.full(VARIATIONS));
});

interface Board {
  origin?: string; // none: the tests' base URL
  kept: KeptBoard;
  prepare(page: Page, context: BrowserContext): Promise<string>;
}
/** Each site's Analysis board: what its page needs before it opens, with the engine off, or why the case cannot run, and
 *  the board that the browser keeps, with one variation from the start. */
const BOARDS: Record<(typeof REVIEW_SITES)[number][1], Board> = {
  hedgeschool: {
    kept: { version: 2, main: [], nodes: [["D10-F13", 0]] },
    async prepare(_, context) {
      await answeredAndOff(context);
      return "";
    },
  },
  cyanotype: {
    origin: CYANOTYPE, kept: { version: 2, main: [], nodes: [["1@-13,-1", 0]] },
    async prepare(page, context) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await keepBefore(page, CYANOTYPE_ENGINE_KEY, { ...LITE, on: false });
      return "";
    },
  },
  mistak: {
    origin: MISTAK, kept: { version: 2, main: [], nodes: [["a1", 0]], start: "x5/x5/x5/x5/x5 1 1" },
    async prepare(page, context) {
      if (!MISTAK) return NO_MISTAK;
      await declineMistakGames(context);
      await keepEngineOff(page);
      return "";
    },
  },
};

for (const [site, key] of REVIEW_SITES) {
  test(`${site}: a full store that refuses a move on the Analysis board says so, until the browser keeps it`, async ({ page, context }) => {
    test.setTimeout(300_000);
    const { origin, kept, prepare } = BOARDS[key], skip = await prepare(page, context);
    test.skip(!!skip, skip);
    await keepBoard(page, kept, origin);
    await page.goto(origin ? new URL("/analysis", origin).href : "/analysis");
    await expect.poll(() => paths(page), { timeout: 120_000 }).toContain(kept.nodes[0][0]);
    await expectNote(page, BOARD_ID, PLAYS[key], ANALYSIS);
  });
}

test("Hedge School: a write of a new variation that fails for another reason says so, until the browser keeps it", async ({ page, context }) => {
  test.setTimeout(300_000);
  await openWithVariation.hedgeschool(page, context);
  await expectNote(page, gameShown(page), PLAYS.hedgeschool, VARIATIONS, "fault");
});

test("Hedge School: another tab deletes the game: the next variation has a note that says so", async ({ page, context }) => {
  test.setTimeout(300_000);
  await openWithVariation.hedgeschool(page, context);
  const other = await context.newPage();
  await other.goto("/robots.txt");
  await other.evaluate(([name, stores, id]) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name);
    open.onsuccess = () => {
      const tx = open.result.transaction(stores, "readwrite");
      for (const store of stores) tx.objectStore(store).delete(id);
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), [NAME, [STORES.games, STORES.branches], gameShown(page)] as const);
  await other.close();
  await expect(noteOf(page)).toHaveCount(0); // nothing is lost yet
  await playFromStart(page, PLAYS.hedgeschool[0]);
  await expect(noteOf(page).locator("p")).toHaveText(TEXT.deleted(VARIATIONS));
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("Hedge School's Analysis board, where the browser blocks site data: the first move has a note that says so", async ({ page, context }) => {
  test.setTimeout(300_000);
  await BOARDS.hedgeschool.prepare(page, context);
  await blockStorage(page);
  await page.goto("/analysis");
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 });
  await expectNoNoteAtOpen(page);
  for (const play of PLAYS.hedgeschool) { // one more move keeps nothing either
    await playFromStart(page, play);
    await expect(noteOf(page).locator("p")).toHaveText(TEXT.blocked(ANALYSIS));
  }
});

for (const via of ["new", null]) {
  test(`Hedge School's Analysis board, where the browser blocks site data and ${via ? "New" : "a link"} brings the board: `
       + (via ? "the note is there as the board opens" : "no note before the first move"), async ({ page, context }) => {
    test.setTimeout(300_000);
    await BOARDS.hedgeschool.prepare(page, context);
    await blockStorage(page);
    const late = await lateStatuses(page, TEXT.blocked(ANALYSIS));
    await page.goto(`/analysis#${new URLSearchParams({ position: STANDARD_START, ...(via ? { via } : {}) })}`);
    await expect(page.getByRole("button", { name: "New", exact: true })).toBeVisible({ timeout: 120_000 });
    if (!via) {
      await expectNoNoteAtOpen(page);
      await playFromStart(page, PLAYS.hedgeschool[0]);
    }
    await expect(noteOf(page).locator("p")).toHaveText(TEXT.blocked(ANALYSIS));
    expect(await late(), "the note's status is in the page before the text").toBe(0);
  });
}

for (const there of [true, false]) {
  test(`Hedge School's Analysis board: a close of the note by key gives the focus ${there ? "back to the control that had it"
    : "to the nearest control before the note, where the one that had it is disabled"}`, async ({ page, context }) => {
    test.setTimeout(300_000);
    await BOARDS.hedgeschool.prepare(page, context);
    await blockStorage(page);
    await page.goto("/analysis");
    const had = page.getByRole("button", { name: "New", exact: true }), note = noteOf(page);
    await expect(had).toBeVisible({ timeout: 120_000 });
    await playFromStart(page, PLAYS.hedgeschool[0]);
    await expect(note).toBeVisible();
    await had.focus();
    await note.getByRole("button", { name: "Close" }).focus();
    if (!there) await had.evaluate(el => { (el as HTMLButtonElement).disabled = true; });
    await page.keyboard.press("Enter");
    await expect(note).toHaveCount(0);
    if (there) await expect(had).toBeFocused();
    else await expect(page.getByRole("banner").locator("a:visible, button:visible").last()).toBeFocused();
  });
}

test("Hedge School's Analysis board: the Export menu's toast closes itself and gives a key's focus back, and the next toast "
     + "forgets that control", async ({ page, context }) => {
  test.setTimeout(300_000);
  await BOARDS.hedgeschool.prepare(page, context);
  // A clipboard that refuses the link gives a long text, which stays for 10 seconds: enough for the keys below
  await page.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("refused", "NotAllowedError")); });
  const late = await lateStatuses(page, "Exporting…");
  await page.goto("/analysis");
  const button = page.getByRole("button", { name: "Export", exact: true });
  await expect(button).toBeEnabled({ timeout: 120_000 });
  await playFromStart(page, PLAYS.hedgeschool[0]);
  const toast = page.getByRole("status").filter({ hasText: "The site did not complete the export." });
  const close = toast.getByRole("button", { name: "Close" });
  const exportLink = async () => {
    await button.click();
    await page.getByRole("menuitem", { name: /^Copy a link/ }).click();
    await expect(toast).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
  };
  await exportLink();
  const next = (await toast.locator("xpath=following::button[not(@disabled)]").first().elementHandle())!;
  await next.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(close).toBeFocused();
  await expect(toast).toHaveCount(0, { timeout: 20_000 });
  expect(await next.evaluate(el => el === document.activeElement), "the focus is back at the control that had it").toBe(true);

  // The focus comes to the next toast from no control, so its close gives it to the nearest one before the toast
  await exportLink();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await close.focus();
  await page.keyboard.press("Enter");
  await expect(toast).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await late(), "the toast's status is in the page before the text").toBe(0);
});

test("Hedge School: the note of a second image copied stays its whole time, also where the first one still shows", async ({ page, context }) => {
  test.setTimeout(300_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const late = await lateStatuses(page, "Image copied");
  await openWithVariation.hedgeschool(page, context);
  const note = page.getByText("Image copied", { exact: true });
  await generateImage(page, 1, "Copy static");
  await expect(note).toBeVisible();
  await page.evaluate(() => {
    const { clipboard } = navigator, { write } = clipboard;
    clipboard.write = async items => {
      await write.call(clipboard, items);
      (window as { copiedAt?: number }).copiedAt = performance.now();
    };
  });
  await page.waitForTimeout(1_500);
  await generateImage(page, 1, "Copy static");
  await page.waitForFunction(() => (window as { copiedAt?: number }).copiedAt);
  await expect(note).toHaveCount(0, { timeout: 15_000 });
  expect(await page.evaluate(() => performance.now() - (window as { copiedAt?: number }).copiedAt!)).toBeGreaterThan(3_900);
  expect(await late(), "the note's status is in the page before the text").toBe(0);
});

test("Hedge School's openings page, where a full store does not open: the note asks for a new load, and no more moves", async ({ page, context }) => {
  test.setTimeout(300_000);
  await BOARDS.hedgeschool.prepare(page, context);
  const end = await fullAtOpen(page);
  const response = await page.goto("/openings");
  test.skip(response!.status() === 404 || !(await page.locator('header a[href="/openings"]').count()), "a build without Openings");
  await expect(page.getByRole("link", { name: "Open in Analysis" })).toBeVisible({ timeout: 60_000 }); // no line yet
  await expectNoNoteAtOpen(page);
  const [first, second] = PLAYS.openings;
  await playFromStart(page, first);
  await expect(noteOf(page).locator("p")).toHaveText(TEXT.fullAtOpen(OPENINGS));
  await end(); // space alone does not open the store in this visit
  await playFromStart(page, second);
  await expect(noteOf(page).locator("p")).toHaveText(TEXT.fullAtOpen(OPENINGS));
  // The new load that the note asks for: the store opens, and keeps the next line
  await page.reload();
  await expect(page.getByRole("link", { name: "Open in Analysis" })).toBeVisible({ timeout: 60_000 }); // no line yet
  const kept = await playFromStart(page, first);
  await expect.poll(async () => (await storedBoard(page, OPENINGS_ID))?.nodes.map(n => n[0])).toContain(kept);
  await expect(noteOf(page)).toHaveCount(0);
});
