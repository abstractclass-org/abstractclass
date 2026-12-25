// The engine's line where the game has one of its moves under another name (Cyanotype's design 33, item 9), on Cyanotype's
// review (CYANOTYPE_BASE_URL). The game is the short one with a twin, whose best turn at Blue's turn 7 is made up (TWIN):
// its first move gives the hand of the game's. The line in the move list leaves the game after that move, the line under
// the table marks it as played in the game, and the table's mark names the game's move. While the player learns from that
// mistake, no such line gives its answer (design 35, item 3). The results are in the file, and no engine searches. Without
// the engine's files the tests skip, with a message.
// Run: npx playwright test tests/cyanotype-twin-line.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { TWIN, learnFile, movesOf } from "./cyanotype-learn-review.ts";
import { expectNoSearch, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { button, card, cardIs, openLearn, text } from "./learn-review.ts";
import { candidateRows } from "./move-header.ts";

const SETTINGS = { judge: "turn", notes: true, branchForm: "text", notation: "text" };
/** The moves of the engine's lines in the move list, and those of the line under the table. */
const engineMoves = (page: Page) => page.locator('.movelist button[title*="the engine\'s line"]');
const lineMoves = (page: Page) => page.getByRole("group", { name: "The engine's line" }).locator("[data-line-edge]");

test("the engine's line takes the game's move under another name as the game's", async ({ page, context }) => {
  const skipped = await noReview(page);
  test.skip(!!skipped, skipped);
  const [first, second] = TWIN.turn, engines = TWIN.file.first[TWIN.start][0];
  await declineGames(context);
  await reviewStoredFile(page, learnFile("twin", TWIN.file), SETTINGS);
  // In the move list, under the turn's note: only the move after the shared position is the engine's own (the other
  // turns' notes have lines too)
  const listed = engineMoves(page).filter({ hasText: second });
  await expect(listed).toHaveText([second]);
  await expect(engineMoves(page).filter({ hasText: engines })).toHaveCount(0);
  // Back from the last move
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("End");
  for (let k = movesOf("twin").length; k > TWIN.start; k--) await page.keyboard.press("ArrowLeft");
  // Under the table: the engine's name, marked as the game's move, and the next move with no mark
  const line = lineMoves(page);
  await expect(line).toHaveText([engines, second]);
  await expect(line.nth(0)).toHaveAttribute("title", `${engines} · played in the game · play the line to here`);
  await expect(line.nth(1)).toHaveAttribute("title", `${second} · play the line to here`);
  await expect(candidateRows(page).first().locator('[title^="Same position"]')).toHaveAttribute("title", `Same position: ${first}`);
  // Played, the engine's move becomes the player's variation in its place, after the game's move
  await listed.click();
  await expect(listed).toHaveCount(0);
  await expect(page.locator(".movelist").getByRole("button", { name: second })).toHaveCount(1);
  await expectNoSearch(page);
});

test("a line that comes to an unsolved mistake by a move under another name ends at the mistake", async ({ page, context }) => {
  const skipped = await noReview(page);
  test.skip(!!skipped, skipped);
  const [, second] = TWIN.turn, engines = TWIN.file.first[TWIN.start][0], game = movesOf("twin");
  // Made up, from the turn before the mistake: the game's turn, whose edit has another name, then the mistake's answer
  const from = TWIN.start - 2, other = "1:0,0>1:1,2", line = [other, game[from + 1], engines, second];
  await declineGames(context);
  await reviewStoredFile(page, learnFile("twin", { ...TWIN.file, first: { ...TWIN.file.first, [from]: line } }), SETTINGS);
  await openLearn(page);
  for (let k = 0; k < 9 && !(await text(page).textContent())?.includes("played 7. "); k++) await button(page, "Skip").click();
  await cardIs(page, "find");
  const hidden = async (state: string) => {
    const all = [await page.content(), await page.title(), decodeURIComponent(page.url())].join("\n").replaceAll("&gt;", ">");
    expect([engines, second].filter(name => all.includes(name)), `${state}: the page holds the answer`).toEqual([]);
  };
  await hidden("at the mistake");
  // Back over the turn before it: the line there is the game's own, up to the mistake
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  for (let k = TWIN.start; k > from; k--) await page.keyboard.press("ArrowLeft");
  await expect(lineMoves(page)).toHaveText([other, game[from + 1]]);
  for (const k of [0, 1]) await expect(lineMoves(page).nth(k)).toHaveAttribute("title", / · played in the game · /);
  await hidden("before the mistake");
  // Solved, the answer is a variation along the game's move, and the line goes on through both
  await button(page, "Back to the mistake").click();
  await button(page, "Show the solution").click();
  await expect(page.locator(".movelist").getByRole("button", { name: second })).toHaveCount(1);
  await expect(engineMoves(page).filter({ hasText: engines })).toHaveCount(0);
  await expect(page.locator(".movelist").getByRole("button", { name: engines })).toHaveCount(0);
  await button(page, "Close").click();
  await expect(card(page)).toHaveCount(0);
  for (let k = TWIN.start + 2; k > from; k--) await page.keyboard.press("ArrowLeft");
  await expect(lineMoves(page)).toHaveText(line);
  await expect(lineMoves(page).nth(2)).toHaveAttribute("title", `${engines} · played in the game · play the line to here`);
  await expect(lineMoves(page).nth(3)).toHaveAttribute("title", `${second} · in a variation · play the line to here`);
  await expectNoSearch(page);
});
