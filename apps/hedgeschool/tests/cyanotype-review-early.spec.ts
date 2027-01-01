// Cyanotype's review page before its code runs, as Hedge School's (its design 22, "Its first paint", and
// review-file.spec.ts), on its preview (CYANOTYPE_BASE_URL). Three cases hold every script of the page, so the
// prerendered page and the script in its head (apps/cyanotype/src/lib/review/pageMarks.ts) act alone:
// - the marks before the first paint: an address that names a game shows the line "Reading the game with the engine's
//   rules…" in place of the Review tab, any other shows the Review tab, and a last review kept in this browser keeps
//   the room of "Continue your last review".
// - a review file chosen before the page's code runs: the case then lets the code run, and the Review tab reads the
//   file once it opens. This case needs the engine's files, and skips, with a message, when the preview has none.
// One case holds nothing: an address with an empty game id (`#game=`) names no game, so the Review tab shows.
// Run: npx playwright test tests/cyanotype-review-early.spec.ts, with CYANOTYPE_BASE_URL.
import { expect, test, type Page } from "./page-log.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { keepBefore } from "./keep-before.ts";
import { fileInput } from "./review-file.ts";
import { holdScripts, lastRoom, openHeldReview } from "./script-hold.ts";
import { ENGINE_KEY, LAST_REVIEW_KEY } from "../../cyanotype/src/lib/site.ts";
import { CYANOTYPE, LITE, STORED, noReview } from "./cyanotype-review.ts";

const atCyanotype = (address: string) => new URL(address, CYANOTYPE).href;
const heading = (page: Page) => page.getByRole("heading", { name: "Review your Blueprints game" });
const reading = (page: Page) => page.getByText("Reading the game with the engine's rules…");

// The visitor's Decline of the practice games' link: the consent banner would cover the page (cyanotype-consent.ts).
test.beforeEach(async ({ context }) => { await declineGames(context); });

test("before the page's code runs, an address that names a game shows the line, and any other the Review tab",
     async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  const hold = await holdScripts(page); // never released: the page's code does not run
  for (const address of ["/review#game=g1", "/review#packed=AbC",
                         `/review#${new URLSearchParams({ from: "https://www.example.org" })}`]) {
    await openHeldReview(page, hold, atCyanotype(address));
    await expect(reading(page), address).toBeVisible();
    await expect(heading(page), address).toBeHidden();
  }
  for (const address of ["/review", "/review#game=", `/review#${new URLSearchParams({ record: "1. 2@1,-5 *" })}`]) {
    await openHeldReview(page, hold, atCyanotype(address));
    await expect(heading(page), address).toBeVisible();
    await expect(reading(page), address).toBeHidden();
    // No last review kept: no room, not an invisible one either. Its row is in the page and has no box
    expect(await lastRoom(page).boundingBox(), address).toBeNull();
  }
});

test("before the page's code runs, a last review kept in this browser keeps the room of its link", async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await keepBefore(page, LAST_REVIEW_KEY, { id: "g1" }); // the head's script reads only whether the key holds a value
  await openHeldReview(page, await holdScripts(page), atCyanotype("/review"));
  await expect(heading(page)).toBeVisible();
  // The row keeps its height and shows nothing (`invisible`): its text has a box, above the heading. A row with no room
  // is not visible either, so the box is read after that check, when the page has its styles
  await expect(lastRoom(page)).not.toBeVisible();
  const room = await lastRoom(page).boundingBox(), top = await heading(page).boundingBox();
  expect(room?.height).toBeGreaterThan(0);
  expect(room!.y).toBeLessThan(top!.y);
});

test("an address with an empty game id gets the Review tab once the page's code runs, as on Hedge School",
     async ({ page }) => {
  test.skip(!CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
  await page.goto(new URL("/review#game=", CYANOTYPE).href);
  await expect(heading(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("footer")).toBeVisible({ timeout: 60_000 }); // the tab has read the browser's games
  await expect(reading(page)).toBeHidden();
});

test("a review file chosen before the page's code runs loads once the tab opens", async ({ page }) => {
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await keepBefore(page, ENGINE_KEY, { on: false, ...LITE }); // the engine off: nothing searches
  const hold = await holdScripts(page);
  await openHeldReview(page, hold, atCyanotype("/review"));
  const input = fileInput(page);
  await input.setInputFiles(STORED);
  await expect(input).not.toHaveAttribute("data-ready"); // the tab has not opened: its code waits
  hold.release();
  await page.waitForURL(/#game=/, { timeout: 60_000 });
});
