// One window size gives one layout of a practice game (design 24, item 5; packages/review/src/PlayerCard.svelte,
// stripRoom). one-layout.ts says how two could fit. Hedge School's square board could have two: its height and its width go
// together. Cyanotype's and Mistak's board fills the width that the side column leaves, so the row has one width at one
// window size. The review's cases: review-one-layout.spec.ts.
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { expectNumbersInCards } from "./card-numbers.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, testRecord } from "./cyanotype-review.ts";
import { answeredAndOff, keepAll, keepBefore } from "./keep-before.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { practiceGameOn } from "./mistak-practice.ts";
import { expectFitForShape, expectOneLayout, layoutAt, type RowPage } from "./one-layout.ts";
import { practiceBot } from "./practice-bot.ts";
import { PRACTICE_DISPLAY_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY, PRACTICE_DISPLAY_KEY as CYANOTYPE_DISPLAY_KEY,
         PRACTICE_GAME_KEY as CYANOTYPE_GAME_KEY } from "../../cyanotype/src/lib/site.ts";
import { PRACTICE_DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";

const PRACTICE: RowPage = { main: 'main:has([data-player-card])', board: "[data-strip] + div > :last-child" };

/** Opens Hedge School's Practice in a game in progress of `edges` edges, the bot's bar as `form`. */
async function hedgeSchoolGame(page: Page, form: "bar" | "gauge", edges = 20) {
  const { network } = await practiceBot(page, test.info().project.use.baseURL!);
  const { record } = JSON.parse(readFileSync("tests/fixtures/hedgefund-review.json", "utf8")) as { record: string };
  const moves = record.replace(/\[[^\]]*\]/g, "").split(/\s+/).filter(t => /^[A-T]\d+-[A-T]\d+$/.test(t)).slice(0, edges);
  await answeredAndOff(page.context());
  await keepBefore(page, PRACTICE_DISPLAY_KEY, { bar: true, area: false, form });
  await keepBefore(page, PRACTICE_GAME_KEY, { version: 1, bot: { network, visits: 1, variety: "low" }, human: 0, name: "",
                                             seed: 1, moves, builds: [], started: new Date().toISOString() });
  await page.goto("/practice");
  await page.locator(PRACTICE.main).waitFor({ timeout: 120_000 });
}

const HEIGHTS = Array.from({ length: 25 }, (_, k) => 440 + 10 * k); // each band, in Windows' font and in Linux's
for (const form of ["bar", "gauge"] as const)
  test(`Hedge School's Practice has one layout at one window size, with the ${form}`, async ({ page }) => {
    await hedgeSchoolGame(page, form);
    const steps = await expectOneLayout(page, PRACTICE, 1300, HEIGHTS);
    expect(steps, "the heights where the row's lines change").toHaveLength(1);
  });

// After 80 edges each score has four digits.
test("Hedge School's Practice at 320 pixels: a score of four digits stays in its card", async ({ page }) => {
  await hedgeSchoolGame(page, "bar", 80);
  await expectNumbersInCards(page, /Score\s*\d,\d{3}.*Area\s*\d{3}/);
});

// The test game's whole record but its last two moves: each player has points in the thousands.
test("Cyanotype's Practice at 320 pixels: points of four digits stay in their card", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  const { network } = await practiceBot(page, CYANOTYPE!);
  const moves = parseRecord(testRecord(Infinity)).moves.slice(0, -2);
  await declineGames(page.context());
  await keepAll(page, {
    [CYANOTYPE_ENGINE_KEY]: { on: false, gpu: "off" }, [CYANOTYPE_DISPLAY_KEY]: { bar: true, area: false, form: "bar" },
    [CYANOTYPE_GAME_KEY]: { version: 1, bot: { network, visits: 1, variety: "low" }, human: 0, name: "", seed: 1, moves,
                            builds: [], started: new Date().toISOString() } });
  await page.goto(new URL("/practice", CYANOTYPE).href);
  await expectNumbersInCards(page, /\d,\d{3}\s*points.*\d\s*stars/);
});

// Each player has ten flats, in a checkerboard that makes no road, and Black's card holds a komi with a half.
const squares = Array.from({ length: 25 }, (_, i) => `${"abcde"[i % 5]}${Math.floor(i / 5) + 1}`);
const [whites, blacks] = [0, 1].map(colour => squares.filter((_, i) => i % 2 === colour)); // 5 squares a row
const TEN_FLATS = Array.from({ length: 10 }, (_, k) => k ? [whites[k], blacks[k]] : [blacks[0], whites[0]]).flat();
test("Mistak's Practice at 320 pixels: two digits of flats with a komi stay in their card", async ({ page }) => {
  await declineMistakGames(page.context());
  await keepBefore(page, MISTAK_DISPLAY_KEY, { bar: true, form: "bar" });
  await practiceGameOn(page, { moves: TEN_FLATS, komi: 2.5 });
  await expect(page.locator("[data-komi]").filter({ visible: true })).toHaveText("+2½");
  await expectNumbersInCards(page, /10\s*flats/);
});

// The scores change at each turn of the game.
test("Practice's row is fitted again for a text of another shape, and not for other digits", async ({ page }) => {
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
