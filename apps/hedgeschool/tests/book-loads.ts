// The watch of the test book's loads, for the browser tests that read a review with the book's values:
// book-review.spec.ts and review-snapshot.spec.ts.
import type { Page, Request } from "@playwright/test";

/** Watches the test book's loads (its index and parts) from now on. The marks show once the book's index and the
 *  game's path load, and the review takes the book's values a little later, once their parts load too (reviewBook.ts,
 *  giveBook). A test that reads the marks' values before that reads the review file's own. The function that it gives
 *  is true once no load of the book is open and none started or ended for `quiet` ms. */
export function bookLoads(page: Page, quiet = 500): () => boolean {
  let open = 0, last = Date.now();
  const count = (step: number) => (r: Request) => {
    if (r.url().includes("/test-book/")) { open += step; last = Date.now(); }
  };
  page.on("request", count(1));
  page.on("requestfinished", count(-1));
  page.on("requestfailed", count(-1));
  return () => open === 0 && Date.now() - last >= quiet;
}
