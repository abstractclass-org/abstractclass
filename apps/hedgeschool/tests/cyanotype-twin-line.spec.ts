// The engine's line where the game has one of its moves under another name (Cyanotype's design 33, item 9), on Cyanotype's
// review (CYANOTYPE_BASE_URL). The game is the short one with a twin, whose best turn at Blue's turn 7 is made up (TWIN):
// its first move gives the hand of the game's. The line in the move list leaves the game after that move, the line under
// the table marks it as played in the game, and the table's mark names the game's move. The results are in the file, and
// no engine searches. Without the engine's files the test skips, with a message.
// Run: npx playwright test tests/cyanotype-twin-line.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { TWIN, learnFile, movesOf } from "./cyanotype-learn-review.ts";
import { expectNoSearch, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { candidateRows } from "./move-header.ts";

test("the engine's line takes the game's move under another name as the game's", async ({ page, context }) => {
  const skipped = await noReview(page);
  test.skip(!!skipped, skipped);
  const [first, second] = TWIN.turn, engines = TWIN.file.first[TWIN.start][0];
  await declineGames(context);
  await reviewStoredFile(page, learnFile("twin", TWIN.file), { judge: "turn", notes: true, branchForm: "text", notation: "text" });
  // In the move list, under the turn's note: only the move after the shared position is the engine's own (the other
  // turns' notes have lines too)
  const engineMoves = page.locator('.movelist button[title*="the engine\'s line"]'), listed = engineMoves.filter({ hasText: second });
  await expect(listed).toHaveText([second]);
  await expect(engineMoves.filter({ hasText: engines })).toHaveCount(0);
  // Back from the last move
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("End");
  for (let k = movesOf("twin").length; k > TWIN.start; k--) await page.keyboard.press("ArrowLeft");
  // Under the table: the engine's name, marked as the game's move, and the next move with no mark
  const line = page.getByRole("group", { name: "The engine's line" }).locator("[data-line-edge]");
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
