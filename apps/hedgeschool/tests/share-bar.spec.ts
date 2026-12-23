// The share bar (packages/review/src/ShareBar.svelte) at a share of exactly 0 or 1 is all one color: the side with no
// share has a part 0 px wide, not the 6 px of its padding. Between 0 and 1 the loser keeps its padding. The review's
// win chance and Practice's points are the same component. The cases:
// - The end of the layout test's game, which Red wins by the rules: a share of 0.
// - The same game at its 11th position, with Blue's win chance in each stored result set to `share`. The engine is off,
//   so the page shows the stored results. No fixture has a game that Blue wins, so this case covers a share of 1.
// - The gauge, which has no padding on its parts.
// - Practice before the first move of a game with a komi: one player has all the points (a share of 0 or 1).
// A part changes width or height over 200 ms, so each check waits until the bar is at rest. The font does not matter to
// these cases.
// The last cases are Mistak's (MISTAK_BASE_URL), whose bar has a third part, the draw's: each text of the bar has room
// or does not show, at 320 pixels and at the layout test's widths. The labels ran past their part's edge in Segoe UI.
// The line under the bar and the text of an empty bar left their room in DejaVu Sans, which is wider: on Windows, run
// the cases with HS_TEST_FONTS too (page-log.ts). The Tests workflow draws DejaVu Sans on Linux by itself.
// Run: npm run test:layout -- tests/share-bar.spec.ts --project=chromium, with BASE_URL and MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import {
  MISTAK, NO_MISTAK, atMistak, expectNoSearch, keepEngineOff, openMistakReview, readMistakReview,
} from "./mistak-review.ts";
import { FIXTURE, openAtShare, openReview } from "./win-review.ts";
import { CONSENT_KEY, PRACTICE_GAME_KEY } from "../src/lib/keys.ts";

// The review's load can take a few minutes on a busy machine, but never the config's 10 minutes: a wait that long is a
// page that did not load, and the page log says why.
test.describe.configure({ timeout: 240_000 });

const WIN = "Win chance from the engine's search", POINTS = "Points:"; // the start of each bar's tooltip

/** The flat bar with the tooltip that starts with `title`, and its parts: widths in px. */
const partWidths = (page: Page, title: string) => page.locator(`[title^="${title}"] > div`).first().evaluate(bar => {
  const [blue, red] = [...bar.children].map(part => part.getBoundingClientRect().width);
  return { bar: bar.getBoundingClientRect().width, blue, red };
});

/** The bar at a share of 0 or 1 is all one color: the side with no share has a part 0 px wide, at rest, and the other
 *  part is the whole bar. */
async function expectOneColor(page: Page, title: string, share: 0 | 1) {
  const loser = share ? "red" : "blue";
  await expect.poll(async () => (await partWidths(page, title))[loser],
                    { message: `${loser}'s part at a share of ${share}` }).toBe(0);
  const { bar, blue, red } = await partWidths(page, title);
  expect(blue + red, "the parts fill the bar").toBeCloseTo(bar, 1);
}

for (const width of [1376, 390]) {
  test.describe(`at ${width} px`, () => {
    test("at the end of a game that Red wins, the bar is all Red", async ({ page }) => {
      await openReview(page, FIXTURE, width);
      await page.keyboard.press("End");
      await expect(page.getByText(/^Game over/).first()).toBeVisible();
      await expectOneColor(page, WIN, 0);
    });

    for (const share of [0, 1] as const) {
      test(`at a share of ${share}, the bar is all ${share ? "Blue" : "Red"}`, async ({ page }) => {
        await openAtShare(page, share, width);
        await expectOneColor(page, WIN, share);
      });
    }
  });
}

test("the gauge at a share of 0 and of 1 is all one color", async ({ page }) => {
  for (const share of [0, 1] as const) {
    await openAtShare(page, share, 1376, "gauge");
    // Blue's part's height as a share of the gauge's, at rest
    await expect.poll(() => page.locator('[role="img"][aria-label^="Blue\'s win chance"]').evaluate(gauge =>
      gauge.firstElementChild!.getBoundingClientRect().height / gauge.getBoundingClientRect().height),
      { message: `Blue's part of the gauge at a share of ${share}` }).toBeCloseTo(share, 2);
  }
});

test("at a share of 0.01 and of 0.99, the loser keeps 6 px, its padding", async ({ page }) => {
  // 1% of the bar at 1376 px is narrower than the padding
  for (const [share, loser] of [[0.01, "blue"], [0.99, "red"]] as const) {
    await openAtShare(page, share, 1376);
    await expect.poll(async () => (await partWidths(page, WIN))[loser],
                      { message: `${loser}'s part at a share of ${share}` }).toBeCloseTo(6, 1);
  }
});

test("Practice's points bar with all the points on one side is all one color", async ({ page }) => {
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  for (const share of [0, 1] as const) {
    // A kept game before its first move, the player Blue: Red's komi, or Blue's head start, is all the points
    await keepBefore(page, PRACTICE_GAME_KEY, {
      version: 1, bot: { network: "b10c128-s89066368-d17827487", visits: 1, variety: "low" }, human: 0, name: "",
      seed: 1, komi: share ? -300 : 300, moves: [], builds: [], started: new Date().toISOString(),
    });
    await page.goto("/practice");
    const points = `${POINTS} Blue ${share ? 300 : 0}, Red ${share ? 0 : 300}`;
    await expect(page.locator(`[title^="${points}"]`)).toBeVisible({ timeout: 120_000 });
    await expectOneColor(page, POINTS, share);
  }
});

/** The flat bar: its tooltip starts with WIN, and holds the chances or the empty bar's text after it. */
const winBar = (page: Page) => page.locator(`[title^="${WIN}"]`);
/** 320 pixels, and the layout test's widths (WIDTHS in layout.spec.ts). */
const WIDTHS = [320, ...Array.from({ length: (1920 - 360) / 10 + 1 }, (_, k) => 360 + 10 * k), 1024].sort((a, b) => a - b);
/** The least room between two texts of the bar in one row, in px: 6 between two parts' labels, which are 3 px or more
 *  from the edge between them, and the line's gap of 4. */
const APART = { label: 6, line: 4, empty: 0 };
/** The three chances as the tooltip gives them. The bar's parts are about a third each. */
const THIRDS = "White wins 35.1% \u00b7 Draw 34.4% \u00b7 Black wins 30.5%";
/** The line under the bar for them: one decimal where it fits, else whole percents, which add up to 100. */
const ONE = ["35.1%", "34.4%", "30.5%"], WHOLE = ["35%", "34%", "31%"];
/** Whether the pages are in Linux's font, DejaVu Sans: in the Tests workflow, or with HS_TEST_FONTS. */
const LINUX_FONT = Boolean(process.env.HS_TEST_FONTS) || process.platform === "linux";

/** Mistak's stored review with the chances of THIRDS in each result, so that no step of the game changes the bar. */
function thirds() {
  const file = readMistakReview();
  for (const [, value] of file.analyses as [string, { candidates?: unknown; blueWin: number; draw: number }][])
    if (value.candidates) Object.assign(value, { blueWin: 0.351 + 0.344 / 2, draw: 0.344 });
  return { name: "thirds.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) };
}

/** The texts of the flat bar that show, by their boxes: of the parts' labels, of the line under the bar, or of a bar
 *  with no share yet (`kind`). A text's room is its part, or the box that the players' row gives the bar: a text wider
 *  than that box widens the bar over a player's card. Gives the texts that show, and as text what is wrong: a text that
 *  leaves its room, that takes a second line, or that is too near to the next one. */
const barTexts = (page: Page, kind: keyof typeof APART) => winBar(page).evaluate((root, { kind, apart }) => {
  const [bar, line] = root.children, wrong: string[] = [];
  const spans = kind === "label" ? [...bar.children].flatMap(part => [...part.children])
    : [...(kind === "line" ? line : bar).querySelectorAll("span")];
  const texts = spans.filter(e => getComputedStyle(e).visibility === "visible").map(e => {
    const range = document.createRange();
    range.selectNodeContents(e);
    return { text: e.textContent, box: range.getBoundingClientRect(), lines: range.getClientRects().length,
             room: (kind === "label" ? e.parentElement! : root).getBoundingClientRect() };
  });
  const own = root.getBoundingClientRect();
  texts.forEach(({ text, box, room, lines }, i) => {
    const past = Math.max(room.left - box.left, box.right - room.right, own.left - box.left, box.right - own.right);
    if (past > 0.1) wrong.push(`"${text}" runs ${past.toFixed(1)} px past its room`);
    if (lines > 1) wrong.push(`"${text}" takes ${lines} lines`);
    const gap = i ? box.left - texts[i - 1].box.right : Infinity;
    if (gap < apart - 0.1) wrong.push(`"${text}" is ${gap.toFixed(1)} px after "${texts[i - 1].text}"`);
  });
  return { shown: texts.map(t => t.text!), wrong };
}, { kind, apart: APART[kind] });

/** Checks the bar's texts of each kind in `kinds` at each width, and gives those that show there. */
async function sweepTexts<K extends keyof typeof APART>(page: Page, ...kinds: K[]): Promise<Map<number, Record<K, string[]>>> {
  const found: string[] = [], shownAt = new Map<number, Record<K, string[]>>();
  await page.evaluate(() => document.fonts.ready);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 860 });
    // Two frames and the page's own measures after them, as the layout test waits
    await page.evaluate(() => new Promise(r =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30)))));
    const at = {} as Record<K, string[]>;
    for (const kind of kinds) {
      const { shown, wrong } = await barTexts(page, kind);
      at[kind] = shown;
      found.push(...wrong.map(w => `${width} px: ${w}`));
    }
    shownAt.set(width, at);
  }
  expect(found.join("\n")).toBe("");
  return shownAt;
}

test("Mistak's bar of three parts: each text fits, and the three chances show at every width, in it or under it", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await openMistakReview(page, thirds());
  await expect(winBar(page)).toHaveAttribute("title", `${WIN} \u00b7 ${THIRDS}`);
  const shownAt = await sweepTexts(page, "label", "line");
  // All three labels, and nothing under the bar, or else the line with all three chances, in one of its two forms
  for (const [width, { label, line }] of shownAt)
    if (label.length === 3) expect({ label, line }, `the texts at ${width} px`).toEqual({ label: ONE, line: [] });
    else expect([ONE, WHOLE], `the line at ${width} px`).toContainEqual(line);
  expect([...shownAt.values()].some(({ label }) => label.length === 3), "a width with room for all three labels").toBe(true);
  // At 320 pixels one decimal has no room in DejaVu Sans
  expect(shownAt.get(320)!.line, "the line at 320 px").toEqual(LINUX_FONT ? WHOLE : ONE);
  // The same words for a screen reader, which does not read the line under the bar
  await expect(winBar(page)).toHaveAccessibleName(`${WIN} \u00b7 ${THIRDS}`);
  await expectNoSearch(page);
});

test("Mistak's bar with no share yet: its text fits, or a shorter one shows and the bar's name and tooltip give it", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await keepEngineOff(page);
  await page.goto(atMistak("/analysis"));
  await expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 });
  const shownAt = await sweepTexts(page, "empty");
  const LONG = ["not analyzed yet"], SHORT = ["not analyzed"];
  for (const [width, { empty }] of shownAt) expect([LONG, SHORT], `the text at ${width} px`).toContainEqual(empty);
  expect(shownAt.get(WIDTHS.at(-1)!)!.empty, "the text at the widest window").toEqual(LONG);
  await expect(winBar(page)).toHaveAttribute("title", WIN);
  // At the narrowest one the long text has room in Segoe UI and not in DejaVu Sans: the bar's tooltip and its name have it
  expect(shownAt.get(WIDTHS[0])!.empty, "the text at 320 px").toEqual(LINUX_FONT ? SHORT : LONG);
  await page.setViewportSize({ width: WIDTHS[0], height: 860 });
  if (!LINUX_FONT) await expect(winBar(page)).toHaveAttribute("title", WIN);
  else {
    await expect(winBar(page)).toHaveAttribute("title", `${WIN} \u00b7 not analyzed yet`);
    await expect(winBar(page)).toHaveAccessibleName(`${WIN} \u00b7 not analyzed yet`);
  }
});
