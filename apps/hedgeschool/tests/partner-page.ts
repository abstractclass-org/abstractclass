// A partner site's page that sends a kept review (Hedge School's design 18), for the specs of a game that the browser
// does not keep: keep-failure.spec.ts and partner-keep-failure.spec.ts. Playwright's routes serve the page: no request
// goes to the partner's site.
import type { BrowserContext, Page } from "@playwright/test";

/** Serves each page of the partner's origin `partner` in `context`. */
export const servePartner = (context: BrowserContext, partner: string) => context.route(`${partner}/**`, route =>
  route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The partner's page</title>" }));

/** Opens a review that the partner kept: `page` goes to the partner's page (servePartner), which opens the review's
 *  `address` with window.open, and sends the review file's text `file` when the review asks for it. `messages`: the
 *  start of the site's messages' names (partners.ts, PartnerSite's `messages`). Answers the review's page, a new tab. */
export async function openKeptReview(page: Page, partner: string,
                                     review: { address: string; file: string; messages: string }): Promise<Page> {
  await page.goto(`${partner}/kept`);
  const [arrival] = await Promise.all([
    page.context().waitForEvent("page"),
    page.evaluate(([file, address, messages]) => {
      addEventListener("message", event => {
        if (event.data?.type === `${messages}:ready`) {
          (event.source as Window).postMessage({ type: `${messages}:review`, protocol: 1, review: file }, event.origin);
        }
      });
      open(address);
    }, [review.file, review.address, review.messages] as const),
  ]);
  return arrival;
}
