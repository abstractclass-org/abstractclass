// A game that the browser refuses to keep, on Cyanotype's ways in that keep a game, as keep-failure.spec.ts checks
// Hedge School's, on its preview (CYANOTYPE_BASE_URL): the Review tab's paste (ReviewHome.svelte) and a shared review
// (`#packed=`, SharedArrival.svelte). The tab's memory holds the game, so its review opens, with the line that says
// that this tab alone holds it (not-kept.ts, expectTabReview), for blocked site data and for a full store. A fault of
// the store (each write fails for another reason, not-kept.ts, faultWrites) keeps the game in the tab's memory too, on
// these ways and on the import page's review of a tool's game (routes/import/+page.svelte): the page reports the fault
// as it always did (the same event, import_failed or load_failed, once, and no store_refused, which counts refusals
// alone), then the review opens with the fault's line (expectFaultReview). A value that the browser cannot copy
// (uncopyableWrites) keeps nothing, not even in the tab: the line as before, no review, and one console error. A
// refusal sends store_refused (the control). After the Review tab's paste, a load of the page loses the tab's memory:
// the page says that this browser has no game, then gives the next step, a paragraph with a link to the Review tab
// (expectMissingGame).
// These cases run on check:all's build of Cyanotype, which has a made-up PostHog key (posthog.ts). The review file's
// cases are in cyanotype-review-file.spec.ts, and the import page's refusals in cyanotype-import.spec.ts. A review that
// a partner kept (`#from=`, PartnerArrival.svelte) cannot reach the keep: Cyanotype has no partner site, so the page
// refuses the link before it asks for the review (cyanotype-import.spec.ts checks that refusal). Only the partners'
// test build (VITE_PARTNER_TEST=1) takes a partner's page, and the suite does not run on it. The game is the review's
// test game (cyanotype-review.ts), with the engine off. The cases skip, with a message, when the preview has no engine
// files. Run: npx playwright test tests/cyanotype-keep-failure.spec.ts --project=chromium, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { CYANOTYPE, LITE, noReview, openReviewTab, pasteRecord, testRecord, toolLink } from "./cyanotype-review.ts";
import { FAULT, NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultReview, expectTabReview, failAfterLoad,
         failBeforeLoad, faultWrites, missingText, uncopyableWrites } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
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

/** The import page with a tool's game, once its button "Review the game" takes a click: the engine's rules check the
 *  record before the choice. Returns the button. */
async function openImport(page: Page) {
  await page.goto(toolLink());
  const review = page.getByRole("button", { name: "Review the game" });
  await expect(review).toBeEnabled({ timeout: 120_000 });
  return review;
}

/** The review of a game that this browser lacks: the line that says so, `line`, then the next step, a paragraph with
 *  a link to the Review tab, as on Mistak's page. */
async function expectMissingGame(page: Page, line: string) {
  await expect(page.getByText(/^This browser has no game/)).toHaveText(line, { timeout: 60_000 });
  const next = page.getByText(/^You can paste/);
  await expect(next).toHaveText("You can paste a game record in the Review tab.");
  await expect(next.getByRole("link", { name: "Review tab", exact: true })).toHaveAttribute("href", "/review");
}

/** A shared review's page, once it offers the review. */
async function openShared(page: Page) {
  await page.goto(new URL(`/review#packed=${packed}`, CYANOTYPE).href);
  await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
}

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
      await expectMissingGame(page,
        failure === "blocked" ? missingText(id, failure) : `This browser has no game ${id}.`);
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

  /** The way in's report, as before the tab's memory: its one event `event` with `failure` (Hedge School's design 17),
   *  no event of a way in that kept its game, and no store_refused, which counts the browser's refusals alone. */
  async function expectReported(page: Page, event: "import_failed" | "load_failed", failure: string) {
    const field = event === "import_failed" ? "import_failure" : "load_failure";
    await expect.poll(async () => named(await withBeacons(page, sent), event).map(e => e[field]), { timeout: 30_000 })
      .toEqual([failure]);
    const all = await withBeacons(page, sent);
    expect(all.filter(e => ["import_game", "load_saved", "store_refused"].includes(e.event))).toEqual([]);
  }

  test("the Review tab's paste: the fault as before, then the review with the fault's line", async ({ page }) => {
    await faultWrites(page);
    await pasteRecord(page, testRecord());
    const id = await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
    // A load of the page loses the tab's memory: the store opened, so the review gives no refusal
    await page.reload();
    await expectMissingGame(page, `This browser has no game ${id}.`);
  });

  test("the import page's review of a tool's game: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await (await openImport(page)).click();
    await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
  });

  test("a shared review: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await openShared(page);
    await page.getByRole("button", { name: "Review it" }).click();
    await expectFaultReview(page);
    await expectReported(page, "load_failed", "rejected");
  });

  test("a value that the browser cannot copy keeps nothing: the line as before, no review, and one console error",
       async ({ page }) => {
    const copies: string[] = [];
    page.on("console", m => {
      if (m.type() === "error" && m.text().includes("a value the browser cannot copy")) copies.push(m.text());
    });
    await uncopyableWrites(page);
    await pasteRecord(page, testRecord());
    // Not even the tab's memory holds the game: the reason and its help, and the Review tab stays
    await expect(page.getByRole("alert")).toHaveText(NOT_KEPT.blocked.why, { timeout: 60_000 });
    await expect(page.getByText(FAULT.help, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    await expect(page.locator("[data-tab-only]")).toHaveCount(0);
    await expectReported(page, "import_failed", "rejected");
    expect(copies).toHaveLength(1);
  });

  test("the control: a refusal sends store_refused once, with why", async ({ page }) => {
    await blockStorage(page);
    await pasteRecord(page, testRecord());
    await expectTabReview(page, "blocked");
    await expect.poll(async () => named(await withBeacons(page, sent), "store_refused"), { timeout: 30_000 })
      .toEqual([{ store_failure: "blocked" }]);
  });
});
