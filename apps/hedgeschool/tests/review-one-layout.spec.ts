// One window size gives one layout of the review (design 06, item 5; packages/review/src/ReviewView.svelte, --strip), on
// each site. one-layout.ts says how two could fit. Practice's cases: practice-one-layout.spec.ts.
import { expect, test } from "./page-log.ts";
import type { Page } from "@playwright/test";
import { STORED, noReview, reviewStoredFile } from "./cyanotype-review.ts";
import { keepBefore } from "./keep-before.ts";
import { MISTAK, NO_MISTAK, openMistakReview } from "./mistak-review.ts";
import { expectFitForShape, expectOneLayout, type RowPage } from "./one-layout.ts";
import { openReviewFile } from "./review-file.ts";
import { DISPLAY_KEY as MISTAK_DISPLAY_KEY } from "../../mistak/src/lib/site.ts";

type Win = "bar" | "gauge";
/** Opens the site's stored review with the win chance as `win` and the engine off. Answers why it cannot, or "". */
const OPEN: Record<string, (page: Page, win: Win) => Promise<string>> = {
  "Hedge School": async (page, win) => {
    await openReviewFile(page, "tests/fixtures/hedgefund-review.json",
                         { engine: { on: false, gpu: "off" }, consent: { games: "denied" }, display: { win } });
    return "";
  },
  Cyanotype: async (page, win) => {
    const skip = await noReview(page);
    if (!skip) await reviewStoredFile(page, STORED, { win });
    return skip;
  },
  Mistak: async (page, win) => {
    if (!MISTAK) return NO_MISTAK;
    await keepBefore(page, MISTAK_DISPLAY_KEY, { win });
    await openMistakReview(page);
    return "";
  },
};

const REVIEW: RowPage = { main: "main.review:not([aria-busy])", board: ".board-wrap" };
const WIDTH = 1300; // three columns, where each site's board takes its size from the window's height
const HEIGHTS = Array.from({ length: 41 }, (_, k) => 460 + 10 * k);
for (const [site, open] of Object.entries(OPEN)) for (const win of ["bar", "gauge"] as const)
  test(`${site}'s review has one layout at one window size, with the ${win}`, async ({ page }) => {
    const skip = await open(page, win);
    test.skip(!!skip, skip);
    await expectOneLayout(page, REVIEW, WIDTH, HEIGHTS,
      () => expect(page.locator("main.review")).not.toHaveAttribute("aria-busy", { timeout: 120_000 }));
  });

// A search's results change the row's digits up to 10 times a second.
test("the review's row is fitted again for a text of another shape, and not for other digits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await OPEN["Hedge School"](page, "bar");
  await expectFitForShape(page, REVIEW);
});
