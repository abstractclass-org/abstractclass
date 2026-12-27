// A game that the browser refuses to keep, on each of Hedge School's ways in that keep a game, other than the review
// file (review-file.spec.ts): the Review tab's paste (ReviewTab.svelte), and the arrival step (Arrival.svelte, design
// 22) on the import page, for a tool's game, and on the review, for a shared review (`#packed=`) and for a review that
// a partner kept (`#from=`). The tab's memory holds the game, so its review opens, with the line that says that this
// tab alone holds it (not-kept.ts, expectTabReview), for blocked site data and for a full store. A load of the page
// then loses it: the review says why. A fault of the store (each write fails for another reason, not-kept.ts,
// faultWrites) keeps the game in the tab's memory too, on these ways and the review file's: the page reports the fault
// as it always did (the same event, import_failed or load_failed, once, and no store_refused, which counts refusals
// alone), then the review opens with the fault's line (expectFaultReview). A value that the browser cannot copy
// (uncopyableWrites) keeps nothing, not even in the tab: the line as before, no review, and one console error. While
// an older tab blocks the store (olderTab), the store can hold games. Its two cases check what the page says, that the
// store does not stay open once the older tab closes, and that the help opens a kept game. The game
// is the layout test's (tests/fixtures/hedgefund-review.json), with the engine's search off. Each test opens a fresh
// browser context, so its store starts empty. Run: npx playwright test tests/keep-failure.spec.ts --project=chromium.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { fileInput } from "./review-file.ts";
import { keepAll } from "./keep-before.ts";
import { FAULT, NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultReview, expectReported, expectTabReview,
         failAfterLoad, failBeforeLoad, faultWrites, keepInOlderTab, laterOpen, missingText, olderTab,
         uncopyableWrites } from "./not-kept.ts";
import { openKeptReview, servePartner } from "./partner-page.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { paths } from "./start-moves.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { STORES, VERSION } from "../../../packages/storage/src/db.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
const file = readFileSync(FIXTURE, "utf8");
const { record: text }: { record: string } = JSON.parse(file);
const record = parseRecord(text);
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });
/** The partner site (src/lib/game/partners.ts), whose page the test serves at its address. */
const PARTNER = "https://www.enclosuregame.com";
/** Opens the review that the partner kept (partner-page.ts), from the partner's page in `page`: the review's page. */
const openKept = (page: Page, baseURL: string | undefined) => openKeptReview(page, PARTNER, {
  address: new URL("/review#" + new URLSearchParams({ from: PARTNER }), baseURL).href, file, messages: "hedge-school",
});

// Before each page of the context loads (the partner's page opens the review in a new tab): the visitor has answered
// the consent notice, which covers the page's foot until they choose, and the engine's search is off.
test.beforeEach(({ context }) => keepAll(context, { [CONSENT_KEY]: { games: "denied" }, [ENGINE_KEY]: { on: false } }));

for (const failure of STORE_FAILURES) {
  test.describe(NOT_KEPT[failure].title, () => {
    test("the Review tab's paste opens the review, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto("/review");
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByLabel("A game record").fill(text);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, failure);
      // A load of the page loses the tab's memory: the review says that this browser has no game, and why
      await page.reload();
      await expect(page.getByText(/^This browser has no game/)).toHaveText(
        failure === "blocked" ? missingText(id, failure, " Import it in the Review tab.")
          : `This browser has no game ${id}. Import it in the Review tab.`, { timeout: 60_000 });
    });

    test("the import page's review of a tool's game opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto("/import#" + new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "meaf.us",
                                                         record: text }));
      const review = page.getByRole("button", { name: "Review the game" });
      await expect(review).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await review.click();
      await expectTabReview(page, failure);
    });

    test("a shared review that the browser refuses opens, which this tab alone holds", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto(`/review#packed=${packed}`);
      await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByRole("button", { name: "Review it" }).click();
      await expectTabReview(page, failure);
    });

    test("a review that the partner kept, which the browser refuses, opens, which this tab alone holds",
         async ({ page, context, baseURL }) => {
      await failBeforeLoad(failure, context); // the partner's page opens the review in a new tab
      await servePartner(context, PARTNER);
      if (failure === "full") {
        await page.goto("/review"); // the site's database, as a player's browser has it
        await failAfterLoad(failure, page);
      }
      await expectTabReview(await openKept(page, baseURL), failure);
    });
  });
}

test.describe(NOT_KEPT.otherTab.title, () => {
  // Each case opens the store once while the older tab is open: the browser fires `blocked` at the first open alone. A
  // later one waits behind it with no event, until the page's own limit (newer-tab.spec.ts)
  test("the paste's review says to close the other tabs, and the late store does not stay open", async ({ page, context }) => {
    const older = await olderTab(context);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(text);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expectTabReview(page, "otherTab");
    await older.close();
    // The browser now opens the store for the page, whose tab holds the game: the page upgrades it and closes it
    expect(await laterOpen(context)).toEqual({ from: VERSION, stores: Object.values(STORES).sort() });
    await expectTabReview(page, "otherTab");
  });

  test("a kept game's address says that the page cannot look for it, with no import, and its help opens the game",
       async ({ page, context }) => {
    const older = await olderTab(context), id = "kept-game", words = page.getByText(/^This (page|browser) .* game/);
    await keepInOlderTab(older, id, text);
    await page.goto(`/review#game=${id}`);
    await expect(words).toHaveText(missingText(id, "otherTab"), { timeout: 60_000 });
    await older.close();
    await page.reload();
    await expect.poll(async () => (await paths(page)).length, { timeout: 60_000 }).toBeGreaterThan(1);
    await expect(page.locator("[data-tab-only]")).toHaveCount(0);
  });
});

test.describe("a fault of the store", () => {
  lookLikeAVisitor();
  let sent: Sent[];
  test.beforeEach(async ({ context }) => {
    sent = await answerPostHog(context);
    await keepBeacons(context);
  });

  test("the Review tab's paste: the fault as before, then the review with the fault's line", async ({ page }) => {
    await faultWrites(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(text);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    const id = await expectFaultReview(page);
    await expectReported(page, sent, "import_failed", "rejected");
    // A load of the page loses the tab's memory: the store opened, so the review gives no refusal
    await page.reload();
    await expect(page.getByText(/^This browser has no game/))
      .toHaveText(`This browser has no game ${id}. Import it in the Review tab.`, { timeout: 60_000 });
  });

  test("the Review tab's review file: the fault as before, then the review with the fault's line", async ({ page }) => {
    await faultWrites(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await fileInput(page).setInputFiles(FIXTURE);
    await expectFaultReview(page);
    await expectReported(page, sent, "load_failed", "rejected");
  });

  test("the import page's review of a tool's game: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    const tool = { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "meaf.us", record: text };
    await page.goto("/import#" + new URLSearchParams(tool));
    const review = page.getByRole("button", { name: "Review the game" });
    await expect(review).toBeVisible({ timeout: 60_000 });
    await review.click();
    await expectFaultReview(page);
    await expectReported(page, sent, "import_failed", "rejected");
  });

  test("a shared review: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await page.goto(`/review#packed=${packed}`);
    await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Review it" }).click();
    await expectFaultReview(page);
    await expectReported(page, sent, "load_failed", "rejected");
  });

  test("a review that the partner kept: the fault as before, then its review", async ({ page, context, baseURL }) => {
    await faultWrites(context); // the partner's page opens the review in a new tab
    await servePartner(context, PARTNER);
    const arrival = await openKept(page, baseURL);
    await expectFaultReview(arrival);
    await expectReported(arrival, sent, "load_failed", "rejected");
  });

  test("a value that the browser cannot copy keeps nothing: the line as before, no review, and one console error",
       async ({ page }) => {
    const copies: string[] = [];
    page.on("console", m => {
      if (m.type() === "error" && m.text().includes("a value the browser cannot copy")) copies.push(m.text());
    });
    await uncopyableWrites(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(text);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    // Not even the tab's memory holds the game: the reason and its help, and the Review tab stays
    await expect(page.getByRole("alert")).toHaveText(NOT_KEPT.blocked.why, { timeout: 60_000 });
    await expect(page.getByText(FAULT.help, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    await expect(page.locator("[data-tab-only]")).toHaveCount(0);
    await expectReported(page, sent, "import_failed", "rejected");
    expect(copies).toHaveLength(1);
  });

  test("the control: a refusal sends store_refused once, with why", async ({ page }) => {
    await blockStorage(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(text);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await expectTabReview(page, "blocked");
    await expect.poll(async () => named(await withBeacons(page, sent), "store_refused"), { timeout: 30_000 })
      .toEqual([{ store_failure: "blocked" }]);
  });
});
