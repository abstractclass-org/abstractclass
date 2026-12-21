// A game that the browser refuses to keep, on each of Hedge School's ways in that keep a game, other than the review
// file (review-file.spec.ts): the Review tab's paste (ReviewHome.svelte), and the arrival step (Arrival.svelte, design
// 22) on the import page, for a tool's game, and on the review, for a shared review (`#packed=`) and for a review that
// a partner kept (`#from=`). The tab's memory holds the game, so its review opens, with the line that says that this
// tab alone holds it (not-kept.ts, expectTabReview), for blocked site data and for a full store. A load of the page
// then loses it: the review says why. A fault of the store (each write fails for another reason, not-kept.ts,
// faultWrites) keeps the game in the tab's memory too, on these ways and the review file's: the page reports the fault
// as it always did (the same event, import_failed or load_failed, once, and no store_refused, which counts refusals
// alone), then the review opens with the fault's line (expectFaultReview). A value that the browser cannot copy
// (uncopyableWrites) keeps nothing, not even in the tab: the line as before, no review, and one console error. The game
// is the layout test's (tests/fixtures/hedgefund-review.json), with the engine's search off. Each test opens a fresh
// browser context, so its store starts empty. Run: npx playwright test tests/keep-failure.spec.ts --project=chromium.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { fileInput } from "./review-file.ts";
import { FAULT, NOT_KEPT, STORE_FAILURES, blockStorage, expectFaultReview, expectTabReview, failAfterLoad,
         failBeforeLoad, faultWrites, missingText, uncopyableWrites } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, named, withBeacons, type Sent } from "./posthog.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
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

// Before each page of the context loads (the partner's page opens the review in a new tab): the visitor has answered
// the consent notice, which covers the page's foot until they choose, and the engine's search is off.
test.beforeEach(({ context }) => context.addInitScript(([consent, engine]) => {
  try {
    localStorage.setItem(consent, JSON.stringify({ games: "denied" }));
    localStorage.setItem(engine, JSON.stringify({ on: false }));
  } catch { /* about:blank has no storage */ }
}, [CONSENT_KEY, ENGINE_KEY]));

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
      // The partner's page (design 18): it opens the review with window.open, and sends the review file when the review
      // asks for it.
      await context.route(`${PARTNER}/**`, route =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The partner's page</title>" }));
      if (failure === "full") {
        await page.goto("/review"); // the site's database, as a player's browser has it
        await failAfterLoad(failure, page);
      }
      await page.goto(`${PARTNER}/kept`);
      const review = new URL("/review#" + new URLSearchParams({ from: PARTNER }), baseURL).href;
      const [arrival] = await Promise.all([
        context.waitForEvent("page"),
        page.evaluate(([file, address]) => {
          addEventListener("message", event => {
            if (event.data?.type === "hedge-school:ready") {
              (event.source as Window).postMessage({ type: "hedge-school:review", protocol: 1, review: file }, event.origin);
            }
          });
          open(address);
        }, [file, review] as const),
      ]);
      await expectTabReview(arrival, failure);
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

  /** The way in's report, as before the tab's memory: its one event `event` with `failure` (design 17), no event of
   *  a way in that kept its game, and no store_refused, which counts the browser's refusals alone. */
  async function expectReported(page: Page, event: "import_failed" | "load_failed", failure: string) {
    const field = event === "import_failed" ? "import_failure" : "load_failure";
    await expect.poll(async () => named(await withBeacons(page, sent), event).map(e => e[field]), { timeout: 30_000 })
      .toEqual([failure]);
    const all = await withBeacons(page, sent);
    expect(all.filter(e => ["import_game", "load_saved", "store_refused"].includes(e.event))).toEqual([]);
  }

  test("the Review tab's paste: the fault as before, then the review with the fault's line", async ({ page }) => {
    await faultWrites(page);
    await page.goto("/review");
    await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
    await page.getByLabel("A game record").fill(text);
    await page.getByRole("button", { name: "Review", exact: true }).click();
    const id = await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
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
    await expectReported(page, "load_failed", "rejected");
  });

  test("the import page's review of a tool's game: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    const tool = { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "meaf.us", record: text };
    await page.goto("/import#" + new URLSearchParams(tool));
    const review = page.getByRole("button", { name: "Review the game" });
    await expect(review).toBeVisible({ timeout: 60_000 });
    await review.click();
    await expectFaultReview(page);
    await expectReported(page, "import_failed", "rejected");
  });

  test("a shared review: the fault as before, then its review", async ({ page }) => {
    await faultWrites(page);
    await page.goto(`/review#packed=${packed}`);
    await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Review it" }).click();
    await expectFaultReview(page);
    await expectReported(page, "load_failed", "rejected");
  });

  test("a review that the partner kept: the fault as before, then its review", async ({ page, context, baseURL }) => {
    await faultWrites(context); // the partner's page opens the review in a new tab
    await context.route(`${PARTNER}/**`, route =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The partner's page</title>" }));
    await page.goto(`${PARTNER}/kept`);
    const review = new URL("/review#" + new URLSearchParams({ from: PARTNER }), baseURL).href;
    const [arrival] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(([file, address]) => {
        addEventListener("message", event => {
          if (event.data?.type === "hedge-school:ready") {
            (event.source as Window).postMessage({ type: "hedge-school:review", protocol: 1, review: file },
                                                  event.origin);
          }
        });
        open(address);
      }, [file, review] as const),
    ]);
    await expectFaultReview(arrival);
    await expectReported(arrival, "load_failed", "rejected");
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
    await expectReported(page, "import_failed", "rejected");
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
