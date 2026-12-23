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
for (const [site, base, skip] of [["Cyanotype", CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview"],
                                  ["Mistak", MISTAK, NO_MISTAK]] as const) {
  test(`${site}'s How a review works does not name learning from mistakes yet`, async ({ page }) => {
    test.skip(!base, skip);
    await page.goto(new URL(PATH, base).href);
    await expect(page.getByRole("heading", { name: "Hard positions", exact: true })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(MODE);
  });
}
