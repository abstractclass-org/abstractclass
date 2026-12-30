// A partner site's pages (Hedge School's design 18): the one that sends a kept review, and the save page, which takes a
// review. For the specs of the whole exchange (partner-exchange.spec.ts), of a game that the browser does not keep
// (keep-failure.spec.ts and partner-keep-failure.spec.ts) and of a review that does not load (load-failure.spec.ts).
// Playwright's routes serve the pages: no request goes to the partner's site.
import type { BrowserContext, Page } from "@playwright/test";

/** Serves each page of the partner's origin `partner` in `context`. */
export const servePartner = (context: BrowserContext, partner: string) => context.route(`${partner}/**`, route =>
  route.fulfill({ contentType: "text/html", body: "<!doctype html><title>The partner's page</title>" }));

/** Opens the review's `address` from the partner's page (servePartner), as window.open does: `page` goes to the
 *  partner's page, which sends `answer` when the review asks for its file, or nothing when it is null. `messages`: the
 *  start of the site's messages' names (partners.ts, PartnerSite's `messages`). Answers the review's page, a new tab. */
export async function openFromPartner(page: Page, partner: string, { address, messages, answer }:
                                      { address: string; messages: string; answer: object | null }): Promise<Page> {
  await page.goto(`${partner}/kept`);
  const [arrival] = await Promise.all([
    page.context().waitForEvent("page"),
    page.evaluate(([answer, address, ready]) => {
      addEventListener("message", event => {
        if (answer && event.data?.type === ready) (event.source as Window).postMessage(answer, event.origin);
      });
      open(address);
    }, [answer, address, `${messages}:ready`] as const),
  ]);
  return arrival;
}

/** The partner's answer that sends the review file's text `file`. */
export const keptReview = (messages: string, file: string) =>
  ({ type: `${messages}:review`, protocol: 1, review: file });

/** Opens a review that the partner kept (openFromPartner): its page sends the review file's text `file`. */
export const openKeptReview = (page: Page, partner: string,
                               { file, ...review }: { address: string; file: string; messages: string }) =>
  openFromPartner(page, partner, { ...review, answer: keptReview(review.messages, file) });

/** Serves the partner's save page at the address `save` in `context`, after servePartner. The page posts the site's
 *  `ready` to the page that opened it, keeps each message from there (savePageGot), and answers a review with `saved`. */
export const serveSavePage = (context: BrowserContext, save: string, messages: string) =>
  context.route(url => url.href === save, route => route.fulfill({ contentType: "text/html", body: `<!doctype html>
<title>The partner's save page</title><script>
  window.got = [];
  addEventListener("message", event => {
    if (event.source !== opener) return;
    got.push(event.data);
    if (event.data?.type === "${messages}:review") opener.postMessage({ type: "${messages}:saved" }, event.origin);
  });
  opener.postMessage({ type: "${messages}:ready", protocol: 1 }, "*");
</script>` }));

/** The messages that the save page (serveSavePage) got from the page that opened it. */
export const savePageGot = (page: Page) => page.evaluate(() => (window as unknown as { got: unknown[] }).got);
