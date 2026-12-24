// Learning from mistakes on Cyanotype's review (docs/design/35-learning-from-mistakes.md, item 7): the hint in words,
// the ring on a cell of a hand or on a hex of the field, the game's turn drawn faintly, a refused and an accepted turn, the
// engine's best turn under another name and with its moves in the other order, the card's one height, and the event of
// the mode's end. The mode's own rules are Hedge School's (learn.spec.ts). The games are Cyanotype's stored reviews, with
// made-up results where a case names them (cyanotype-learn-review.ts), and the engine is off, so that nothing searches.
// The engine's rules run. Run: npx playwright test tests/cyanotype-learn.spec.ts.
import { expect, test, type Page } from "./page-log.ts";
import { loadStoredFile, noReview } from "./cyanotype-review.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { BAD_TRY, BEST, EDIT_START, GAME_TURN, GOOD_TRY, OFF_TRY, TRIES, choiceAt, hand, handSpot, learnFile, playMoves } from "./cyanotype-learn-review.ts";
import { field, hexSpot } from "./cyanotype-notes.ts";
import { card, cardIs, openLearn } from "./learn-review.ts";
import { tableBox, toMove } from "./move-header.ts";
import { lookLikeAVisitor } from "./posthog.ts";
import { eventsNamed, expectMeasured, keepEvents, leavePage } from "./review-events.ts";
import type { ReviewFileInput } from "./review-file.ts";

/** The words of Hedge School's game and of the area map, which Cyanotype has not. */
const OTHER_WORDS = /\b(edges?|enemy|enemy's|area|map|minus)\b/i;

test.beforeEach(async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
});

async function open(page: Page, file: ReviewFileInput, { width = 1376, height = 952, side = "Blue" } = {}) {
  await page.setViewportSize({ width, height });
  await declineGames(page.context()); // no banner over the hands
  await loadStoredFile(page, file);
  await openLearn(page, side);
  await cardIs(page, "find");
}
const text = (page: Page) => card(page).getByRole("status");
const button = (page: Page, name: string) => card(page).getByRole("button", { name, exact: true });
const buttons = async (page: Page) => (await card(page).getByRole("button").allInnerTexts()).filter(name => name !== "Close");
const status = (page: Page) => page.locator(".step-dock p").first();
/** The ring, and the game's turn as the board draws it faintly, on the field and in the hands. */
const ring = (page: Page) => page.locator(".board circle.ring");
const faint = (page: Page) => page.locator(".board .game-turn");
/** The outline of the game's turn on the field: its width in pixels, and in the plane's units, and its dashes' share of
 *  the width. */
const outlineOf = (page: Page) => page.locator(".field path.game-turn").first().evaluate(e => {
  const style = getComputedStyle(e), width = parseFloat(style.strokeWidth);
  return { px: width * (e as SVGPathElement).getScreenCTM()!.a, width, dashes: style.strokeDasharray.split(",").map(d => parseFloat(d) / width) };
});
/** The field's view: the part of the board that it shows. */
const viewOf = (page: Page) => field(page).locator("svg[aria-label='Blueprints board']").getAttribute("viewBox");
/** How far the ring's middle is from a point of the window, in pixels. */
async function ringFrom(page: Page, p: { x: number; y: number }) {
  await expect(ring(page)).toHaveCount(1);
  const b = (await ring(page).boundingBox())!;
  return Math.hypot(b.x + b.width / 2 - p.x, b.y + b.height / 2 - p.y);
}
/** Skips to the mistake of one of the game's turns, by the number that the card gives the turn ("Blue played 35. …"). */
async function skipTo(page: Page, turn: number) {
  const here = `played ${turn}. `;
  for (let k = 0; k < 9 && !(await text(page).textContent())?.includes(here); k++) await button(page, "Skip").click();
  await expect(text(page)).toContainText(here);
}

test("an edit starts the best turn: the hint in words, the ring on its cell in the hand, and no answer before the outcome", async ({ page }) => {
  await open(page, learnFile("stored", { tries: TRIES }));
  // The game's turn is two placements: their outlines, and nothing in the hands
  await expect(faint(page)).toHaveCount(2);
  expect((await outlineOf(page)).width, "a wide field's outline has the plane's width").toBe(0.13);
  await expect(ring(page)).toHaveCount(0);
  expect(await buttons(page)).toEqual(["Hint", "Show the solution", "Skip"]);
  const said = [await text(page).innerText()];
  const hidden = async (state: string) => {
    const all = [await page.content(), await page.title(), decodeURIComponent(page.url())].join("\n");
    expect(all.includes(BEST[0]) || all.includes(BEST[0].replace(">", "&gt;")), `${state}: the page holds ${BEST[0]}`).toBe(false);
  };
  await hidden("find");
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText("The best turn starts with an edit that takes a cell from blueprint 3. Find a better turn for Blue.");
  await expect(ring(page)).toHaveCount(0);
  await hidden("the hint in words");
  said.push(await text(page).innerText());
  await button(page, "Next hint").click();
  await expect(text(page)).toHaveText("The engine's best turn starts at 3:1,1 (the ring). Find a better turn for Blue.");
  expect(await ringFrom(page, await handSpot(page, 0, { blueprint: 3, q: 1, r: 1 }))).toBeLessThan(2);
  await hidden("the ring");
  said.push(await text(page).innerText());
  // A refused turn, with the opponent's answer to it
  await playMoves(page, BAD_TRY.slice(0, 1));
  await cardIs(page, "first");
  await expect(faint(page)).toHaveCount(0);
  said.push(await text(page).innerText());
  await playMoves(page, BAD_TRY.slice(1));
  await cardIs(page, "refused");
  said.push(await text(page).innerText());
  await button(page, "Show the opponent's answer").click();
  await expect(field(page).locator(".line-badge").first()).toBeVisible();
  await hidden("refused");
  said.push(await card(page).innerText());
  // An accepted one, begun while the answer shows: the hand on the board is the one after the answer's moves
  await playMoves(page, GOOD_TRY);
  await cardIs(page, "accepted");
  said.push(await card(page).innerText());
  await button(page, "Show the game's turn").click();
  said.push(await card(page).innerText());
  expect(said.filter(s => OTHER_WORDS.test(s))).toEqual([]);
  // The Report and the section of How a review works say the same words
  await expect(page.getByText(/^Learn from (Blue|Red)'s mistakes/)).toHaveCount(2);
});

test("a placement starts the best turn: the ring on its hex, at a size that shows in a big game", async ({ page }) => {
  await open(page, learnFile("whole"));
  await skipTo(page, 35);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText("The best turn starts with a placement of blueprint 1. Find a better turn for Blue.");
  await button(page, "Next hint").click();
  await expect(text(page)).toHaveText("The engine's best turn starts at 3,-3 (the ring). Find a better turn for Blue.");
  expect(await ringFrom(page, await hexSpot(page, [3, -3]))).toBeLessThan(2);
  // The field shows the whole game, so its hexes are small, and the ring is not
  expect((await ring(page).boundingBox())!.width).toBeGreaterThan(16);
  // Nor is the outline of the game's turn, whose dashes keep their proportion
  const outline = await outlineOf(page);
  expect(outline.px).toBeCloseTo(1.5, 1);
  expect(outline.dashes[0]).toBeCloseTo(0.25 / 0.13, 1);
  expect(outline.dashes[1]).toBeCloseTo(0.2 / 0.13, 1);
});

// The rules' scores after the two orders of a turn (describe_game): 1847 to 1988 both times at Blue's turn 41. At Red's
// turn 40, 1635 to 1887 in the engine's order and 1635 to 1890 in the other: a capture scores the stars on the board. The
// last case has the two orders turned round (made up), so that the engine's order is the one with 1890.
const TURN_40 = ["3@-1,6", "2@-27,-1"], START_40 = 2 * 40 - 3;
for (const { side, turn, best, state, first, points } of [
  { side: "Blue", turn: 41, best: ["2@-29,2", "2@-1,6"], state: "best", points: "as many" },
  { side: "Red", turn: 40, best: TURN_40, state: "best", points: "more" },
  { side: "Red", turn: 40, best: TURN_40.toReversed(), state: "off", points: "fewer",
    first: { [START_40]: TURN_40.toReversed(), [START_40 + 1]: TURN_40.slice(0, 1) } },
]) {
  test(`the best turn with its placements in the other order and ${points} points ${state === "best" ? "is as good, at once" : "needs a search"}`, async ({ page }) => {
    await open(page, learnFile("whole", { first }), { side });
    await skipTo(page, turn);
    // The rules answer with the engine off. "off": the turn needs a search
    await playMoves(page, best.toReversed(), side === "Blue" ? 0 : 1);
    await cardIs(page, state);
  });
}

test("a hint leaves the field's view as it is, also after a drag of the field", async ({ page }) => {
  await open(page, learnFile("whole"));
  await skipTo(page, 35);
  await expect(hand(page, 0)).toHaveClass(/\btakes\b/); // the rules' hexes are in the view
  const hints = async () => {
    const before = await viewOf(page);
    await button(page, "Hint").click();
    expect(await viewOf(page), "the hint in words").toBe(before);
    await button(page, "Next hint").click();
    await expect(ring(page)).toBeVisible();
    expect(await viewOf(page), "the ring").toBe(before);
    return before;
  };
  const fitted = await hints();
  // Turn 41 has its ring on the field too
  await skipTo(page, 41);
  await expect(hand(page, 0)).toHaveClass(/\btakes\b/);
  const box = (await field(page).boundingBox())!, x = box.x + box.width * 0.6, y = box.y + box.height * 0.8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y - 40, { steps: 5 });
  await page.mouse.up();
  expect(await hints()).not.toBe(fitted);
});

test("the opponent's answer, and a move begun over it, leave the field's view as it is", async ({ page }) => {
  // The game's turn 18 goes past the cells and the anchor hexes, so the fit is another one without it
  const turn = ["3:-1,1>2:-2,4", "2@6,-26"];
  await open(page, learnFile("whole", { tries: [{ from: 2 * 18 - 3, turn, blueWin: 0.99 }] }), { side: "Red" });
  await skipTo(page, 18);
  await expect(hand(page, 1)).toHaveClass(/\btakes\b/);
  const before = await viewOf(page);
  await playMoves(page, turn, 1);
  await cardIs(page, "refused");
  await expect(faint(page)).not.toHaveCount(0);
  await button(page, "Show the opponent's answer").click();
  await expect(field(page).locator(".line-badge").first()).toBeVisible();
  await expect(faint(page)).toHaveCount(0);
  expect(await viewOf(page), "the answer").toBe(before);
  const at = await handSpot(page, 1, { blueprint: 1, q: 0, r: 0 });
  await page.mouse.click(at.x, at.y);
  await expect(hand(page, 1).locator("circle.dot")).not.toHaveCount(0);
  await expect(faint(page)).not.toHaveCount(0);
  expect(await viewOf(page), "a move begun").toBe(before);
});

test("the ring stands where the hand on the board has its cell, and nowhere in another hand", async ({ page }) => {
  const edit = "1:1,1>2:0,4";
  await open(page, learnFile("stored", { first: { [EDIT_START]: [GAME_TURN[0], edit], [EDIT_START + 1]: [edit] } }));
  await button(page, "Hint").click();
  await button(page, "Next hint").click();
  const cell = () => handSpot(page, 0, { blueprint: 1, q: 1, r: 1 });
  expect(await ringFrom(page, await cell())).toBeLessThan(2);
  // The best turn's placement first: the hand is the same one, and the edit is next
  await playMoves(page, GAME_TURN.slice(0, 1));
  await cardIs(page, "first");
  expect(await ringFrom(page, await cell())).toBeLessThan(2);
  await button(page, "Take back").click();
  await cardIs(page, "find");
  // Another edit first: the hand is another one
  await playMoves(page, OFF_TRY.slice(0, 1));
  await cardIs(page, "first");
  await expect(ring(page)).toHaveCount(0);
  await button(page, "Take back").click();
  await cardIs(page, "find");
  expect(await ringFrom(page, await cell())).toBeLessThan(2);
});

test("a pinned engine line takes no move: only the answer to a refused turn does", async ({ page }) => {
  await declineGames(page.context());
  await page.setViewportSize({ width: 1376, height: 952 });
  await loadStoredFile(page, learnFile("stored", { tries: TRIES }));
  await expect(page.getByRole("button", { name: "Learn from Blue's mistakes" })).toBeVisible();
  await toMove(page, EDIT_START);
  await expect(hand(page, 0)).toHaveClass(/\btakes\b/);
  const row = tableBox(page).locator("tbody tr").first().locator("td").nth(1);
  await row.click();
  await page.mouse.move(2, 2);
  await expect(field(page).locator(".line-badge").first()).toBeVisible(); // the line stays with the pointer away
  await expect(hand(page, 0)).not.toHaveClass(/\btakes\b/);
  // A cell that no candidate has: a click on a candidate's cell pins or unpins that candidate
  const at = await handSpot(page, 0, { blueprint: 3, q: 0, r: 1 }), places = hand(page, 0).locator("circle.dot");
  await page.mouse.click(at.x, at.y);
  await expect(places).toHaveCount(0);
  // The same click begins a move without the line
  await row.click();
  await page.mouse.move(2, 2);
  await expect(hand(page, 0)).toHaveClass(/\btakes\b/);
  await page.mouse.click(at.x, at.y);
  await expect(places).not.toHaveCount(0);
});

test("where the game's first move is right, the hints name the second one", async ({ page }) => {
  await open(page, learnFile("whole"));
  await skipTo(page, 41);
  const second = choiceAt("whole", 80), [, , q, r] = /^(\d)@(-?\d+),(-?\d+)$/.exec(second)!.map(Number);
  await button(page, "Hint").click();
  await expect(text(page)).toHaveText(`The first move of the game's turn is right. The best turn goes on with a placement of blueprint ${second[0]}.`);
  await button(page, "Next hint").click();
  await expect(text(page)).toHaveText(`The first move of the game's turn is right. Find a different second move. It starts at ${q},${r} (the ring).`);
  expect(await ringFrom(page, await hexSpot(page, [q, r]))).toBeLessThan(2);
});

test("the best turn under another name is the best turn, and the hints know the game's first move by its twin", async ({ page }) => {
  // The game's 1:0,2>2:1,-1 gives the hand of 1:0,0>2:1,-1, which the engine's line has here (made up, as is the loss)
  const second = choiceAt("twin", 12, ["2@-3,2"]);
  await open(page, learnFile("twin", { wins: { 11: 0.75 }, first: { 11: ["1:0,0>2:1,-1", second], 12: [second] } }));
  await skipTo(page, 7);
  await button(page, "Hint").click();
  await expect(text(page)).toContainText("The first move of the game's turn is right. The best turn goes on with ");
  await playMoves(page, ["1:0,2>2:1,-1", second]);
  await cardIs(page, "best");
});

test("the best turn's moves in the other order are another turn where the hand differs: it is evaluated", async ({ page }) => {
  // The placement before the edit places blueprint 2 without the edit's cell
  const other = BEST.toReversed();
  await open(page, learnFile());
  await playMoves(page, other);
  await cardIs(page, "off"); // no stored result, and the engine is off
  await open(page, learnFile("stored", { tries: [{ from: EDIT_START, turn: other, blueWin: 0.2 }] }));
  await playMoves(page, other);
  await cardIs(page, "refused");
});

for (const [width, height, colorScheme] of [[360, 640, "light"], [800, 900, "dark"], [1260, 900, "light"], [1376, 952, "dark"]] as const) {
  test(`at ${width} pixels in the ${colorScheme} theme, Cyanotype's card has one height in all its states`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    // The longest hint in words: the first move of the game's turn is right (made up), and an edit goes on
    const edit = "1:1,1>2:0,4";
    await open(page, learnFile("stored", { tries: TRIES, first: { [EDIT_START]: [GAME_TURN[0], edit], [EDIT_START + 1]: [edit] } }), { width, height });
    const heights: Record<string, number> = {};
    async function measure(step: string, shown = "") {
      await cardIs(page, step);
      heights[`${step} ${shown}`] = await card(page).evaluate(e => e.getBoundingClientRect().height);
      const cut = await card(page).locator("p, div").evaluateAll(es => es.filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)
        .map(e => e.textContent));
      expect(cut, `${step} ${shown}: a part of the card is cut`).toEqual([]);
      // The status line shows a sentence of the card, but for the hint in words, which it gives in short (below)
      if (width === 360 && shown !== "the kind") expect(await text(page).textContent(), step).toContain((await status(page).textContent())!.trim());
    }
    await measure("find");
    await button(page, "Hint").click();
    await expect(text(page)).toHaveText("The first move of the game's turn is right. The best turn goes on with an edit from blueprint 1.");
    await measure("find", "the kind");
    if (width === 360) { // the status line gives the hint in short, with its last word, the blueprint
      const status = page.locator(".step-dock p").filter({ hasText: "Second move: an edit from blueprint 1." });
      await expect(status).toBeVisible();
      expect(await status.evaluate(p => p.scrollWidth - p.clientWidth), "the status line is not cut").toBe(0);
    }
    await button(page, "Next hint").click();
    await measure("find", "the ring");
    await playMoves(page, OFF_TRY.slice(0, 1));
    await measure("first");
    await playMoves(page, OFF_TRY.slice(1));
    await measure("off");
    await page.keyboard.press("Escape");
    await playMoves(page, BAD_TRY);
    await measure("refused"); // with the most buttons
    await button(page, "Show the opponent's answer").click();
    await measure("refused", "the opponent's answer");
    await playMoves(page, GAME_TURN);
    await measure("game");
    await playMoves(page, GOOD_TRY);
    await measure("accepted");
    await button(page, "Next mistake").click();
    await button(page, "Show the solution").click();
    await measure("solution");
    expect(new Set(Object.values(heights)).size, JSON.stringify(heights)).toBe(1);
  });
}

test.describe("the event of the mode's end", () => {
  lookLikeAVisitor();
  test("learn_end comes once, with the tries and the hints, and none as the page goes", async ({ page, context }) => {
    const sent = await keepEvents(context);
    await open(page, learnFile("stored", { tries: TRIES }));
    await expectMeasured(sent);
    await button(page, "Hint").click();
    await playMoves(page, BAD_TRY);
    await cardIs(page, "refused");
    await playMoves(page, GOOD_TRY);
    await cardIs(page, "accepted");
    await button(page, "Close").click();
    const ends = () => eventsNamed(page, sent, "learn_end");
    await expect.poll(ends, { timeout: 15_000 }).toHaveLength(1);
    expect((await ends())[0]).toMatchObject({ learn_side: "blue", learn_unit: "turn", learn_solved: "1", learn_shown: "0", learn_hints: "1" });
    await leavePage(page, sent, new URL("/about", page.url()).href);
    expect(await ends()).toHaveLength(1);
  });
});
