// A page that the visitor starts to leave while it loads something: the hold of the requests, and a link that opens no
// page. engine-leave.spec.ts (the engine's files) and site-leave.spec.ts (the site's other requests) use it.
import type { BrowserContext, Page, Route } from "@playwright/test";

/** Holds each request to an address that `urls` takes and that `picks` names: all of them by default. A request that
 *  `picks` leaves out goes on to the other routes. `loading` comes at the first held one's start: in an object, since
 *  an async function's promise would wait for it. No held request gets an answer: the browser stops it as the page
 *  goes, or `fail` fails each one that the browser has not stopped. */
export async function holdRequests(context: BrowserContext, urls: (url: URL) => boolean,
                                   picks: (route: Route) => boolean | Promise<boolean> = () => true) {
  let started!: () => void;
  const loading = new Promise<void>(resolve => (started = resolve));
  const held: Route[] = [];
  await context.route(urls, async route => {
    if (!await picks(route)) return route.fallback();
    held.push(route);
    started();
  });
  return { loading, fail: () => Promise.all(held.map(route => route.abort("failed").catch(() => undefined))) };
}

/** Follows a link that opens no page (an answer with no content), and ends when it has its answer. `beforeunload` comes
 *  before its request, and the page stays. WebKit stops the page's requests there, and Chromium goes on with them. */
export async function openNoPage(context: BrowserContext, page: Page) {
  let answered!: () => void;
  const noContent = new Promise<void>(resolve => (answered = resolve));
  await context.route(url => url.pathname === "/no-content", async route => {
    await route.fulfill({ status: 204 });
    answered();
  });
  await page.evaluate(() => { location.href = "/no-content"; });
  await noContent;
}
