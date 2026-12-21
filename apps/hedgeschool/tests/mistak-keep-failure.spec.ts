// A game that the browser refuses to keep, on Mistak's ways in that keep a game, as keep-failure.spec.ts checks Hedge
// School's, on its preview (MISTAK_BASE_URL): the Review tab's paste of a PTN record (ReviewHome.svelte), the import
// page's review of a tool's game (routes/import/+page.svelte) and a shared review (`#packed=`, SharedArrival.svelte).
// The tab's memory holds the game, so its review opens, with the line that says that this tab alone holds it
// (not-kept.ts, expectTabReview), for blocked site data and for a full store. A fault of the store (each write fails
// for another reason, not-kept.ts, faultWrites) keeps the game in the tab's memory too, on the same ways: the page
// reports the fault as it always did (the same event, import_failed or load_failed, once, and no store_refused, which
// counts refusals alone), then the review opens with the fault's line (expectFaultReview). A refusal sends
// store_refused (the control). These cases run on check:all's build of Mistak, which has a made-up PostHog key
// (posthog.ts). The review file's cases are in mistak-review-file.spec.ts. A review that a partner kept (`#from=`,
// PartnerArrival.svelte) cannot reach the keep: Mistak has no partner site, so the page refuses the link before it asks
// for the review. Only a local build with VITE_PARTNER_TEST=1 takes a partner's page, and the suite does not run on it.
// The engine is off. The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run: npx playwright test
// tests/mistak-keep-failure.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultReview, expectTabReview, failAfterLoad, failBeforeLoad,
         faultWrites, missingText } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff, readMistakReview, reviewTab } from "./mistak-review.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { encodeShare } from "../../mistak/src/lib/game/share.ts";
import { parseRecord } from "../../mistak/src/lib/game/record.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

const record = parseRecord(readMistakReview().record);
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });

test.beforeEach(async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await keepEngineOff(page);
});

for (const failure of STORE_FAILURES) {
  test.describe(NOT_KEPT[failure].title, () => {
    test("the Review tab's paste of a PTN record opens the review, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await reviewTab(page);
      await failAfterLoad(failure, page);
      await page.getByLabel("A link to a game, or a game record").fill(THREE_MOVES);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, failure);
      // A load of the page loses the tab's memory: the review says that this browser has no game, and why
      await page.reload();
      await expect(page.getByText(/^This browser has no game/)).toHaveText(
        failure === "blocked" ? missingText(id, failure) : `This browser has no game ${id}.`, { timeout: 60_000 });
    });

    test("the import page's review of a tool's game opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto(atMistak("/import#" + new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION),
                                                                  site: "playtak.com", record: THREE_MOVES })));
      // The engine's rules check the record before the choice
      const review = page.getByRole("button", { name: "Review the game" });
      await expect(review).toBeEnabled({ timeout: 120_000 });
      await failAfterLoad(failure, page);
      await review.click();
      await expectTabReview(page, failure);
    });

    test("a shared review that the browser refuses opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto(atMistak(`/review#packed=${packed}`));
      await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByRole("button", { name: "Review it" }).click();
      await expectTabReview(page, failure);
    });
  });
}

test.describe("a fault of the store", () => {
  lookLikeAVisitor();
  let sent: Sent[];
  test.beforeEach(async ({ context }) => {
    sent = await answerPostHog(context);
    await keepBeacons(context);
  });

  /** The way in's report, as before the tab's memory: its one event `event` with `failure` (Hedge School's design 17),
   *  no event of a way in that kept its game, and no store_refused, which counts the browser's refusals alone. */
  async function expectReported(page: Page, event: "import_failed" | "load_failed", failure: string) {
    const field = event === "import_failed" ? "import_failure" : "load_failure";
    await expect.poll(async () => named(await withBeacons(page, sent), event).map(e => e[field]), { timeout: 30_000 })
      .toEqual([failure]);
    const all = await withBeacons(page, sent);
    expect(all.filter(e => ["import_game", "load_saved", "store_refused"].includes(e.event))).toEqual([]);
  }

  /** The Review tab's form, with a PTN record sent. */
  async function paste(page: Page) {
    await reviewTab(page);
    await page.getByLabel("A link to a game, or a game record").fill(THREE_MOVES);
    await page.getByRole("button", { name: "Review", exact: true }).click();
  }

  test("the Review tab's paste of a PTN record: the fault as before, then the review with the fault's line",
       async ({ page }) => {
    await faultWrites(page);
    await paste(page);
    const id = await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
    // A load of the page loses the tab's memory: the store opened, so the review gives no refusal
    await page.reload();
    await expect(page.getByText(/^This browser has no game/))
      .toHaveText(`This browser has no game ${id}.`, { timeout: 60_000 });
  });

  test("the import page's review of a tool's game: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await page.goto(atMistak("/import#" + new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION),
                                                                site: "playtak.com", record: THREE_MOVES })));
    // The engine's rules check the record before the choice
    const review = page.getByRole("button", { name: "Review the game" });
    await expect(review).toBeEnabled({ timeout: 120_000 });
    await review.click();
    await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
  });

  test("a shared review: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await page.goto(atMistak(`/review#packed=${packed}`));
    await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Review it" }).click();
    await expectFaultReview(page);
    await expectReported(page, "load_failed", "rejected");
  });

  test("the control: a refusal sends store_refused once, with why", async ({ page }) => {
    await blockStorage(page);
    await paste(page);
    await expectTabReview(page, "blocked");
    await expect.poll(async () => named(await withBeacons(page, sent), "store_refused"), { timeout: 30_000 })
      .toEqual([{ store_failure: "blocked" }]);
  });
});
