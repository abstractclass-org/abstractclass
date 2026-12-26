// The notice of a komi past the range that the game's network learned (design 24, item 15; Cyanotype's design 33, "The
// komi"): a record with a komi past ±3,000 points opens its review with the notice at the top of the side panel, and
// one inside the range (at its end, 3,000) opens with none. The notice cuts no text, and the candidates table's columns
// stand where they stand without it. The Analysis board shows the same notice. The reviews are the layout test's game
// (Hedge School's) and Cyanotype's stored review, each at a komi: the record's Komi tag, and each stored result's key
// with the komi (cache.ts, keyMoves), so that the review reads its results with the engine off. Beside
// komi-limit.spec.ts, which covers the record's limit (the engine's cap). Cyanotype's cases run when CYANOTYPE_BASE_URL
// gives its running preview. Run:
// npm run test:layout -- tests/trained-komi.spec.ts --project=chromium, with BASE_URL (and CYANOTYPE_BASE_URL).
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { MAP_PREFIX, analysisKey, keyMoves, readAnalysisKey } from "../../../packages/analysis/src/cache.ts";
import { boardOfLine } from "../../../packages/analysis/src/kept.ts";
import { boardLink } from "../src/lib/game/board.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";
import { keepBefore } from "./keep-before.ts";
import { tableBox, toMove } from "./move-header.ts";
import { FIXTURE, fits, openReview } from "./win-review.ts";
import type { ReviewFileInput } from "./review-file.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";

/** The notice at a komi of 5,000, past the range of both games' networks. `unit`: Cyanotype's words name points, and
 *  Hedge School's have the numbers alone. */
const past = (unit: "" | " points") => `This game has a komi of 5,000${unit}. The engine learned komi only from -3,000 to ` +
  `3,000${unit}. At this komi, the engine's numbers can be very incorrect.`;
const notice = (page: Page) => page.locator("[data-komi-notice]");

/** The review file at `path` at `komi`: its record's Komi tag, and each result's key with the komi. */
function atKomi(path: string, komi: number): ReviewFileInput {
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.record = file.record.replace("\n\n", `\n[Komi "${komi}"]\n\n`);
  file.analyses = file.analyses.map(([key, value]: [string, unknown]) => {
    const r = readAnalysisKey(key), moves = keyMoves(null, r.moves ? r.moves.split(" ") : [], komi);
    return [(r.map ? MAP_PREFIX : "") + analysisKey(r.search, r.model, moves, r.visits, r.shape), value];
  });
  return { name: `komi-${komi}-review.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}

/** The left and right edges of each of the candidates table's columns, in pixels from the window's left. */
const columnEdges = (page: Page) => tableBox(page).locator("thead th").evaluateAll(cells => cells.map(c => {
  const r = c.getBoundingClientRect();
  return [Math.round(r.left * 10) / 10, Math.round(r.right * 10) / 10];
}));

/** Whether the notice cuts its text: higher than its box, or past its column's right edge. Its width: fits. */
const noticeCut = (page: Page) => notice(page).evaluate(el => el.scrollHeight > el.clientHeight ||
  el.getBoundingClientRect().right > el.parentElement!.getBoundingClientRect().right);

/** Checks the review on screen at the 11th move (`moveWords`: the side panel's words for it): the notice past the
 *  range (`text`) or none (null), the table drawn. Gives the table's column edges. */
async function checkReview(page: Page, text: string | null, moveWords: string): Promise<number[][]> {
  await toMove(page, 10);
  await expect(page.locator("section.side")).toContainText(moveWords);
  // In one column (a phone) the table is in the panel's Analysis tab, and the Report tab opens first
  const tab = page.getByRole("tab", { name: "Analysis" });
  if (await tab.isVisible()) await tab.click();
  // The stored review, found at the record's komi. With the engine off, a review that the page does not find says
  // "Engine off. The review is paused.", and its table's one row says "Not analyzed yet."
  await expect(page.getByText(/^Review done/)).toBeVisible({ timeout: 30_000 });
  await expect(tableBox(page).locator("tbody tr").filter({ hasText: "%" }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready); // the measurements in the page's own fonts
  if (text !== null) {
    await expect(notice(page)).toHaveText(text);
    await expect(notice(page)).toBeVisible();
    expect(await fits(notice(page))).toBe(true);
    expect(await noticeCut(page)).toBe(false);
  } else await expect(notice(page)).toHaveCount(0);
  return columnEdges(page);
}

/** Opens a site's review at komi 5,000 and then at 3,000 (`open`), checks each at the 11th move (`moveWords`), the
 *  first with the notice `text`, and checks that the table's columns stand where they stand without the notice. */
async function checkBothSides(page: Page, site: string, width: number, text: string, moveWords: string,
                              open: (komi: number) => Promise<void>) {
  await open(5000);
  const withNotice = await checkReview(page, text, moveWords);
  await open(3000);
  const without = await checkReview(page, null, moveWords);
  console.log(`${site}, ${width} px, the table's column edges: with the notice ${JSON.stringify(withNotice)}, ` +
              `without ${JSON.stringify(without)}`);
  expect(withNotice).toEqual(without);
}

/** Opens the Analysis board of `link` at komi 5,000, with the notice `text`, then at 3,000, with none: the board of the link
 *  takes the place of the board that the browser keeps (the 5,000 one). */
async function checkBoard(page: Page, width: number, text: string, link: (komi: number) => string) {
  await page.setViewportSize({ width, height: width > 600 ? 952 : 844 });
  await page.goto(link(5000));
  await expect(notice(page)).toHaveText(text, { timeout: 60_000 });
  await expect(notice(page)).toBeVisible();
  expect(await fits(notice(page))).toBe(true);
  expect(await noticeCut(page)).toBe(false);
  await page.goto("about:blank");
  await page.goto(link(3000));
  await page.getByRole("dialog", { name: "Replace your analysis?" }).getByRole("button", { name: "Replace it" })
    .click({ timeout: 90_000 });
  await expect(page.locator("button.mv[data-path]")).toHaveCount(1, { timeout: 60_000 });
  await expect(notice(page)).toHaveCount(0);
}

for (const width of [1280, 390]) {
  test(`at ${width} px, an Enclosure record at komi 5,000 opens its review with the notice, one at 3,000 with none, ` +
       "and the table's columns stand where they stand", async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await checkBothSides(page, "Hedge School", width, past(""), "Edge 11 of ",
                         komi => openReview(page, atKomi(FIXTURE, komi), width));
  });

  test(`at ${width} px, a Blueprints record at komi 5,000 opens its review with the notice, one at 3,000 with none, ` +
       "and the table's columns stand where they stand", async ({ page, context }) => {
    test.setTimeout(5 * 60_000);
    const skipped = await noReview(page);
    test.skip(!!skipped, skipped);
    await declineGames(context);
    await page.setViewportSize({ width, height: width > 600 ? 952 : 844 });
    await checkBothSides(page, "Cyanotype", width, past(" points"), "Move 11 of ",
                         komi => reviewStoredFile(page, atKomi(STORED, komi)));
  });

  test(`at ${width} px, Hedge School's Analysis board at komi 5,000 shows the notice, and at 3,000 none`,
       async ({ page }) => {
    await keepBefore(page, CONSENT_KEY, { games: "denied" });
    await keepBefore(page, ENGINE_KEY, { on: false });
    await checkBoard(page, width, past(""), komi => boardLink("", boardOfLine(["D10-G10"], undefined, komi), 0));
  });

  test(`at ${width} px, Cyanotype's Analysis board at komi 5,000 shows the notice, and at 3,000 none`,
       async ({ page, context }) => {
    test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    await declineGames(context);
    const record = (komi: number) => `[Komi "${komi}"]\n\n1. 1:-1,1>2:0,-1 *`;
    await checkBoard(page, width, past(" points"),
                     komi => new URL(`/analysis#${new URLSearchParams({ record: record(komi) })}`, CYANOTYPE).href);
  });
}
