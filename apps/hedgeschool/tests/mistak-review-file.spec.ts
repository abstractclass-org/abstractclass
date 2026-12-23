// Mistak's review files, its review snapshot, its variations and its exports (its design 34, "The review", as Hedge
// School's designs 13, 20 and 21), on its preview (MISTAK_BASE_URL), with the stored review of the test game
// (mistak-review.ts), loaded as a review file in the Review tab with the engine off, so that nothing searches.
// - The fixture: the stored review's record is the test game's PTN file, which the site's own tests read.
// - The review file: its variation shows in the move list. A variation that the player plays stays after a new load,
//   and goes into the review file that the review exports. That file opens the review in a new browser, with the
//   variation, and with no search.
// - The review snapshot: a review file of an earlier engine (review-file.ts, earlierReview) opens as it was, from the
//   stored results alone, with the move list of the review, also after the removal of earlier results. A file of an
//   earlier engine, loaded after the site's review of the same game, opens the site's review, with no review snapshot.
// - The review snapshot, with each mark of an earlier engine: one that names its search, and an older one, which names
//   none (review-snapshot.spec.ts). The loop by edge or by turn there is Enclosure's.
// - A file's game comes in as a pasted record does (review-file.spec.ts): a file with an illegal move gets the rules'
//   reason and keeps nothing, and a browser that cannot keep games (blocked site data, a full store) says so in the
//   paste's words. A fault of the store (not-kept.ts, faultWrites) is reported as before the tab's memory (load_failed,
//   once), then the review opens from the tab, with the fault's line and the file's results (keep-failure.spec.ts).
// - The exports: on the Analysis board, the link and the annotated record copied, the analysis file saved, which the
//   Review tab opens on the Analysis board, and a review file refused with the board's notice. In the review, the link
//   copied, with the note on its length, which opens the shared review's intro. The annotated record from the review
//   and from the store (the Review tab's Export) is one text, which Mistak reads back (cyanotype-snapshot.spec.ts).
// - The review's link to PTN Ninja holds the same text and the position on screen, or, for a long game, the text
//   without the engine's notes, with a line that says so. No test opens ptn.ninja.
// - The review's link to playtak has a line that says when it works, for a game in progress alone. A long game in
//   progress has both lines, whole at a phone's width. No test opens playtak.com.
// - A shared review's intro (packages/review/src/SharedIntro.svelte, as exports.spec.ts checks it on the other sites):
//   a sender's network and engine that Mistak does not have, for a game of one move and of three, and Mistak's own
//   engine and network, which the game keeps, with one variation of the sender's.
// The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-review-file.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { EARLIER_MARK, engineFiles } from "../../../packages/analysis/src/cache.ts";
import { keptNode } from "../../../packages/analysis/src/kept.ts";
import { moduleOf, type Manifest } from "../../../packages/engine/src/client.ts";
import { shareNote } from "../../../packages/review/src/exports.ts";
import { parseRecord } from "../../mistak/src/lib/game/record.ts";
import { ptnNinjaLink, readWay } from "../../mistak/src/lib/import/ways.ts";
import { MAX_LINK } from "../../mistak/src/lib/review/ptnNinja.ts";
import { reviewLink, type ReviewRun } from "../../mistak/src/lib/game/share.ts";
import { EARLIER_REVIEWED, earlierReview, fileInput, loadReviewFile, type ReviewFileInput } from "./review-file.ts";
import { blockStorage, expectFaultReview, expectNothingKept, expectReported, expectTabReview, faultWrites,
         fillStorage } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor } from "./posthog.ts";
import { MISTAK, MISTAK_LOCK, MISTAK_REVIEW, NO_MISTAK, TEST_GAME, THREE_MOVES, atMistak, choose,
         expectNoSearch, keepEngineOff, longMistakReview, moveList, openMistakReview, readMistakReview,
         reviewTab, savedExport } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

/** The moves in the move list, the variations' too (a variation's move has no class `mv`). */
const listed = (page: Page) => page.locator(".movelist [data-path]");
/** The clipboard's text. Windows' clipboard gives each line end back as CR LF. */
const clipboard = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
/** The line under the review's links that says what a long game's link to PTN Ninja leaves out. */
const leftOut = (page: Page) => page.getByText(/the PTN Ninja link leaves out the engine's evaluations/);
/** The review's link to the game on playtak, and the line under the links that says when it shows the moves. */
const toPlaytak = (page: Page) => page.getByRole("link", { name: "View this game on playtak.com" });
const afterTheEnd = (page: Page) =>
  page.getByText("playtak.com shows the moves of a game only after the game ends.", { exact: true });
/** A pattern of the text `text`, as it is. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
/** A file that a test makes, from its text. */
const asFile = (name: string, text: string) => ({ name, mimeType: "application/json", buffer: Buffer.from(text) });
/** The stored review as a review by an earlier engine with an older mark, which names no search. earlierReview leaves
 *  a file's own search when it names none, and the stored review names Mistak's: so it goes here. */
function olderReview() {
  const file = earlierReview(MISTAK_REVIEW, { named: false }) as Exclude<ReviewFileInput, string>;
  const review = JSON.parse(file.buffer.toString("utf8"));
  delete review.review.search;
  return { ...file, buffer: Buffer.from(JSON.stringify(review)) };
}
/** The stored review with the record `record`, as a file. */
const withRecord = (record: string) => asFile("changed-review.json", JSON.stringify({ ...readMistakReview(), record }));
/** The page's notice for withRecord's illegal move: the rules' reason, as for a pasted record. */
const ILLEGAL = "Mistak could not load this file: Mistak cannot review this game: the rules refuse move 2. a1: a1 is "
  + "not empty.";

/** Records of the test game's first move and first three moves, with the players Ann and Bo, for a shared review. */
const TAGS = '[Player1 "Ann"]\n[Player2 "Bo"]\n[Size "5"]\n[Komi "2"]\n\n';
const ONE_MOVE = `${TAGS}1. a1 *\n`, THREE = `${TAGS}1. a1 e5\n2. c3 *\n`;
/** A shared review's link (its path) of the game `record` as its sender ran it (`run`). With `variation`, one variation
 *  of the sender's: the game's second move in place of its first. The link does not check it, and the intro counts it. */
const shareLink = (record: string, run: ReviewRun, variation = false) => {
  const game = parseRecord(record);
  return reviewLink("", game, variation ? [keptNode(game.moves[1], 0)] : [], run);
};
/** A review that ran with a CPU module and a network that Mistak does not have. */
const UNKNOWN_RUN: ReviewRun = { module: "0".repeat(64), model: "0".repeat(64), visits: 1024 };
/** A shared review's intro: the paragraph on how the review works, the same on every site. */
const HOW_IT_WORKS = "The link carries the game, not the engine's work. Your browser reviews the game again, as it "
  + "does a game that you import. The review shows each result when the engine finds it. With the sender's engine, "
  + "network and depth, your review is the same as the sender's: the same quality labels, lines and accuracy. A GPU "
  + "computes the network a little differently, so on a GPU a close call can rarely give another result.";
/** A shared review's intro for the site's own engine and one of its networks: the game keeps them. Each break in the
 *  template's lines gives white space, which a pattern does not collapse. */
const KEPT = new RegExp("^The sender's review: .+, at\\s+Standard \\(1,024 visits a position\\)\\.\\s+The game keeps "
  + "them for its review\\. Other games review as before\\.\\s*$");
/** The paragraphs of a shared review's intro, once its heading shows. */
async function intro(page: Page) {
  const heading = page.getByRole("heading", { name: "A shared review" });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  return heading.locator("xpath=..").locator("p");
}
/** Mistak's engine files, which the mark of the removal of earlier results names after a removal (cache.ts). */
const ENGINE_FILES = engineFiles(MISTAK_LOCK);

/** Runs the removal of earlier results (Hedge School's design 20) in another tab of the browser of `page`: the
 *  removal's mark cleared, as a change of what the games need clears it, then a start of the site, until the mark
 *  names the site's engine files again. A start runs the removal once the page is idle, so a test cannot tell when
 *  the page's own start runs it: before a file's load or after it. */
async function removeEarlierResults(page: Page) {
  const other = await page.context().newPage();
  await other.addInitScript(mark => localStorage.removeItem(mark), EARLIER_MARK);
  await other.goto(atMistak("/about"));
  await expect.poll(() => other.evaluate(mark => localStorage.getItem(mark), EARLIER_MARK), { timeout: 60_000 })
    .toBe(ENGINE_FILES);
  await other.close();
}

test("the stored review's record is the test game's PTN file", () => {
  const ptn = readFileSync(TEST_GAME, "utf8").replace(/\r\n/g, "\n");
  expect(readMistakReview().record, `${MISTAK_REVIEW} and ${TEST_GAME}`).toBe(ptn);
});

test.describe("Mistak's review", () => {
  test.beforeEach(async ({ context }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("a variation played stays, goes into the review file, and the file opens elsewhere with no search", async ({ page, browser }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    // The file's variation: the game's 14th move, Black's, as Cb1, then c4, by the names that the move list gives them,
    // each with its move number. The game's own moves hold neither.
    const variation = (name: RegExp, on = page) => on.locator(".movelist").getByRole("button", { name });
    /** The player's variation below: a flat on e1 as the game's first move, which the game's own moves do not hold. */
    const played = /^1\. e1( |$)/;
    await expect(variation(/^7\.\.\. Cb1$/)).toHaveCount(1);
    await expect(variation(/^8\. c4( |$)/)).toHaveCount(1);
    const fromFile = await listed(page).count();
    // A variation of the player's: at the start, a flat on e1 in place of the game's a1
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await page.keyboard.press("Home");
    await page.getByRole("gridcell", { name: "e1: empty" }).click();
    await expect(listed(page)).toHaveCount(fromFile + 1);
    await expect(variation(played)).toHaveCount(1);
    await page.reload();
    await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
    await expect(listed(page), "the variation stays after a new load").toHaveCount(fromFile + 1);
    await expectNoSearch(page);
    // The review file: Mistak's format, the game's record and mark, the stored results, and both variations
    const stored = readMistakReview();
    const exported = await savedExport(page, /^Review file/);
    expect(exported.name).toMatch(/^mistak-.*\.json$/);
    const file = JSON.parse(exported.text);
    expect(file.format).toBe("mistak-review");
    expect(file.record).toBe(stored.record);
    expect(file.review).toMatchObject({ search: stored.review.search, network: stored.review.network,
                                         visits: stored.review.visits });
    expect(file.analyses.length).toBe(stored.analyses.length);
    expect(JSON.stringify(file.branches)).not.toBe(JSON.stringify(stored.branches));
    // In a new browser, the file opens its review at once, with the two variations
    const other = await browser.newPage();
    await openMistakReview(other, asFile("review.json", exported.text));
    await expect(listed(other)).toHaveCount(fromFile + 1);
    await expect(variation(played, other), "the player's variation, from the file").toHaveCount(1);
    await expectNoSearch(other);
    await other.close();
  });

  test("the annotated record from the review and from the store is one text, which Mistak reads back", async ({ page }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    const fromReview = await savedExport(page, /^Annotated record as a file/);
    await choose(page, /^Copy the annotated record/);
    await expect(page.getByText("Annotated record copied", { exact: true })).toBeVisible();
    expect(await clipboard(page)).toBe(fromReview.text);
    const { record, review } = readMistakReview(), text = fromReview.text;
    // The note names the network, and no annotator's tag stands there
    expect(text).toMatch(new RegExp(
      `\\{\\*Reviewed by Mistak with .+ \\(the network ${literal(review.network)}\\), at least ${review.visits} visits a position\\.\\}`));
    expect(text).not.toContain("[Annotator");
    // The file's variation, from Black's ply 14: PTN Ninja's branch, whose name starts at move 7's second ply
    expect(text).toMatch(/\n\{7b1\}\n7\. -- Cb1\b/);
    expect(parseRecord(text).moves).toEqual(parseRecord(record).moves);
    // The link to PTN Ninja: the same text, at the start and then at the game's third ply
    const link = page.getByRole("link", { name: "Open in PTN Ninja" });
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Home");
    await expect(link).toHaveAttribute("href", ptnNinjaLink(text, { ply: 0, branch: "" }));
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    await expect(link).toHaveAttribute("href", ptnNinjaLink(text, { ply: 3, branch: "" }));
    await expect(leftOut(page)).toHaveCount(0);
    await expectNoSearch(page);
    await reviewTab(page);
    expect((await savedExport(page, /^Annotated record as a file/)).text).toBe(text);
    await expectNoSearch(page);
  });

  // The Privacy page says what the link holds: the game, the review's notes and the player's lines, in a long link too
  test("a long game's link to PTN Ninja leaves out the engine's notes, and a line says so", async ({ page }) => {
    test.setTimeout(240_000);
    await openMistakReview(page, longMistakReview());
    await expect(leftOut(page)).toHaveText("This game is long, so the PTN Ninja link leaves out the engine's "
      + "evaluations. The annotated record in Export has them.");
    const { text } = await savedExport(page, /^Annotated record as a file/);
    expect(text).toContain("{name:");
    expect(ptnNinjaLink(text, { ply: 0, branch: "" }).length).toBeGreaterThan(MAX_LINK);
    const href = (await page.getByRole("link", { name: "Open in PTN Ninja" }).getAttribute("href"))!;
    expect(href.length).toBeLessThanOrEqual(MAX_LINK);
    const way = readWay(href), record = "record" in way ? way.record : "";
    expect(record.replace(/\s+/g, " ")).toBe(text.replace(/\{name:[^}]*\}/g, "").replace(/\s+/g, " "));
    expect(record).not.toContain("{name:");
    expect(record).toMatch(/\{\*Reviewed by Mistak with /);
    expect(record).toContain("b2 was best");
    expect(record).toMatch(/\n\{5w1\}\n5\. b2\b/);
    // The game has playtak's number and no result: at a phone's width, the two lines are whole, one under the other
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(async () => {
      const lines = await Promise.all([afterTheEnd(page), leftOut(page)].map(async line => ({
        box: (await line.boundingBox({ timeout: 5_000 }))!,
        cut: await line.evaluate(p => p.scrollWidth > p.clientWidth || p.scrollHeight > p.clientHeight, undefined,
                                 { timeout: 5_000 }),
      })));
      for (const { box, cut } of lines) {
        expect(cut).toBe(false);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
      }
      expect(lines[0].box.y + lines[0].box.height).toBeLessThanOrEqual(lines[1].box.y);
    }).toPass({ timeout: 30_000 });
    await expectNoSearch(page);
  });

  for (const [name, result, notes] of [["in progress", "*", 1], ["that ended", "1-0", 0]] as const) {
    test(`a game ${name}: the link to playtak has ${notes ? "a" : "no"} line on its moves`, async ({ page }) => {
      test.setTimeout(240_000);
      const { record } = readMistakReview();
      const numbered = record.replace('[Result "*"]', `[Result "${result}"]\n[PlayTakID "123"]`)
        .replace(/\*\s*$/, `${result}\n`);
      expect(parseRecord(numbered)).toMatchObject({ result, tags: { PlayTakID: "123" } });
      await openMistakReview(page, withRecord(numbered));
      await expect(toPlaytak(page)).toHaveAttribute("href", "https://playtak.com/games/123/playtakviewer");
      await expect(afterTheEnd(page)).toHaveCount(notes);
      await expect(leftOut(page)).toHaveCount(0);
      await expectNoSearch(page);
    });
  }

  // The mark that names its search also runs the removal of earlier results. An older mark names no search: its review
  // is older than the marks' search field.
  for (const named of [true, false]) {
    test(`a review by an earlier engine, with ${named ? "a mark that names its search" : "an older mark"}, opens as it was, with the move list of its review`, async ({ page, browser }) => {
      test.setTimeout(240_000);
      const reviewed = await browser.newPage();
      await openMistakReview(reviewed);
      const expected = await moveList(reviewed);
      await reviewed.close();
      await openMistakReview(page, named ? earlierReview(MISTAK_REVIEW) : olderReview());
      await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible();
      expect.soft(await moveList(page), "the snapshot as the file opens it").toEqual(expected);
      await expect(page.getByRole("button", { name: "Review again" })).toBeVisible();
      await expectNoSearch(page);
      if (!named) return;
      // The removal of earlier results keeps the results that the snapshot reads: a new load opens the same snapshot
      await removeEarlierResults(page);
      await page.reload();
      await expect(page.getByText(EARLIER_REVIEWED)).toBeVisible({ timeout: 120_000 });
      expect(await moveList(page), "the snapshot after the removal of earlier results").toEqual(expected);
      await expectNoSearch(page);
    });
  }

  test("a review file of an earlier engine, loaded after the site's review of the game, keeps the site's review", async ({ page }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    await openMistakReview(page, earlierReview(MISTAK_REVIEW));
    await expect(page.getByText(/^Review done/)).toBeVisible();
    await expect(page.getByText(EARLIER_REVIEWED)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Review again" })).toHaveCount(0);
    await expectNoSearch(page);
  });

  test("the review's link is copied, with its length in the note, and opens the shared review's intro", async ({ page, browser }) => {
    test.setTimeout(240_000);
    await openMistakReview(page);
    await choose(page, /^Copy a link to share the review/);
    await expect(page.getByRole("status").filter({ hasText: /^Link copied/ })).toBeVisible();
    const link = await clipboard(page);
    expect(link).toMatch(new RegExp(`^${literal(new URL(MISTAK!).origin)}/review#packed=[\\w-]+`));
    await expect(page.getByText(shareNote(link.length), { exact: true })).toBeVisible();
    // The intro names the players (the tags Player1 and Player2), the game's length and the variation's
    const other = await browser.newPage();
    await keepEngineOff(other);
    await other.goto(link);
    const heading = other.getByRole("heading", { name: "A shared review" });
    await expect(heading).toBeVisible({ timeout: 60_000 });
    await expect(heading.locator("xpath=..").locator("p").first())
      .toHaveText("Alice against Bob, 15 moves, with 2 moves in the sender's variations.");
    await expect(other.getByRole("button", { name: "Review it" })).toBeVisible();
    await other.close();
  });

  // The intro's other branches, as exports.spec.ts checks them on the other sites: the game's length in Tak's word for a
  // move, the singular for one, and the rest word for word. The sender's network and engine are ones that Mistak does
  // not have, so the intro says that the labels can differ.
  for (const [record, length] of [[ONE_MOVE, "1 move"], [THREE, "3 moves"]] as const) {
    test(`a shared review's intro says what the link holds, in Mistak's words: ${length}`, async ({ page }) => {
      await keepEngineOff(page);
      await page.goto(atMistak(shareLink(record, UNKNOWN_RUN)));
      await expect(await intro(page)).toHaveText([
        `Ann against Bo, ${length}.`,
        HOW_IT_WORKS,
        "The sender's review: a network that this site no longer has, at Standard (1,024 visits a position). The "
          + "review uses your network, so its quality labels can differ. This site's engine changed after the sender "
          + "made the link, so some quality labels can differ.",
      ]);
      await expect(page.getByRole("button", { name: "Review it" })).toBeVisible();
    });
  }

  test("a shared review's intro with Mistak's engine and network, and one variation", async ({ page }) => {
    await keepEngineOff(page);
    const manifest: Manifest = await page.request.get(atMistak("/engine/manifest.json")).then(r => r.json());
    const model = manifest.artifacts.find(a => a.kind === "model")!;
    const run = { module: moduleOf(manifest)!.sha256, model: model.sha256, visits: 1024 };
    await page.goto(atMistak(shareLink(THREE, run, true)));
    await expect(await intro(page)).toHaveText([
      "Ann against Bo, 3 moves, with 1 move in the sender's variations.",
      HOW_IT_WORKS,
      KEPT,
    ]);
  });
});

// A file's game comes in as a pasted record does (Mistak's game/import.ts), as review-file.spec.ts checks on Hedge
// School: the engine's rules check its moves, and a browser that cannot keep games says so in the paste's words.
test.describe("Mistak's review file, as a pasted record", () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await keepEngineOff(page);
  });

  test("a review file with an illegal move: the page says why, as for a pasted record, and keeps nothing", async ({ page }) => {
    await page.goto(atMistak("/review"));
    // The third move places a flat on a1, where the first placed one
    await loadReviewFile(page, withRecord(`${TAGS}1. a1 e5\n2. a1 *\n`));
    await expect(page.getByRole("alert")).toHaveText(ILLEGAL, { timeout: 60_000 });
    await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    // No game, no variations and no results
    await expectNothingKept(page);
  });

  test("a review file in a browser that cannot keep games: its review opens with its labels, which this tab alone holds", async ({ page }) => {
    // Blocked site data: the browser opens no database. The engine's check, in its worker, passes before the store refuses.
    await blockStorage(page);
    await page.goto(atMistak("/review"));
    await loadReviewFile(page, MISTAK_REVIEW);
    await expectTabReview(page, "blocked");
    await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
  });

  test("a review file in a browser whose storage for the site is full: its review opens with its labels, in this tab",
       async ({ page }) => {
    await page.goto(atMistak("/review"));
    await fillStorage(page);
    await loadReviewFile(page, MISTAK_REVIEW);
    await expectTabReview(page, "full");
    await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 }); // the file's results, from the tab
  });

  test.describe("a fault of the store", () => {
    lookLikeAVisitor();
    test("a review file: the fault as before, then its review opens with its results and the fault's line, in this tab",
         async ({ page, context }) => {
      const sent = await answerPostHog(context);
      await keepBeacons(context);
      await faultWrites(page); // each write fails for another reason than space: the tab holds the game
      await page.goto(atMistak("/review"));
      await loadReviewFile(page, MISTAK_REVIEW);
      await expectFaultReview(page);
      // The file's results, from the tab
      await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 120_000 });
      await expectReported(page, sent, "load_failed", "rejected");
    });
  });
});

test.describe("Mistak's Analysis board", () => {
  test.beforeEach(async ({ page, context }) => {
    test.skip(!MISTAK, NO_MISTAK);
    await keepEngineOff(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  });

  test("its link and its annotated record copied, and its analysis file saved, which the Review tab opens on the board", async ({ page }) => {
    await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: THREE_MOVES })}`));
    await expect(page.getByRole("button", { name: "Export" }).first()).toBeEnabled({ timeout: 120_000 });
    // The board's game can still be on its way: until then an export makes nothing
    await expect(async () => {
      await choose(page, /^Copy a link to share the analysis/);
      expect(await clipboard(page)).toMatch(new RegExp(`^${literal(new URL(MISTAK!).origin)}/analysis#packed=[\\w-]+`));
    }).toPass({ timeout: 60_000 });
    await expect(page.getByText("Link copied", { exact: true })).toBeVisible();
    await choose(page, /^Copy the annotated record/);
    await expect(page.getByText("Annotated record copied", { exact: true })).toBeVisible();
    const record = await clipboard(page);
    expect(record.replace(/\s+/g, " ")).toMatch(/\{\*Mistak's Analysis board, with .+ \(the network [\w-]+\)\.\}/);
    expect(parseRecord(record).moves).toEqual(parseRecord(THREE_MOVES).moves);
    expect((await savedExport(page, /^Annotated record as a file/)).text).toBe(record);
    const file = await savedExport(page, /^Analysis file/);
    expect(file.name).toMatch(/^mistak-analysis-\d{8}-\d{4}\.json$/);
    expect(JSON.parse(file.text)).toMatchObject({ format: "mistak-analysis", board: { main: expect.any(Array) } });
    expect(JSON.parse(file.text).board.main).toHaveLength(3);
    // The Review tab takes the analysis file, and opens it on the Analysis board
    await page.goto(atMistak("/review"));
    await fileInput(page).and(page.locator("[data-ready]")).setInputFiles(asFile(file.name, file.text));
    await page.waitForURL(/\/analysis#/, { timeout: 60_000 });
    // The board keeps one analysis: the one that this test left there gives way to the file's
    await page.getByRole("dialog").getByRole("button", { name: "Replace it" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(listed(page)).toHaveCount(3, { timeout: 60_000 });
  });

  test("it refuses a review file, and says where it loads", async ({ page }) => {
    await page.goto(atMistak("/analysis"));
    await page.getByRole("button", { name: "New", exact: true }).click({ timeout: 120_000 });
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: /Load an analysis file/ }).click();
    await (await chooser).setFiles(asFile("review.json", JSON.stringify({ format: "mistak-review" })));
    await expect(page.getByRole("alert"))
      .toHaveText("The Analysis board cannot load this file: this is a review file: load it in the Review tab.");
  });
});
