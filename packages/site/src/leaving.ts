// A page that goes while its engine's files download (Hedge School's design 17, "Error reports"): the browser stops the
// download, and the page's catch sees a failed fetch ("Failed to fetch" in Chromium, "Load failed" in WebKit). That is
// not the engine's failure, and the reliability report must not count it. Nor is it the site's failure when the leave
// stops another request: the delete of the practice games, a page's code, or the home page's replay (abscls-m8de1).
// Analytics.engineError, Analytics.siteError and PostHog's own report of an unhandled rejection (posthog.ts) give each
// report to Leaving, which sends it, holds it or drops it by the page's events.
//
// The browsers stop the download at different times (measured in headless Chromium and WebKit, abscls-o7arq):
// - Chromium stops it as the next page starts: just after `pagehide`, before `visibilitychange` and `unload`. So a
//   failure after `pagehide` is the page's leave.
// - WebKit stops it at the start of the leave: just after `beforeunload`, and before `pagehide`, which comes only when
//   the next page starts. WebKit also stops it for a link that starts no page (a download, or an answer with no
//   content), and the page stays with an engine that did not start: a real failure. So a failure after
//   `beforeunload` waits for the page's fate. `pagehide` drops it, and the page's stay (HOLD_MS with no `pagehide`)
//   sends it.
// A stopped import of a module (a page's code) gives the page no error in Chromium, and one in WebKit, just after
// `beforeunload`. A stopped fetch that nothing catches is an unhandled rejection in WebKit alone (abscls-m8de1).
// A page that comes back from the back/forward cache (`pageshow`) reports again.
//
// The page's own last event, such as learning from mistakes' `learn_end`, goes by beforeLeave.

/** How long a report waits after the start of a leave (`beforeunload`) for the page to go: the time that the next page
 *  takes to start, which is its address's response time. After it, the visitor stayed, and the report goes. web.dev
 *  calls a time to first byte over 1.8 s poor: a longer hold would drop few more leaves in WebKit, and would lose more
 *  real failures of a visitor who started to leave, stayed, and then left (decisions/product.md). */
export const HOLD_MS = 10_000;

/** What the page on screen does as it goes (beforeLeave). */
const lastCalls = new Set<() => void>();
// One listener, added as this module loads. Analytics imports the module, and starts PostHog's client only later, so this
// listener is before the client's. Chromium runs the window's `pagehide` listeners in the order that they were added,
// also one with `capture` (measured in Chromium 153, abscls-7e9.6).
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { for (const call of lastCalls) call(); });

/** Calls `call` as the page goes, before PostHog's client sends the events that it holds: an event that `call` tracks
 *  goes with them, and one that comes after them is lost. Answers what takes the call back. */
export function beforeLeave(call: () => void): () => void {
  lastCalls.add(call);
  return () => { lastCalls.delete(call); };
}

/** The page's events that Leaving reads: the window's. */
export interface PageEvents {
  addEventListener(type: "beforeunload" | "pagehide" | "pageshow", listener: (event: Event) => void): void;
}

/** The page's leave, by its events, and the reports that wait for it. */
export class Leaving {
  /** The time of the leave's start (`beforeunload`), while the page has not gone or come back since. */
  #started: number | null = null;
  /** Whether the page has gone (`pagehide`), and not come back (`pageshow`). */
  #gone = false;
  /** The reports that wait for the page's fate: each one's timer. */
  readonly #held = new Set<ReturnType<typeof setTimeout>>();

  constructor(page: PageEvents) {
    page.addEventListener("beforeunload", () => { this.#started = Date.now(); });
    page.addEventListener("pagehide", () => {
      this.#gone = true;
      for (const timer of this.#held) clearTimeout(timer);
      this.#held.clear();
    });
    page.addEventListener("pageshow", event => {
      // The page's first show comes after its load, and a leave can start before it: only a page back from the
      // back/forward cache (`persisted`) starts again.
      if (!(event as PageTransitionEvent).persisted) return;
      this.#gone = false;
      this.#started = null;
    });
  }

  /** Sends a report (`send`) now on a page that stays, never on a page that has gone, and after the page's stay on a
   *  page that started to leave less than HOLD_MS ago. The wait is never longer than HOLD_MS, also when the computer's
   *  clock was set back since the leave's start. */
  report(send: () => void) {
    if (this.#gone) return;
    const wait = this.#started === null ? 0 : Math.min(this.#started + HOLD_MS - Date.now(), HOLD_MS);
    if (wait <= 0) return send();
    const timer = setTimeout(() => {
      this.#held.delete(timer);
      send();
    }, wait);
    this.#held.add(timer);
  }
}
