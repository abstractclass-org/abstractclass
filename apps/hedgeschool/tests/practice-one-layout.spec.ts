// One window size gives one layout of a practice game (design 24, item 5; packages/practice/src/PracticeFrame.svelte,
// --strip). one-layout.ts says how two could fit. Hedge School's square board could have two: its height and its width go
// together. Cyanotype's and Mistak's board fills the width that the side column leaves, so the row has one width at one
// window size. The review's cases: review-one-layout.spec.ts.
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { answeredAndOff, keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { practiceGameOn } from "./mistak-practice.ts";
import { expectFitForShape, expectOneLayout, layoutAt, type RowPage } from "./one-layout.ts";
import { practiceBot } from "./practice-bot.ts";
import { PRACTICE_DISPLAY_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";

const PRACTICE: RowPage = { main: 'main:has([data-player-card])', board: '[class*="@container/"] + div > :last-child' };
const cards = (page: Page) => expect(page.locator("[data-player-card]").first()).toBeVisible({ timeout: 120_000 });

/** Opens Hedge School's Practice in a game in progress of 20 edges, the bot's bar as `form`. */
async function hedgeSchoolGame(page: Page, form: "bar" | "gauge") {
  const { network } = await practiceBot(page, test.info().project.use.baseURL!);
  const { record } = JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8")) as { record: string };
  const moves = record.replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(t => /^[A-T]\d+-[A-T]\d+$/.test(t)).slice(0, 20);
  await answeredAndOff(page.context());
  await keepBefore(page, PRACTICE_DISPLAY_KEY, { bar: true, area: false, form });
  await keepBefore(page, PRACTICE_GAME_KEY, { version: 1, bot: { network, visits: 1, variety: "low" }, human: 0, name: "",
                                             seed: 1, moves, builds: [], started: new Date().toISOString() });
  await page.goto("/practice");
  await cards(page);
}

const HEIGHTS = Array.from({ length: 25 }, (_, k) => 440 + 10 * k); // each band, in Windows' font and in Linux's
for (const form of ["bar", "gauge"] as const)
  test(`Hedge School's Practice has one layout at one window size, with the ${form}`, async ({ page }) => {
    await hedgeSchoolGame(page, form);
    const steps = await expectOneLayout(page, PRACTICE, 1300, HEIGHTS, () => cards(page));
    expect(steps, "the heights where the row's lines change").toHaveLength(1);
  });

// The scores change at each turn of the game.
test("Practice's row is fitted again for a text of another shape, and not for other digits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await hedgeSchoolGame(page, "bar");
  await expectFitForShape(page, PRACTICE);
});

// Tak's reserve breaks at more widths than the styles know (fitStrip). A board that fills the window's height changes its
// column at each new room, so Practice's fit does not watch the column.
test("Mistak's Practice gives its row more room with no error on the page", async ({ page }) => {
  await declineMistakGames(page.context());
  await practiceGameOn(page);
  await layoutAt(page, PRACTICE, 1000, 660);
  await page.evaluate(() => {
    const errors: string[] = (window as { rowErrors?: string[] }).rowErrors = [];
    addEventListener("error", e => errors.push(e.message));
  });
  const rows = new Set<number>(), widths = Array.from({ length: 15 }, (_, k) => 960 - 10 * k); // two columns
  for (const width of [...widths, ...widths.toReversed()]) rows.add((await layoutAt(page, PRACTICE, width, 660)).row);
  expect(rows.size, "the row's heights over the widths").toBeGreaterThan(1);
  expect(await page.evaluate(() => (window as { rowErrors?: string[] }).rowErrors), "the page's errors").toEqual([]);
});
