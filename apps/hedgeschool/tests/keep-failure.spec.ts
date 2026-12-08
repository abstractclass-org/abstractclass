// A game that the browser does not keep, on each of Hedge School's ways in that keep a game, other than the review file
// (review-file.spec.ts): the Review tab's paste (ReviewHome.svelte), and the arrival step (Arrival.svelte, design 22)
// on the import page, for a tool's game, and on the review, for a shared review (`#packed=`) and for a review that a
// partner kept (`#from=`). Each says why, then the line that helps (keepHelp, @abstractclass/analysis/games.ts), for
// blocked site data and for a full store (not-kept.ts). The game is the layout test's
// (tests/fixtures/hedgefund-review.json), with the engine's search off. Each test opens a fresh browser context, so its
// store starts empty. Run: npx playwright test tests/keep-failure.spec.ts --project=chromium.
import { readFileSync } from "node:fs";
import { expect, test } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput } from "./review-file.ts";
import { STORE_FAILURES, expectNotKept, failAfterLoad, failBeforeLoad } from "./not-kept.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { encodeShare } from "../src/lib/game/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { CONSENT_KEY, ENGINE_KEY } from "../src/lib/keys.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
const { record: text }: { record: string } = JSON.parse(readFileSync(FIXTURE, "utf8"));
const record = parseRecord(text);
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });
/** The partner site (src/lib/game/partners.ts), whose page the test serves at its address. */
const PARTNER = "https://www.enclosuregame.com";

test.beforeEach(async ({ page }) => {
  // The visitor has answered the consent notice, which covers the page's foot until they choose.
  await keepBefore(page, CONSENT_KEY, { games: "denied" });
  await keepBefore(page, ENGINE_KEY, { on: false });
});

for (const failure of STORE_FAILURES) {
  test.describe(`a ${failure === "blocked" ? "browser that keeps no site data" : "full store"}`, () => {
    test("the Review tab's paste says why, and what to do", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto("/review");
      await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByLabel("A game record").fill(text);
      await page.getByRole("button", { name: "Review", exact: true }).click();
      await expectNotKept(page, failure);
      await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    });

    test("the import page's review of a tool's game says why, and what to do", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto("/import#" + new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "meaf.us",
                                                         record: text }));
      const review = page.getByRole("button", { name: "Review the game" });
      await expect(review).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await review.click();
      await expectNotKept(page, failure, "Hedge School could not import the game: ");
      await expect(page).toHaveURL(url => url.pathname === "/import" && !url.hash);
    });

    test("a shared review that the browser does not keep: the page says why, and what to do", async ({ page }) => {
      await failBeforeLoad(failure, page);
      await page.goto(`/review#packed=${packed}`);
      await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
      await failAfterLoad(failure, page);
      await page.getByRole("button", { name: "Review it" }).click();
      await expectNotKept(page, failure, "Hedge School could not load the review: ");
      await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash);
    });

    test("a review that the partner kept, which the browser does not keep: the page says why, and what to do",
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
        }, [readFileSync(FIXTURE, "utf8"), review] as const),
      ]);
      await expectNotKept(arrival, failure, "Hedge School could not load the review: ");
      await expect(arrival).toHaveURL(url => url.pathname === "/review" && !url.hash);
    });
  });
}
