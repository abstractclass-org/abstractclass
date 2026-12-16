// Mistak's image of a line (Hedge School's design 07, item 17; Mistak's design 34, "The review"), on its preview
// (MISTAK_BASE_URL): the checks of Hedge School's line-image-theme.spec.ts (line-image.ts), in the review of the test
// game (from its stored review, mistak-review.ts) and on the Analysis board. The move menu's "Copy static", "Save
// static" and "Save animated" each give an image in the theme that the page shows, light then dark, also after a
// refused copy and a change of theme while the site makes the animated image. The saved files have Mistak's names
// (apps/mistak/src/lib/review/takImage.ts). The engine is off. With LINE_IMAGE_DIR set, the spec also saves each image
// there, for a look. Run: npx playwright test tests/mistak-line-image.spec.ts --project=chromium, with
// MISTAK_BASE_URL.
import { expectThemedImages, type ImageChecks } from "./line-image.ts";
import { expect, test } from "./page-log.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff, openMistakReview } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

/** Where the board's colour shows in Mistak's image: the middle of b5, which neither line here reaches. The board
 *  starts after the rows' numbers, so the default place, the image's top left corner, is outside it. */
const BOARD_AT: ImageChecks["boardAt"] = [0.3, 0.1];

test.beforeEach(async ({ page, context }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1376, height: 952 });
});

test("a review's images follow the theme that the page shows", async ({ page }) => {
  test.setTimeout(240_000);
  await openMistakReview(page);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.keyboard.press("Home");
  // The line of the game's first 10 moves
  await expectThemedImages(page, "mistak-review", 9, { boardAt: BOARD_AT, name: "mistak-start-line-10.png" });
});

test("the Analysis board's images follow the theme that the page shows", async ({ page }) => {
  test.setTimeout(240_000);
  await keepEngineOff(page);
  await page.goto(atMistak(`/analysis#${new URLSearchParams({ record: THREE_MOVES, at: "0" })}`));
  await expect(page.locator(".movelist .mv[data-path]")).toHaveCount(3, { timeout: 120_000 });
  // The line of the record's 3 moves
  await expectThemedImages(page, "mistak-analysis", 2, { boardAt: BOARD_AT, name: "mistak-start-line-3.png" });
});
