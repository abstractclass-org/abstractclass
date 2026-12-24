// The page "How a review works" names learning from mistakes only where the site's review has the mode: the switch
// `noLearn` of the site's review/gameFacts.ts decides both (packages/review/src/howReviews/LearnMistakes.svelte). A site's
// own ticket for the mode takes the switch away, and moves its case here to the other state.
// Run: npx playwright test tests/how-reviews-work.spec.ts.
import { expect, test } from "./page-log.ts";
import { CYANOTYPE } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK } from "./mistak-review.ts";

const PATH = "/how-reviews-work", MODE = /learn(ing)? from .*mistakes/i;

test("Hedge School's How a review works explains learning from mistakes", async ({ page }) => {
  await page.goto(PATH);
  await expect(page.getByRole("heading", { name: "Learn from mistakes", exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(`"Learn from Blue's mistakes"`);
});
test("Cyanotype's How a review works explains learning from mistakes in Blueprints' words", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await page.goto(new URL(PATH, CYANOTYPE).href);
  const heading = page.locator("h2", { hasText: /^Learn from mistakes$/ }), section = page.locator("h2:text-is('Learn from mistakes') + p + ul");
  await expect(heading).toBeVisible();
  await expect(page.getByRole("main")).toContainText(`"Learn from Blue's mistakes"`);
  await expect(section).toContainText(`"Hint" tells you in words which kind of move starts the engine's best turn.`);
  await expect(section).toContainText(`"Next hint" puts a ring on the board where the engine's best turn starts.`);
  await expect(section).not.toContainText(/\b(edges?|enemy|area|map|minus)\b/i);
});
test("Mistak's How a review works does not name learning from mistakes yet", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await page.goto(new URL(PATH, MISTAK).href);
  await expect(page.getByRole("heading", { name: "Hard positions", exact: true })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(MODE);
});
