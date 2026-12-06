// The review snapshot (design 20): a game whose last review ran with an earlier engine opens as that review was, from
// the stored results alone (src/routes/review/+page.svelte, openSnapshot, with startWithBook of
// src/lib/review/storedReview.ts). The game is the layout test's (tests/fixtures/hedgefund-review.json). The test gives
// its review file a CPU module that no site ships, and its results a search that is not the site's. The import
// then keeps the file's review as an earlier engine's (src/lib/game/reviewFile.ts, importReview). The review snapshot
// must show the same move list, with the quality labels by edge and by turn, as the review of the unchanged file.
// Two marks:
// - A mark that names its search. Where the site gives the test book, its file holds no result of the positions that
//   the book holds, as a review with the book searched none of them (design 32, "A book position's values"): the
//   review snapshot must take the book's values before it chooses the search.
// - An older mark, which names no search. Its review is older than the book and searched every position.
// A mark of the site's engine stays over an earlier engine's (designs 13 and 20, item 6): the file of an earlier engine,
// loaded after the site's review of the same game, opens the site's review, with no review snapshot.
// The engine is off, so that nothing searches. Run: npm run test:layout (the site running first).
import { readFileSync } from "node:fs";
import { test, expect, type Page } from "./page-log.ts";
import { EARLIER_REVIEWED, earlierReview, loadReviewFile, type ReviewFileInput } from "./review-file.ts";
import { CONSENT_KEY, DISPLAY_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
/** The positions of the game that the test book holds, by their number of edges: the label snapshot's record. */
const BOOK_POSITIONS = (() => {
  const text = readFileSync("tests/snapshots/review-labels/hedgefund.txt", "utf8");
  const line = /^# Positions that take the book's values: ([\d ]+)$/m.exec(text);
  if (!line) throw new Error("hedgefund.txt names no positions that take the book's values");
  return new Set(line[1].split(" ").map(Number));
})();

/** The review file as a review by an earlier engine (review-file.ts, earlierReview). `named`: the review names its
 *  search. Else it names none, as an older file's does. `book`: the file holds no result of the book's positions. */
const earlierFile = (named: boolean, book: boolean): ReviewFileInput =>
  earlierReview(FIXTURE, { named, keep: edges => !book || !BOOK_POSITIONS.has(edges) });

/** Opens the Review tab, with the engine off and the labels by `judge`. Whether the review takes the test book's
 *  values: the site serves the book, and the review shows it in the early edition only. */
async function openTab(page: Page, judge: string) {
  // The visitor has answered the consent notice, which covers the page until they choose: a build that stores
  // practice games, as CI's, asks for it
  await page.addInitScript(([j, consent, engine, display]) => {
    localStorage.setItem(consent, JSON.stringify({ games: "denied" }));
    localStorage.setItem(engine, JSON.stringify({ on: false }));
    localStorage.setItem(display, JSON.stringify({ judge: j }));
  }, [judge, CONSENT_KEY, ENGINE_KEY, DISPLAY_KEY] as const);
  const served = await page.request.get("/test-book/prototype/index.json");
  await page.goto("/review");
  return served.ok() && (served.headers()["content-type"] ?? "").includes("json")
    && (await page.getByRole("link", { name: "Early Access" }).count()) > 0;
}

/** Opens a review file in the Review tab: the page stores the game, then reloads to open its review. Answers the move
 *  list once it holds still: each button's text and title, the moves' and the turns' own (by turn, a turn's quality
 *  label is on its own button). */
async function open(page: Page, file: ReviewFileInput) {
  let books = 0, last = Date.now(); // the test book's loads (its index and parts) that are open, and the last change
  const count = (step: number) => (r: { url(): string }) => {
    if (r.url().includes("/test-book/")) { books += step; last = Date.now(); }
  };
  page.on("request", count(1));
  page.on("requestfinished", count(-1));
  page.on("requestfailed", count(-1));
  await loadReviewFile(page, file);
  await page.getByText("Accuracy").first().waitFor({ timeout: 60_000 });
  // The review takes the book's values once the book's parts load (src/lib/book/reviewBook.ts, giveBook): the list
  // holds still once no load of the book is open, and nothing changed for a second
  let list = "";
  await expect.poll(async () => {
    const now = JSON.stringify(await page.locator("button[data-path]").evaluateAll(buttons =>
      buttons.map(b => `${b.textContent?.trim()} | ${b.getAttribute("title") ?? ""}`)));
    const still = now === list && books === 0 && Date.now() - last >= 1_000;
    list = now;
    return still;
  }, { intervals: [1_000], timeout: 60_000 }).toBe(true);
  return JSON.parse(list) as string[];
}

for (const judge of ["edge", "turn"]) {
  for (const named of [true, false]) {
    test(`by ${judge}: a review by an earlier engine, with ${named ? "a mark that names its search" : "an older mark"},`
         + " opens with the move list of its review", async ({ page, browser }) => {
      test.setTimeout(240_000);
      const reviewed = await browser.newPage({ baseURL: test.info().project.use.baseURL });
      await openTab(reviewed, judge);
      const expected = await open(reviewed, FIXTURE);
      await reviewed.close();
      expect(expected.length).toBeGreaterThan(0); // the list has loaded: two empty lists are the same
      const book = await openTab(page, judge);
      const shown = await open(page, earlierFile(named, named && book));
      await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible();
      expect(shown).toEqual(expected);
    });
  }
}

test("a review file of an earlier engine, loaded after the site's review of the game, keeps the site's review", async ({ page }) => {
  test.setTimeout(240_000);
  await openTab(page, "edge");
  await loadReviewFile(page, FIXTURE);
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  await page.goto("/review");
  await loadReviewFile(page, earlierFile(true, false));
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(EARLIER_REVIEWED)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Review again" })).toHaveCount(0);
});
