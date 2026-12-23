// A game brought while it was in progress, then brought again with its result (design 04, item 1): the kept game takes
// the new record, and its review stays as it was, with its stored results. The store is the one that the sites share
// (packages/analysis/src/games.ts, save), whose cases are games.test.ts's: this case runs on Hedge School. The game is
// tests/fixtures/twin-turn-review.json, 12 edges with no result, and its copy ends by Red's resignation. The first tab
// shows the review while a second tab brings the copy. The engine is off: only stored results can give a move its lead.
// Run: npx playwright test tests/kept-result.spec.ts, with BASE_URL.
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { fileInput, openReviewFile } from "./review-file.ts";
import { NAME, STORES } from "../../../packages/storage/src/db.ts";
import type { StoredGame } from "../../../packages/analysis/src/games.ts";

const FIXTURE = "tests/fixtures/twin-turn-review.json", EDGES = 12;
const UNFINISHED = `Unfinished after edge ${EDGES}`, RESIGNED = `Blue won: Red resigned after edge ${EDGES}`;

/** The stored game `id` (@abstractclass/analysis/games.ts), as the browser's store holds it. */
const storedGame = (page: Page, id: string) => page.evaluate(([name, store, id]) => new Promise<StoredGame>((resolve, reject) => {
  const open = indexedDB.open(name);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const get = open.result.transaction(store).objectStore(store).get(id);
    get.onsuccess = () => { open.result.close(); resolve(get.result); };
  };
}), [NAME, STORES.games, id] as const);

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
  const id = new URL(page.url()).hash.match(/game=([^&]+)/)![1], before = await storedGame(page, id);
  expect(before.reviewed, "the review's mark").toBeTruthy();

  // The same edges, with the result, brought in a second tab
  const { record } = JSON.parse(readFileSync(FIXTURE, "utf8")) as { record: string };
  const ended = record.replace('[Result "*"]', '[Result "b+R"]').replace(/\*\s*$/, "b+R\n");
  const other = await context.newPage();
  await other.goto("/review");
  await expect(fileInput(other).and(other.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  await other.getByLabel("A game record").fill(ended);
  await other.getByRole("button", { name: "Review", exact: true }).click();
  await other.waitForURL(url => url.hash === `#game=${id}`, { timeout: 60_000 });
  // The second tab loads again to review the game, and finds it open in the first. The store is read through the first
  // tab: a read in the second could meet that load.
  await expect(other.getByRole("button", { name: "Review here" })).toBeVisible({ timeout: 60_000 });
  const after = await storedGame(page, id);
  expect(after.record).toMatch(/\[Result "b\+R"\][^]*b\+R\s*$/);
  expect(after).toEqual({ ...before, record: after.record });
  await other.close();

  // The first tab shows the record that it read until its next load
  await expect(page.getByText(UNFINISHED)).toBeVisible();
  await page.reload();
  await expect(page.getByText(RESIGNED)).toBeVisible({ timeout: 60_000 });
  await waitForLeads(page);
});
