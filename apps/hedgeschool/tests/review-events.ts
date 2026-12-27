// The events that a site's pages send (Hedge School's design 17), for the specs that check them on check:all's builds,
// which have a made-up PostHog key: cyanotype-events.spec.ts and mistak-events.spec.ts (the Review tab's and the
// review's), and support-open.spec.ts (Support Us's, on each site). The events come from posthog.ts, which answers in
// PostHog's place: those that the route saw, with the beacons that a page sends as it goes. A spec that reads them
// calls posthog.ts's lookLikeAVisitor at its top.
import { expect, type BrowserContext, type Page } from "./page-log.ts";
import { answerPostHog, keepBeacons, named, withBeacons, type Sent } from "./posthog.ts";

/** Keeps what the pages of `context` send to PostHog, from their next load on, and returns the events that the route
 *  sees. The functions below add the beacons. */
export async function keepEvents(context: BrowserContext): Promise<Sent[]> {
  const sent = await answerPostHog(context);
  await keepBeacons(context);
  return sent;
}

/** How long a poll waits for an event that the page has captured. PostHog's client holds its events for up to 3 seconds
 *  and sends them together (posthog-js, request-queue.js, DEFAULT_FLUSH_INTERVAL_MS, which the sites do not set), so
 *  Playwright's 5 seconds leave a slow machine 2 for the page's own work. A request that fails goes again only after 3
 *  to 6 seconds more (retry-queue.js). A poll ends as soon as its events are there. */
export const EVENT_WAIT = { timeout: 30_000 };

/** Waits for a page view: the build measures. On a server without the key the case fails here at once, and says so
 *  (posthog.ts, answerPostHog). */
export const expectMeasured = (sent: Sent[]) =>
  expect.poll(() => sent.some(e => e.event === "$pageview"), EVENT_WAIT).toBe(true);

/** The site's parameters of each event named `name` that the pages in the tab of `page` sent so far. */
export const eventsNamed = async (page: Page, sent: Sent[], name: string) => named(await withBeacons(page, sent), name);

/** Leaves the page for `to`, another of the site's, and waits for its page leave: PostHog's client sends the events
 *  that it holds as the page goes, so every event of the page has come once the page leave has. */
export async function leavePage(page: Page, sent: Sent[], to: string) {
  const leaves = async () => (await withBeacons(page, sent)).filter(e => e.event === "$pageleave").length;
  const before = await leaves();
  await page.goto(to);
  await expect.poll(leaves, EVENT_WAIT).toBeGreaterThan(before);
}
