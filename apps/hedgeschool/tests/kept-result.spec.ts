// A game brought while it was in progress, then brought again with its result (design 04, item 1): the kept game takes
// the new record, and its review stays as it was, with its stored results. The store is the one that the sites share
// (packages/analysis/src/games.ts, save), whose cases are games.test.ts's: this case runs on Hedge School. The game is
// tests/fixtures/twin-turn-review.json, 12 edges with no result, and its copy ends by Red's resignation. The first tab
// shows the review while a second tab brings the copy. The engine is off: only stored results can give a move its lead.
// Two cases need a browser's own store. Two tabs change one stored game at one moment (db.ts, dbUpdate). And a full store
// refuses the new record: the tab shows the result, and the review's line says that the browser did not keep it
// (games.ts, heldOfGame), beside the shorter note of a refused variation (NotKeptNote.svelte). The full store is
// Chromium's (not-kept.ts, fillStorageAfterWrites: the case has just kept the game and its review).
// Run: npx playwright test tests/kept-result.spec.ts, with BASE_URL.
import { readFileSync } from "node:fs";
import { test, expect, type BrowserContext, type Page } from "./page-log.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import { keptGame } from "./cyanotype-review.ts";
import { NOT_KEPT, fillStorageAfterWrites } from "./not-kept.ts";
import { fileInput, openReviewFile } from "./review-file.ts";
import { PLAYS, playFromStart } from "./start-moves.ts";

const FIXTURE = "tests/fixtures/twin-turn-review.json", EDGES = 12;
const UNFINISHED = `Unfinished after edge ${EDGES}`, RESIGNED = `Blue won: Red resigned after edge ${EDGES}`;

/** The game's record with the result `result`, which its `Result` tag and the end of its moves name. */
const endedBy = (result: string) => (JSON.parse(readFileSync(FIXTURE, "utf8")) as { record: string }).record
  .replace('[Result "*"]', `[Result "${result}"]`).replace(/\*\s*$/, `${result}\n`);
/** The id of the game that the review's address names. */
const gameOf = (page: Page) => new URL(page.url()).hash.match(/game=([^&]+)/)![1];
/** The Review tab in `page`, with the record `text` in its field. Answers its Review button. */
async function pasteRecord(page: Page, text: string) {
  await page.goto("/review");
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  await page.getByLabel("A game record").fill(text);
  return page.getByRole("button", { name: "Review", exact: true });
}

/** Counts, in each page of `context` from its next load, the transactions that the page asks for on the stored games:
 *  the call that it answers gives a page's count. */
async function countGameTransactions(context: BrowserContext) {
  await context.addInitScript(store => {
    const count = window as unknown as { gameTransactions: number }, { transaction } = IDBDatabase.prototype;
    count.gameTransactions = 0;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...asked: Parameters<typeof transaction>) {
      if ([asked[0]].flat().includes(store)) count.gameTransactions++;
      return transaction.apply(this, asked);
    };
  }, STORES.games);
  return (page: Page) => page.evaluate(() => (window as unknown as { gameTransactions: number }).gameTransactions);
}

/** Holds the stored games in a transaction of `page`, which writes nothing: every other page's transaction on them
 *  waits, in the order that they came. Answers the call that ends it. */
async function holdGames(page: Page) {
  await page.evaluate(([name, store]) => new Promise<void>(held => {
    const open = indexedDB.open(name), hold = window as unknown as { release: boolean };
    open.onsuccess = () => {
      const games = open.result.transaction(store, "readwrite").objectStore(store);
      const again = () => { // a transaction lasts while a request waits for its answer
        held();
        if (hold.release) open.result.close(); else games.get("none").onsuccess = again;
      };
      games.get("none").onsuccess = again;
    };
  }), [NAME, STORES.games] as const);
  return () => page.evaluate(() => { (window as unknown as { release: boolean }).release = true; });
}

/** Waits until every edge's tooltip in the move list has its lead, which only a result gives. */
const waitForLeads = (page: Page) => expect.poll(async () => {
  const tips = await page.locator("button.mv[data-path]").evaluateAll(all => all.map(b => b.getAttribute("title") ?? ""));
  return tips.filter(tip => /(^| · )Lead: /.test(tip)).length;
}, { message: "every edge's tooltip has its lead", timeout: 60_000 }).toBe(EDGES);

test("a game brought again with its result: the review says the result, and keeps its stored values",
     async ({ page, context }) => {
  await openReviewFile(page, FIXTURE, { engine: { on: false }, consent: { games: "denied" } });
  await expect(page.getByText(UNFINISHED)).toBeVisible();
  await waitForLeads(page);
  const id = gameOf(page), before = await keptGame(page, id);
  expect(before.reviewed, "the review's mark").toBeTruthy();

  // The same edges, with the result, brought in a second tab
  const other = await context.newPage();
  await (await pasteRecord(other, endedBy("b+R"))).click();
  await other.waitForURL(url => url.hash === `#game=${id}`, { timeout: 60_000 });
  // The second tab loads again to review the game, and finds it open in the first. The store is read through the first
  // tab: a read in the second could meet that load.
  await expect(other.getByRole("button", { name: "Review here" })).toBeVisible({ timeout: 60_000 });
  const after = await keptGame(page, id);
  expect(after.record).toMatch(/\[Result "b\+R"\][^]*b\+R\s*$/);
  expect(after).toEqual({ ...before, record: after.record });
  await other.close();

  // The first tab shows the record that it read until its next load
  await expect(page.getByText(UNFINISHED)).toBeVisible();
  await page.reload();
  await expect(page.getByText(RESIGNED)).toBeVisible({ timeout: 60_000 });
  await waitForLeads(page);
});

test("two tabs bring one stored game with two results at one moment: the first result stays, with the game's review",
     async ({ page, context }) => {
  const transactions = await countGameTransactions(context);
  await openReviewFile(page, FIXTURE, { engine: { on: false }, consent: { games: "denied" } });
  const id = gameOf(page), before = await keptGame(page, id);
  const tabs = [await context.newPage(), await context.newPage()];
  const buttons = [await pasteRecord(tabs[0], endedBy("b+R")), await pasteRecord(tabs[1], endedBy("r+R"))];
  // Both tabs ask for the game while it is held, the first tab first. A read apart from its write would give both the
  // game with no result, and the second write would take the first result away.
  const release = await holdGames(page);
  for (const [i, tab] of tabs.entries()) {
    const asked = await transactions(tab);
    await buttons[i].click();
    await expect.poll(() => transactions(tab), { message: `tab ${i + 1} asks for the game`, timeout: 60_000 })
      .toBeGreaterThan(asked);
  }
  await release();
  for (const tab of tabs) await tab.waitForURL(url => url.hash === `#game=${id}`, { timeout: 60_000 });
  const after = await keptGame(page, id);
  expect(after.record).toMatch(/\[Result "b\+R"\][^]*b\+R\s*$/);
  expect(after).toEqual({ ...before, record: after.record });
});

test("a full store refuses the result: the review shows it, says that the browser did not keep it, and loses it at a load",
     async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "the full store is Chromium's");
  await openReviewFile(page, FIXTURE, { engine: { on: false }, consent: { games: "denied" } });
  const id = gameOf(page), before = await keptGame(page, id), review = await pasteRecord(page, endedBy("b+R"));
  await fillStorageAfterWrites(page);
  await review.click();
  await page.waitForURL(url => url.hash === `#game=${id}`, { timeout: 60_000 });
  await expect(page.getByText(RESIGNED)).toBeVisible({ timeout: 60_000 });
  const line = page.locator("[data-tab-only]");
  await expect(line).toHaveText(`${NOT_KEPT.full.why} ${NOT_KEPT.full.keep}`); // no "until": the game itself stays
  await expect(line).toHaveAttribute("role", "status");
  await expect(line).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await keptGame(page, id)).toEqual(before);
  // A new variation is refused too: its note leaves the way to make space to the line, and asks for the move after it
  await playFromStart(page, PLAYS.hedgeschool[0]);
  await expect(page.locator('[role="status"] p', { hasText: "The browser did not keep" })).toHaveText("The browser did not "
    + "keep your latest changes to the variations of this game, because its storage is full. After you make space, add one "
    + "more move in this tab.");
  await expect(line).toBeVisible();
  await page.reload();
  await expect(page.getByText(UNFINISHED)).toBeVisible({ timeout: 60_000 });
  await expect(line).toHaveCount(0);
});
