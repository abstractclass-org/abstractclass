// A game that the browser refuses to keep, on Mistak's ways in that keep a game, as keep-failure.spec.ts checks Hedge
// School's, on its preview (MISTAK_BASE_URL): the Review tab's paste of a PTN record (ReviewHome.svelte), the import
// page's review of a tool's game (routes/import/+page.svelte) and a shared review (`#packed=`, SharedArrival.svelte).
// The tab's memory holds the game, so its review opens, with the line that says that this tab alone holds it
// (not-kept.ts, expectTabReview), for blocked site data and for a full store. A fault of the store (each write fails
// for another reason, not-kept.ts, faultWrites) keeps the game in the tab's memory too, on the same ways: the page
// reports the fault as it always did (the same event, import_failed or load_failed, once, and no store_refused, which
// counts refusals alone), then the review opens with the fault's line (expectFaultReview). A value that the browser
// cannot copy (uncopyableWrites) keeps nothing, not even in the tab: the Review tab stays, with why and the line that
// helps, and the console shows one error. A refusal sends store_refused (the control). After the Review tab's paste, a
// load of the page loses the tab's memory: the page says that this browser has no game, then gives the next step, a
// paragraph with a link to the Review tab (not-kept.ts, expectMissingGame). These cases run on check:all's build of
// Mistak, which has a made-up PostHog key (posthog.ts).
// The review file's cases are in mistak-review-file.spec.ts. A review that a partner kept (`#from=`,
// PartnerArrival.svelte) cannot reach the keep: Mistak has no partner site, so the page refuses the link before it asks
// for the review. Only a local build with VITE_PARTNER_TEST=1 takes a partner's page, and the suite does not run on it.
// The engine is off. The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run: npx playwright test
// tests/mistak-keep-failure.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { FAULT, NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultReview, expectMissingGame, expectReported,
         expectTabReview, failAfterLoad, failBeforeLoad, faultWrites, missingText,
         uncopyableWrites } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { MISTAK, NO_MISTAK, THREE_MOVES, atMistak, keepEngineOff, readMistakReview, reviewTab } from "./mistak-review.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { encodeShare } from "../../mistak/src/lib/game/share.ts";
import { parseRecord } from "../../mistak/src/lib/game/record.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

const record = parseRecord(readMistakReview().record);
/** The review page's next step for a game that this browser lacks. */
const NEXT = "You can paste a game's PTN in the Review tab.";
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });

test.beforeEach(async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await keepEngineOff(page);
});

/** The import page with a tool's game, once its button "Review the game" takes a click: the engine's rules check the
 *  record before the choice. Returns the button. */
async function openImport(page: Page) {
  await page.goto(atMistak("/import#" + new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION),
                                                              site: "playtak.com", record: THREE_MOVES })));
  const review = page.getByRole("button", { name: "Review the game" });
  await expect(review).toBeEnabled({ timeout: 120_000 });
  return review;
}

/** A shared review's page, once it offers the review. */
async function openShared(page: Page) {
  await page.goto(atMistak(`/review#packed=${packed}`));
  await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
}

for (const failure of STORE_FAILURES) {
  test.describe(NOT_KEPT[failure].title, () => {
    test("the Review tab's paste of a PTN record opens the review, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await reviewTab(page);
      await failAfterLoad(failure, page);
      await page.getByLabel("A link to a game, or a game record").fill(THREE_MOVES);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, failure);
      // A load of the page loses the tab's memory: the review says that this browser has no game, and why, then the
      // next step
      await page.reload();
      await expectMissingGame(page,
        failure === "blocked" ? missingText(id, failure) : `This browser has no game ${id}.`, NEXT);
    });

    test("the import page's review of a tool's game opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      const review = await openImport(page);
      await failAfterLoad(failure, page);
      await review.click();
      await expectTabReview(page, failure);
    });

    test("a shared review that the browser refuses opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await openShared(page);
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
    await expectReported(page, sent, "import_failed", "rejected");
    // A load of the page loses the tab's memory: the store opened, so the review gives no refusal
    await page.reload();
    await expectMissingGame(page, `This browser has no game ${id}.`, NEXT);
  });

  test("the import page's review of a tool's game: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await (await openImport(page)).click();
    await expectFaultReview(page);
    await expectReported(page, sent, "import_failed", "rejected");
  });

  test("a shared review: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await openShared(page);
    await page.getByRole("button", { name: "Review it" }).click();
    await expectFaultReview(page);
    await expectReported(page, sent, "load_failed", "rejected");
  });

  test("a value that the browser cannot copy keeps nothing: the line as before, no review, and one console error",
       async ({ page }) => {
    const copies: string[] = [];
    page.on("console", m => {
      if (m.type() === "error" && m.text().includes("a value the browser cannot copy")) copies.push(m.text());
    });
    await uncopyableWrites(page);
    await paste(page);
    // Not even the tab's memory holds the game: the reason and its help, and the Review tab stays
    await expect(page.getByRole("alert")).toHaveText(NOT_KEPT.blocked.why, { timeout: 60_000 });
    await expect(page.getByText(FAULT.help, { exact: true })).toBeVisible();
    await expectReported(page, sent, "import_failed", "rejected");
    // After the event, which goes as the paste fails: a review that opened then would show by now
    await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    await expect(page.locator("[data-tab-only]")).toHaveCount(0);
    expect(copies).toHaveLength(1);
  });

  test("the control: a refusal sends store_refused once, with why", async ({ page }) => {
    await blockStorage(page);
    await paste(page);
    await expectTabReview(page, "blocked");
    await expect.poll(async () => named(await withBeacons(page, sent), "store_refused"), { timeout: 30_000 })
      .toEqual([{ store_failure: "blocked" }]);
  });
});
