// Two versions of the site in two tabs, on the three sites, when the later one has a newer store
// (@abstractclass/storage/db.ts):
// - The newer version opens its store while a page of this one is open (laterOpen). The page closes its own store, so the
//   newer version does not wait. The page says once, on every page, that it no longer saves, and works on from its
//   memory: the review's game, its variations and "Your games" stay, and a pasted game opens its review.
// - An older tab that does not close its store (olderTab, as the versions before this rule) blocks this page's store. The
//   Review tab says so in the place of "Your games", also in a second tab, whose open the browser gives no event. The
//   review of a kept game says that it cannot look for the game, and offers no import of it.
// The later release is made by hand, as no version with a newer store exists: a static page of the site's origin opens the
// database at the next version. The unit tests of @abstractclass/storage (newerTab.test.ts, silentOpen.test.ts) check the
// store's part, a write in flight at the close among them. The engine is off: the rules worker plays the moves.
// Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview with the engine's files, and Mistak's when
// MISTAK_BASE_URL gives its preview. Run, with BASE_URL:
// npm run test:layout -- --project=chromium tests/newer-tab.spec.ts
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";
import { STORES, VERSION } from "../../../packages/storage/src/db.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { LITE, noReview, testRecord } from "./cyanotype-review.ts";
import { answeredAndOff, keepAll } from "./keep-before.ts";
import { KEPT_ID, keptRows, openKeptGames } from "./kept-game.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { THREE_MOVES, keepEngineOff } from "./mistak-review.ts";
import { NEWER_TEXT, NOT_KEPT, expectTabOnly, keepInOlderTab, laterOpen, lateStatuses, missingText, newerNote, noteOf,
         olderTab } from "./not-kept.ts";
import { openWithVariation } from "./review-file.ts";
import { PLAYS, paths, playFromStart } from "./start-moves.ts";
import { SITES } from "./three-sites.ts";

/** What each site's pages need before they open, with the engine off and the consent answered (`prepare` answers why the
 *  cases cannot run, or ""), and a game's record. */
const OF = {
  "Hedge School": {
    key: "hedgeschool", record: "1. D10-G10 2. N11-Q10 L10-N11 *",
    prepare: async (_: Page, context: BrowserContext) => { await answeredAndOff(context); return ""; },
  },
  Cyanotype: {
    key: "cyanotype", record: testRecord(2),
    async prepare(page: Page, context: BrowserContext) {
      const skip = await noReview(page);
      if (skip) return skip;
      await declineGames(context);
      await keepAll(context, { [CYANOTYPE_ENGINE_KEY]: { ...LITE, on: false } });
      return "";
    },
  },
  Mistak: {
    key: "mistak", record: THREE_MOVES,
    async prepare(page: Page, context: BrowserContext) {
      await declineMistakGames(context);
      await keepEngineOff(page);
      return "";
    },
  },
} as const;

/** The later release's open got the store at once, with each store of this version. */
const GOT = { from: VERSION, stores: Object.values(STORES).sort() };
const yourGames = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Your games" }) });
/** The line on where the games are, which another tab's hold of the store makes untrue. */
const KEPT_LINE = /Kept in this browser/;
const BLOCKED_LINE = `${NOT_KEPT.otherTab.why} To see your games, close the other tabs of this site. Then load the page again.`;

for (const { name: site, at, skip } of SITES) {
  const { key, record, prepare } = OF[site];
  test.describe(site, () => {
    test.skip(skip !== "", skip);

    test("a newer version takes the store of an open review, which says so once and works on", async ({ page, context }) => {
      test.setTimeout(600_000);
      const late = await lateStatuses(page, NOT_KEPT.newerTab.why);
      const missing = await openWithVariation[key](page, context);
      test.skip(!!missing, missing);
      // WebKit's rules worker read the long game in 75 seconds on a loaded machine (Windows)
      await expect.poll(async () => (await paths(page)).length, { timeout: 150_000 }).toBeGreaterThan(1);
      const note = newerNote(page), had = await paths(page);
      const about = page.getByRole("banner").getByRole("link", { name: "About", exact: true });
      await expect(note).toHaveCount(0);

      expect(await laterOpen(context, at("/robots.txt")), "no page of the site blocks a newer version").toEqual(GOT);
      await expect(note.locator("p")).toHaveText(NEWER_TEXT);
      await expect(note).toHaveCount(1);
      await expect(note).toBeVisible();
      expect(await late(), "the status was in the page before its text").toBe(0);

      const first = await playFromStart(page, PLAYS[key][0]);
      expect(await paths(page)).toEqual(expect.arrayContaining([...had, first]));
      // Another page of the site and back: the same note, and the tab's memory has the game with its new variation
      await about.click();
      await expect(page).toHaveURL(/\/about$/);
      await expect(note).toHaveCount(1);
      await page.goBack();
      await expect.poll(() => paths(page), { timeout: 150_000 }).toEqual(expect.arrayContaining([...had, first]));
      await expect(note).toHaveCount(1);
      await expect(noteOf(page)).toHaveCount(0); // the page's own note would say it twice
      await expect(page.getByRole("alert")).toHaveCount(0); // no error: the page works

      await about.focus();
      await note.getByRole("button", { name: "Close" }).focus();
      await page.keyboard.press("Enter");
      await expect(note).toHaveCount(0);
      await expect(about, "a close by key gives the focus back").toBeFocused();
      await playFromStart(page, PLAYS[key][1]);
      await expect(note).toHaveCount(0); // closed for this load of the page
    });

    test("a newer version takes the store of the Review tab: its games stay, and a pasted game opens", async ({ page, context }) => {
      test.setTimeout(300_000);
      const missing = await prepare(page, context);
      test.skip(!!missing, missing);
      await openKeptGames(page, at("/review"), record);
      await expect(keptRows(page)).toHaveCount(1, { timeout: 60_000 }); // a new load of the page
      await expect(yourGames(page)).toContainText(KEPT_LINE);

      expect(await laterOpen(context, at("/robots.txt")), "no page of the site blocks a newer version").toEqual(GOT);
      await expect(newerNote(page).locator("p")).toHaveText(NEWER_TEXT);
      await page.getByRole("textbox", { name: /game record$/ }).fill(record);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      await expect(page).toHaveURL(url => /^#game=./.test(url.hash) && url.hash !== `#game=${KEPT_ID}`, { timeout: 60_000 });
      await expectTabOnly(page, "newerTab");
      await page.goBack();
      await expect(keptRows(page)).toHaveCount(2, { timeout: 60_000 }); // the kept game, and this tab's
      await expect(yourGames(page)).not.toContainText(KEPT_LINE);
    });

    test("an older tab blocks the store: the Review tab says it in place of the games, in a second tab too", async ({ page, context }) => {
      test.setTimeout(300_000);
      const missing = await prepare(page, context);
      test.skip(!!missing, missing);
      const older = await olderTab(context, at("/robots.txt"));
      await keepInOlderTab(older, KEPT_ID, record);
      await page.goto(at("/review"));
      await expect(yourGames(page)).toContainText(BLOCKED_LINE, { timeout: 60_000 });
      await expect(yourGames(page)).not.toContainText(KEPT_LINE);
      // The browser gives this tab's open no event, as the first tab's still waits (db.ts, OPEN_WAIT)
      const second = await context.newPage();
      await second.goto(at("/review"));
      await expect(yourGames(second)).toContainText(BLOCKED_LINE, { timeout: 60_000 });

      await older.close(); // the help: the other tabs close, and the page loads again
      await second.close();
      await page.reload();
      await expect(keptRows(page)).toHaveCount(1, { timeout: 60_000 });
      await expect(yourGames(page)).toContainText(KEPT_LINE);
    });

    test("an older tab blocks the store: a kept game's address offers no import of the game", async ({ page, context }) => {
      const missing = await prepare(page, context);
      test.skip(!!missing, missing);
      const older = await olderTab(context, at("/robots.txt"));
      await keepInOlderTab(older, KEPT_ID, record);
      await page.goto(at(`/review#game=${KEPT_ID}`));
      await expect(page.getByText(/^This (page|browser) .* game/)).toHaveText(missingText(KEPT_ID, "otherTab"), { timeout: 60_000 });
      await expect(page.getByText(/You can paste|Import it/)).toHaveCount(0);
    });
  });
}
