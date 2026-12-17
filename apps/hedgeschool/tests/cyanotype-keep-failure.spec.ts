// A game that the browser refuses to keep, on Cyanotype's ways in that keep a game, as keep-failure.spec.ts checks
// Hedge School's, on its preview (CYANOTYPE_BASE_URL): the Review tab's paste (ReviewHome.svelte) and a shared review
// (`#packed=`, SharedArrival.svelte). The tab's memory holds the game, so its review opens, with the line that says
// that this tab alone holds it (not-kept.ts, expectTabReview), for blocked site data and for a full store. The review
// file's cases are in cyanotype-review-file.spec.ts, and the import page's in cyanotype-import.spec.ts. A review that a
// partner kept (`#from=`, PartnerArrival.svelte) cannot reach the keep: Cyanotype has no partner site, so the page
// refuses the link before it asks for the review (cyanotype-import.spec.ts checks that refusal). Only the partners'
// test build (VITE_PARTNER_TEST=1) takes a partner's page, and the suite does not run on it. The game is the review's
// test game (cyanotype-review.ts), with the engine off. The cases skip, with a message, when the preview has no engine
// files. Run: npx playwright test tests/cyanotype-keep-failure.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { expect, test } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { CYANOTYPE, LITE, noReview, openReviewTab, testRecord } from "./cyanotype-review.ts";
import { NOT_KEPT, STORE_FAILURES, expectTabReview, failAfterLoad, failBeforeLoad, missingText } from "./not-kept.ts";
import { encodeShare } from "../../cyanotype/src/lib/game/share.ts";
import { parseRecord } from "../../cyanotype/src/lib/game/record.ts";
import { ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";

const record = parseRecord(testRecord());
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });

test.beforeEach(async ({ page, context }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await declineGames(context);
  await keepBefore(page, ENGINE_KEY, { on: false, ...LITE });
});

for (const failure of STORE_FAILURES) {
  test.describe(NOT_KEPT[failure].title, () => {
    test("the Review tab's paste opens the review, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await openReviewTab(page);
      await failAfterLoad(failure, page);
      await page.getByLabel("A game record").fill(testRecord());
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, failure);
      // A load of the page loses the tab's memory: the review says that this browser has no game, and why
      await page.reload();
      await expect(page.getByText(/^This browser has no game/)).toHaveText(
        failure === "blocked" ? missingText(id, failure) : `This browser has no game ${id}.`, { timeout: 60_000 });
    });

    test("a shared review that the browser refuses opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto(new URL(`/review#packed=${packed}`, CYANOTYPE).href);
      await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByRole("button", { name: "Review it" }).click();
      await expectTabReview(page, failure);
    });
  });
}
