// Mistak's review page before its code runs (its design 34, "The review"; Hedge School's design 22, "Its first
// paint"), as cyanotype-review-early.spec.ts checks Cyanotype's, on Mistak's preview (MISTAK_BASE_URL). Three cases
// hold every script of the page, so the prerendered page and the script in its head (apps/mistak/src/lib/review/
// pageMarks.ts) act alone:
// - the marks before the first paint: an address that names a game (a kept game, a shared review or a partner's kept
//   review) shows the line "Reading the game with the engine's rules…" in place of the Review tab, any other shows the
//   Review tab, and a last review kept in this browser keeps the room of "Continue your last review". Mistak takes no
//   older address (a tool's `#tool=`), so that case is Hedge School's alone.
// - a review file chosen before the page's code runs: the case then lets the code run, and the Review tab reads the
//   file once it opens.
// One case holds nothing: an address with an empty game id (`#game=`) names no game, so the Review tab shows.
// The cases skip, with a message, when MISTAK_BASE_URL gives no preview. Run:
// npx playwright test tests/mistak-review-early.spec.ts --project=chromium, with MISTAK_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput } from "./review-file.ts";
import { holdScripts, lastRoom, openHeldReview } from "./script-hold.ts";
import { LAST_REVIEW_KEY } from "../../mistak/src/lib/site.ts";
import { MISTAK, MISTAK_REVIEW, NO_MISTAK, atMistak, keepEngineOff } from "./mistak-review.ts";
import { declineMistakGames } from "./mistak-consent.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

const heading = (page: Page) => page.getByRole("heading", { name: "Review your Tak game" });
const reading = (page: Page) => page.getByText("Reading the game with the engine's rules…");

test.beforeEach(() => { test.skip(!MISTAK, NO_MISTAK); });

test("before the page's code runs, an address that names a game shows the line, and any other the Review tab",
     async ({ page }) => {
  const hold = await holdScripts(page); // never released: the page's code does not run
  for (const address of ["/review#game=g1", "/review#packed=AbC",
                         `/review#${new URLSearchParams({ from: "https://www.example.org" })}`]) {
    await openHeldReview(page, hold, atMistak(address));
    await expect(reading(page), address).toBeVisible();
    await expect(heading(page), address).toBeHidden();
  }
  for (const address of ["/review", "/review#game=", `/review#${new URLSearchParams({ record: "1. a1 e5 *" })}`]) {
    await openHeldReview(page, hold, atMistak(address));
    await expect(heading(page), address).toBeVisible();
    await expect(reading(page), address).toBeHidden();
    // No last review kept: no room, not an invisible one either. Its row is in the page and has no box
    expect(await lastRoom(page).boundingBox(), address).toBeNull();
  }
});

test("before the page's code runs, a last review kept in this browser keeps the room of its link", async ({ page }) => {
  await keepBefore(page, LAST_REVIEW_KEY, { id: "g1" }); // the head's script reads only whether the key holds a value
  await openHeldReview(page, await holdScripts(page), atMistak("/review"));
  await expect(heading(page)).toBeVisible();
  // The row keeps its height and shows nothing (`invisible`): its text has a box, above the heading. A row with no room
  // is not visible either, so the box is read after that check, when the page has its styles
  await expect(lastRoom(page)).not.toBeVisible();
  const room = await lastRoom(page).boundingBox(), top = await heading(page).boundingBox();
  expect(room?.height).toBeGreaterThan(0);
  expect(room!.y).toBeLessThan(top!.y);
});

test("an address with an empty game id gets the Review tab once the page's code runs", async ({ page }) => {
  await page.goto(atMistak("/review#game="));
  await expect(heading(page)).toBeVisible({ timeout: 60_000 });
  // The tab has read the browser's games: the page's code has run, so this waits as long as the other cases' waits for it
  await expect(page.locator("footer")).toBeVisible({ timeout: 60_000 });
  await expect(reading(page)).toBeHidden();
});

test("a review file chosen before the page's code runs loads once the tab opens", async ({ page }) => {
  await keepEngineOff(page); // nothing searches
  const hold = await holdScripts(page);
  await openHeldReview(page, hold, atMistak("/review"));
  const input = fileInput(page);
  await input.setInputFiles(MISTAK_REVIEW);
  await expect(input).not.toHaveAttribute("data-ready"); // the tab has not opened: its code waits
  hold.release();
  await page.waitForURL(/#game=/, { timeout: 60_000 });
  // The file's review opens, from its results
  await expect(page.getByText(/^Review done|^Reviewed on /)).toBeVisible({ timeout: 120_000 });
});
