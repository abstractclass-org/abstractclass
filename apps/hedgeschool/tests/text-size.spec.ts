// A larger text size in the browser's settings: the body's text grows with it (packages/site/src/site.css), as the
// sizes in rem do, and the players' cards above the board hold their numbers, on the three sites. The cards' widths are
// in rem and in the font's digits (packages/review/src/PlayerCard.svelte), and Mistak's rule for a smaller reserve is
// too (its app.css): a body of a fixed size pulled the two apart, and "0 capstones" left its card at 20 pixels
// (abscls-241j5). Each text's width follows the font: on Windows, run the cases with HS_TEST_FONTS too (page-log.ts).
import { expect, test, type Page } from "./page-log.ts";
import { readFileSync } from "node:fs";
import { readCards } from "./card-numbers.ts";
import { CYANOTYPE, noReview, reviewStoredFile, testRecord, wholeReview } from "./cyanotype-review.ts";
import { keepAll } from "./keep-before.ts";
import { practiceGameOn } from "./mistak-practice.ts";
import { atMistak, MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { practiceBot } from "./practice-bot.ts";
import { openReviewFile } from "./review-file.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { PRACTICE_GAME_KEY } from "../src/lib/keys.ts";
import { parseRecord as parseCyanotypeRecord } from "../../cyanotype/src/lib/game/record.ts";
import { PRACTICE_GAME_KEY as CYANOTYPE_GAME_KEY } from "../../cyanotype/src/lib/site.ts";
import { DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";

/** The text size in pixels: Chrome's setting "Large". The browser's default is 16. */
const SIZE = 20;
// The browser's own setting, as a player gives it. A media query in rem reads it, and does not read the font size of
// the root, which a style on the page would set.
test.use({
  launchOptions: async ({}, use, { project }) => {
    const own = project.use.launchOptions;
    await use({ ...own, args: [...own?.args ?? [], `--blink-settings=defaultFontSize=${SIZE}`] });
  },
});

/** The windows' widths. Each case has the least of them from which its numbers fit, or its names are whole. */
const WIDTHS = [320, 340, 360, 400, 440, 480, 1280];

// Each site's narrowest window: at 320 pixels, two scores of four digits leave the bar no room in DejaVu Sans
const HEDGEFUND = "tests/fixtures/hedgefund-review.json";
for (const [site, from, skip, open, numbers] of [
  ["Hedge School", 360, () => "", (page: Page) => openReviewFile(page, HEDGEFUND, {
    engine: { on: false }, consent: { games: "denied" }, display: { win: "bar" } }), /Score\s*\d,\d{3}.*Area\s*\d{3}/],
  ["Cyanotype", 360, noReview, (page: Page) => reviewStoredFile(page, wholeReview(), { win: "bar" }),
    /\d,\d{3}\s*points.*\d\s*stars/],
  ["Mistak", 320, () => (MISTAK ? "" : NO_MISTAK), openMistakReview, /\d\s*capstones?\s*$/],
] as const) test(`the cards hold their numbers at a text size of ${SIZE} pixels on ${site}`, async ({ page }) => {
  const why = await skip(page);
  test.skip(!!why, why || "");
  await open(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("End"); // the widest numbers: thousands, and "0 capstones"
  const cards = page.locator("[data-player-card]").filter({ visible: true });
  await expect(cards).toHaveText([numbers, numbers], { timeout: 60_000 });
  const found: string[] = [], body = await page.evaluate(() => getComputedStyle(document.body).fontSize);
  if (body !== `${SIZE * 15 / 16}px`) found.push(`the body's text is ${body}`);
  for (const width of WIDTHS.filter(width => width >= from)) {
    await page.setViewportSize({ width, height: 900 });
    const { past } = await readCards(page);
    expect(past, `the cards at ${width} px`).toHaveLength(2);
    if (Math.max(...past) > 0) found.push(`${width} px: ${past.map(p => p.toFixed(1)).join(" and ")} pixels past the cards`);
  }
  expect(found).toEqual([]);
});

/** Of the names `short` on the page's cards: how many are seen, and each one that is cut, with what it lacks. */
const cutNames = (page: Page, short: string[]) => page.evaluate(async short => {
  await document.fonts.ready;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const names = [...document.querySelectorAll<HTMLElement>("[data-player-card] .truncate")]
    .filter(name => name.checkVisibility({ visibilityProperty: true }) && short.includes(name.textContent!));
  return { seen: names.length, cut: names.flatMap(name => {
    const text = document.createRange();
    text.selectNodeContents(name); // the whole text's width, which scrollWidth rounds: a cut of half a pixel cuts letters
    const lacks = text.getBoundingClientRect().width - name.getBoundingClientRect().width;
    return lacks > 0.05 || name.scrollWidth > name.clientWidth ? [`${name.textContent} by ${lacks.toFixed(1)}`] : [];
  }) };
}, short);

/** Opens Practice in a game in progress against the network of the site at `base`. */
async function practiceOn(page: Page, base: string, key: string, moves: unknown[]) {
  const { network } = await practiceBot(page, base);
  await keepAll(page, { [key]: { version: 1, bot: { network, visits: 1, variety: "low" }, human: 0, name: "", seed: 1, moves,
                                 builds: [], started: new Date().toISOString() } });
  await page.goto(new URL("/practice", base).href);
}
const hedgeSchoolMoves = () => parseRecord(JSON.parse(readFileSync(HEDGEFUND, "utf8")).record).moves.slice(0, 20);

// A short name is whole where the card is wide enough for it. The numbers can make the card wider than the share of the
// row that a name may ask for (PlayerCard.svelte), and the name then has that room too. A long name may be cut. Each
// name has the least window width where it has to be whole. Beside "White" or "Black", a name has less room, and in
// Linux's font, DejaVu Sans, less again. Each of these is the first of WIDTHS where the name fits. With the gauge at
// 340 pixels the room is tight: "Alice" has 1.5 pixels to spare in Segoe UI, and "Bob" 0.5 in DejaVu Sans. Both were
// whole there before the body's text grew. So a case that fails there after a change of one pixel is right: the name is
// then cut.
const LINUX_FONT = Boolean(process.env.HS_TEST_FONTS) || process.platform === "linux";
async function mistakReview(page: Page, win: "bar" | "gauge") {
  await keepAll(page, { [MISTAK_DISPLAY_KEY]: { win } });
  await openMistakReview(page);
  await page.keyboard.press("End");
}
const hedgeSchool = () => test.info().project.use.baseURL!;
for (const [where, noSite, open, least] of [
  ["Hedge School's Analysis board", "", (page: Page) => page.goto("/analysis"), { Blue: 320, Red: 320 }],
  ["Hedge School's Openings", "", (page: Page) => page.goto("/openings"), { Blue: 320, Red: 320 }],
  ["Hedge School's Practice", "", (page: Page) => practiceOn(page, hedgeSchool(), PRACTICE_GAME_KEY, hedgeSchoolMoves()),
    { You: 320 }],
  ["Cyanotype's Analysis board", CYANOTYPE ? "" : "no preview", (page: Page) => page.goto(new URL("/analysis", CYANOTYPE).href),
    { Blue: 320, Red: 320 }],
  ["Cyanotype's Practice", CYANOTYPE ? "" : "no preview", (page: Page) => practiceOn(page, CYANOTYPE!, CYANOTYPE_GAME_KEY,
    parseCyanotypeRecord(testRecord(Infinity)).moves.slice(0, 20)), { You: 320 }],
  ["Mistak's Analysis board", MISTAK ? "" : NO_MISTAK, (page: Page) => page.goto(atMistak("/analysis")), { White: 320, Black: 320 }],
  ["Mistak's Practice", MISTAK ? "" : NO_MISTAK, practiceGameOn, { You: 320 }],
  ["Mistak's review with the bar", MISTAK ? "" : NO_MISTAK, (page: Page) => mistakReview(page, "bar"),
    LINUX_FONT ? { Alice: 480, Bob: 440 } : { Alice: 440, Bob: 440 }],
  ["Mistak's review with the gauge", MISTAK ? "" : NO_MISTAK, (page: Page) => mistakReview(page, "gauge"),
    LINUX_FONT ? { Alice: 400, Bob: 340 } : { Alice: 340, Bob: 320 }],
] as [string, string, (page: Page) => Promise<unknown>, Record<string, number>][]) test(`the short names are whole at a text size of ${SIZE} pixels in ${where}`, async ({ page }) => {
  test.skip(!!noSite, noSite);
  await open(page);
  await expect(page.locator("[data-player-card]").filter({ visible: true })).toHaveCount(2, { timeout: 60_000 });
  const found: string[] = [];
  for (const width of WIDTHS.filter(width => Object.values(least).some(from => from <= width))) {
    await page.setViewportSize({ width, height: 900 });
    const names = Object.keys(least).filter(name => least[name] <= width);
    const { seen, cut } = await cutNames(page, names);
    expect(seen, `the short names at ${width} px`).toBe(names.length);
    found.push(...cut.map(name => `${width} px: ${name}`));
  }
  expect(found).toEqual([]);
});
