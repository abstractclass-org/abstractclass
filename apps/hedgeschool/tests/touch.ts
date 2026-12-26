// What the specs of a touch screen share: the phone, a touch with CDP touch events, and a flag for what shows at any
// moment. It also opens the reviews of Hedge School and Cyanotype from stored results, with the engine off. Some cases
// check only that something did not show. They would pass with a touch that went nowhere, so such a touch fails.
import { declineGames } from "./cyanotype-consent.ts";
import { noReview, reviewTestGame } from "./cyanotype-review.ts";
import { expect, type Locator, type Page } from "./page-log.ts";
import { openReviewFile } from "./review-file.ts";

/** A phone's touch context, for `test.use`. */
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
/** How long a tap and a long press hold, and how long the cases wait after a release. The wait is longer than a
 *  preview's end (120 ms, PREVIEW_END_MS) and the double-tap's wait. */
export const TAP_MS = 60, HOLD_MS = 700, SETTLE_MS = 600;
/** How long a long press holds that opens a menu (design 07, item 12). The menu opens 700 ms after the press, and a
 *  release before that stops it (bits-ui's menu.svelte.js). So HOLD_MS leaves no room, by that code: no run has shown a
 *  menu that stayed closed. After 900 ms, Chromium's touch emulation also clicks at the release (ReviewView.svelte,
 *  clickGuard). The cases check that this click does nothing. */
export const CLICK_HOLD_MS = 900;

/** A touch on the middle of `target`, or on a place in it (a share of its width and height), with CDP touch events:
 *  touchStart, `hold` ms, touchEnd. It fails when the target gets no touchstart. The listener for it is passive, so it
 *  cannot hold back what the browser does with the touch. */
export async function touchOn(page: Page, target: Locator, hold: number, at = { x: 0.5, y: 0.5 }) {
  await target.scrollIntoViewIfNeeded();
  const got = await target.evaluateHandle(el => {
    const got = { touch: false };
    el.addEventListener("touchstart", () => { got.touch = true; }, { capture: true, once: true, passive: true });
    return got;
  });
  const box = (await target.boundingBox())!, x = box.x + box.width * at.x, y = box.y + box.height * at.y;
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    await page.waitForTimeout(hold);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally { await cdp.detach(); }
  await expect.poll(() => got.evaluate(g => g.touch), { message: "the touch reaches its target" }).toBe(true);
}

/** Watches the page from now on for an element that the selector `what` matches, or for a text of the page that the
 *  pattern `what` matches, at any moment: a flag that the page keeps, with one observer. A browser sends the mouse
 *  events of a touch after its release, and a part that listens to them shows its hover then. Where a later mouseleave
 *  comes (a menu that opened makes the pointer leave a move), the hover ends within a moment, so a look after a wait
 *  would miss it. */
export const watch = (page: Page, what: string | RegExp) => page.evaluate(what => {
  const w = window as unknown as { __seen: boolean; __watch?: MutationObserver };
  const look = () => {
    if (typeof what === "string" ? document.querySelector(what) : what.test(document.body.textContent ?? ""))
      w.__seen = true;
  };
  w.__seen = false;
  w.__watch?.disconnect();
  w.__watch = new MutationObserver(look);
  w.__watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  look();
}, what);
/** Whether it showed since `watch`. */
export const seen = (page: Page) => page.evaluate(() => (window as unknown as { __seen: boolean }).__seen);

/** What a case needs of a site: how to open its review, with the display settings `display` or the site's own, and why
 *  its cases skip, if they do. */
export interface ReviewSite {
  name: string;
  open: (page: Page, display?: object) => Promise<void>;
  skipped?: (page: Page) => Promise<string>;
}
export const HEDGE_SCHOOL_REVIEW: ReviewSite = {
  name: "Hedge School",
  open: (page, display) => openReviewFile(page, "tests/fixtures/hedgefund-review.json",
                                          { engine: { on: false }, display, consent: { games: "denied" } }),
};
export const CYANOTYPE_REVIEW: ReviewSite = {
  name: "Cyanotype",
  skipped: noReview,
  async open(page, display) {
    await declineGames(page.context()); // the consent banner would cover the page (cyanotype-consent.ts)
    await reviewTestGame(page, display, { on: false });
  },
};
