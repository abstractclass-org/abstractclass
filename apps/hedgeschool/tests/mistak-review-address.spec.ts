// An address pasted in the address bar over Mistak's open review page (apps/mistak/src/routes/review/+page.svelte,
// `otherGame`), as review-address.spec.ts checks Hedge School's, on Mistak's preview (MISTAK_BASE_URL): a change of the
// part after the `#` alone, which loads no page. The page opens it as on a fresh load:
// - a shared review (`#packed=`): the arrival step, then the review;
// - a kept game (`#game=`): its review;
// - a record (`#record=`): the Review tab. Mistak's review page takes no record: only its import page does.
// Mistak takes no older tool's address (`#tool=`), so that case is Hedge School's alone. The game is the stored
// review's test game (mistak-review.ts), with the engine off. The cases skip, with a message, when MISTAK_BASE_URL
// gives no preview. Run: npx playwright test tests/mistak-review-address.spec.ts --project=chromium, with
// MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { fileInput } from "./review-file.ts";
import { encodeShare } from "../../mistak/src/lib/game/share.ts";
import { parseRecord, playerNames } from "../../mistak/src/lib/game/record.ts";
import { MISTAK, NO_MISTAK, atMistak, keepEngineOff, readMistakReview } from "./mistak-review.ts";

const { record: text } = readMistakReview();
const record = parseRecord(text);
const names = playerNames(record.tags);
// The link holds no engine results. A network and an engine that the site lacks: the review uses the browser's.
const packed = encodeShare({ module: "00000000", model: "00000000", visits: 512, tags: record.tags, moves: record.moves,
                             branches: [] });

test.beforeEach(async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await keepEngineOff(page);
});

/** The Review tab, once the page has chosen it (ReviewHome.svelte, `data-ready`): its code listens to the address. */
async function reviewTab(page: Page) {
  await page.goto(atMistak("/review"));
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
}

/** Puts `hash` after the address's `#`, as a link pasted in the address bar over the page does: no page loads. */
const paste = (page: Page, hash: string) => page.evaluate(h => { location.hash = h; }, hash);

/** The review of the game kept from the link: its id. */
async function reviewOpens(page: Page): Promise<string> {
  await expect(page).toHaveURL(url => url.pathname === "/review" && /^#game=[\w-]+$/.test(url.hash), { timeout: 60_000 });
  await expect(page).toHaveTitle("Game review · Mistak");
  await expect(page.getByText(names.blue).first()).toBeVisible({ timeout: 60_000 });
  return new URL(page.url()).hash.slice("#game=".length);
}

/** The Review tab shows: its heading and its title. */
async function reviewTabShows(page: Page) {
  await expect(page.getByRole("heading", { name: "Review your Tak game" })).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveTitle("Review a game · Mistak");
}

test("a shared review and a kept game pasted over the Review tab open as on a fresh load", async ({ page }) => {
  await reviewTab(page);
  await paste(page, `packed=${packed}`);
  await expect(page.getByRole("heading", { name: "A shared review" })).toBeVisible({ timeout: 60_000 });
  await expect(page).toHaveURL(url => url.pathname === "/review" && !url.hash); // the game left the address
  await page.getByRole("button", { name: "Review it" }).click();
  const id = await reviewOpens(page);

  await reviewTab(page);
  await paste(page, `game=${id}`);
  await reviewOpens(page);
});

test("a record pasted over the Review tab or over a review gets the Review tab, as on a fresh load", async ({ page }) => {
  const hash = new URLSearchParams({ record: text }).toString();
  await page.goto(atMistak(`/review#${hash}`)); // a fresh load
  await reviewTabShows(page);

  await reviewTab(page);
  await paste(page, hash);
  await reviewTabShows(page);

  await paste(page, `packed=${packed}`); // over the Review tab, with the record still in the address
  await page.getByRole("button", { name: "Review it" }).click({ timeout: 60_000 });
  await reviewOpens(page);
  await paste(page, hash);
  await reviewTabShows(page);
});
