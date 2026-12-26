// The notice when a page's scripts do not load (@abstractclass/site's loadNotice.ts), on Hedge School, on Cyanotype
// (CYANOTYPE_BASE_URL) and on Mistak (MISTAK_BASE_URL). Each case fails requests of the page's code. start.js fails in
// SvelteKit's start script, which no bundler wraps: the script sees an unhandled rejection. The route's nodes fail in
// the router's import, which SvelteKit catches: the script sees Vite's `vite:preloadError`, and the notice's box comes.
// Then SvelteKit shows the site's error page, with the same line and button, and the box goes, still empty. A part that
// the page loads later (PostHog's client, the home page's replay) that fails leaves the page working, and shows no
// notice. Mistak's home page has no replay until its trained network (abscls-shfz.18.18): its case fails PostHog's
// client alone. The cases run in Chromium and in WebKit (the project webkit), whose message, as Safari's, names no
// module: there the failed links name it. No case reaches PostHog: WebKit takes no switch of Chromium's that resolves
// none of its addresses (playwright.config.ts), so each case stops PostHog's requests. Run: npm run test:layout --
// tests/load-notice.spec.ts, with CYANOTYPE_BASE_URL for Cyanotype's cases and MISTAK_BASE_URL for Mistak's.
import { expect, test, type Page } from "./page-log.ts";
import { PAGE_NODES, SITES, blockPostHog, errorPage } from "./three-sites.ts";
import { ALERT_DELAY, LOAD_NOTICE, MODULE_NOT_LOADED } from "../../../packages/site/src/loadNotice.ts";

const START = "**/_app/immutable/entry/start.*.js";

/** The Review tab has started: each site's says so (ReviewTab.svelte, data-ready). */
const tabReady = (page: Page) => expect(page.locator("[data-ready]")).toHaveCount(1, { timeout: 60_000 });

const notice = (page: Page) => page.locator("[data-load-notice]");

/** The page's own code: the addresses of the modules that its HTML preloads. */
async function preloads(page: Page, address: string): Promise<Set<string>> {
  const response = await page.request.get(address);
  const links = (await response.text()).matchAll(/<link href="([^"]+)" rel="modulepreload"/g);
  return new Set([...links].map(m => new URL(m[1], response.url()).href));
}

/** Stops the clock of the page's timers, so that an alert gets its text only when a case moves the clock. */
async function stopClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

/** Keeps in each page, before its scripts, whether the notice came at any time: its first text. */
const keepNotice = (page: Page) => page.addInitScript(() => {
  new MutationObserver(() => {
    const box = document.querySelector("[data-load-notice]");
    if (box) document.documentElement.dataset.noticeCame ??= box.textContent;
  }).observe(document, { childList: true, subtree: true });
});

/** Fails a link of the page's head as Vite's loader adds one, when the pointer is on a link to a page whose code does not
 *  load, and waits until the notice's scripts have heard it. */
const failLink = (page: Page, href: string) => page.evaluate(address => new Promise<void>(resolve => {
  const link = Object.assign(document.createElement("link"), { rel: "modulepreload", href: address });
  link.onerror = () => resolve();
  document.head.append(link);
}), href);

/** Fails a module in the page with the words of a browser, which nothing handles, and waits until the notice's script
 *  has heard it. The script listens since the head, so its listener runs before this one, and adds the notice at once:
 *  after this call the notice is there, or this failure brings none. */
const failModule = (page: Page, message: string) => page.evaluate(text => new Promise<void>(resolve => {
  addEventListener("unhandledrejection", () => resolve(), { once: true });
  void Promise.reject(new TypeError(text));
}), message);

for (const { name: site, at, skip } of SITES) {
  // Hedge School's and Cyanotype's home pages have a replay.
  const replay = site !== "Mistak";
  test.describe(site, () => {
    test.skip(skip !== "", skip);
    test.beforeEach(({ context }) => blockPostHog(context));

    test("a page whose start.js does not load says to load it again, and its button does", async ({ page,
      browserName }) => {
      await page.route(START, route => route.abort());
      await page.goto(at("/review"));
      await expect(notice(page)).toBeVisible();
      await expect(notice(page)).toHaveRole("alert");
      await expect(notice(page)).toContainText(LOAD_NOTICE.text);
      await page.unroute(START);
      const button = notice(page).getByRole("button", { name: LOAD_NOTICE.action });
      if (browserName === "webkit") {
        // Playwright's WebKit loads the page again, but does not ask for start.js again in the same page, after a route
        // or a reload: start.js fails again. So in WebKit the case checks only that the button loads the page again.
        await Promise.all([page.waitForEvent("load"), button.click()]);
        return;
      }
      await button.click();
      // The page loads now: the Review tab opens, and no notice shows.
      await tabReady(page);
      await expect(notice(page)).toHaveCount(0);
    });

    test("a page whose route's code does not load says so once: the error page takes the notice's place",
      async ({ page, browserName }) => {
        // The route's own nodes, not the root layout's or the error page's: SvelteKit catches the failure and shows its
        // error page, so only Vite's `vite:preloadError` tells the script. A node's unhandled failure is the 404
        // case's.
        await stopClock(page);
        await keepNotice(page);
        await page.route(PAGE_NODES, route => route.abort());
        await page.goto(at("/practice"));
        await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(LOAD_NOTICE.text);
        // The notice came first. Its alert was empty, and the error page took its place before it got its words.
        await expect(page.locator("html")).toHaveAttribute("data-notice-came", "");
        await expect(notice(page)).toHaveCount(0);
        await expect(page.getByText(LOAD_NOTICE.text)).toHaveCount(1);
        await expect(page.getByRole("button", { name: LOAD_NOTICE.action })).toHaveCount(1);
        // SvelteKit's announcer says nothing at a full load, so the error page's alert says the line. It is empty first,
        // gets the line while the heading stands, and is empty again before a player reads through the page.
        await expect(page.getByRole("alert")).toHaveText([""]);
        await page.clock.runFor(ALERT_DELAY);
        await expect(page.getByRole("alert")).toHaveText([LOAD_NOTICE.text]);
        // The heading keeps its name beside that alert, in the tree that Chromium gives a screen reader.
        if (browserName === "chromium") {
          const { nodes } = await (await page.context().newCDPSession(page)).send("Accessibility.getFullAXTree");
          expect(nodes.filter(n => n.role?.value === "heading").map(n => n.name?.value)).toContain(LOAD_NOTICE.text);
        }
        await page.clock.runFor(10_000);
        await expect(page.getByRole("alert")).toHaveText([""]);
      });

    test("the notice's alert is in the page, empty, before it gets its words and its button", async ({ page }) => {
      await stopClock(page);
      await page.route(START, route => route.abort());
      await page.goto(at("/review"));
      await expect(notice(page)).toHaveRole("alert");
      await expect(notice(page)).toBeEmpty();
      await expect(notice(page)).toBeHidden(); // the empty box shows nothing
      await page.clock.runFor(ALERT_DELAY);
      await expect(notice(page)).toBeVisible();
      await expect(notice(page)).toHaveText(LOAD_NOTICE.text + LOAD_NOTICE.action);
    });

    test("the error page does not say again what the notice has said", async ({ page }) => {
      // On a very slow computer the notice has its words before the error page comes. No request can be held for that
      // order: SvelteKit has the error page's code before it asks for the route's. So the alerts' waits end at once here.
      await page.addInitScript(delay => {
        const wait = window.setTimeout;
        window.setTimeout = ((run: () => void, ms?: number) =>
          ms === delay ? (run(), 0) : wait(run, ms)) as typeof window.setTimeout;
      }, ALERT_DELAY);
      await keepNotice(page);
      await page.route(PAGE_NODES, route => route.abort());
      await page.goto(at("/practice"));
      await expect(errorPage(page).getByRole("heading", { level: 1 })).toHaveText(LOAD_NOTICE.text);
      // The notice came with its words, and went.
      await expect(page.locator("html")).toHaveAttribute("data-notice-came", LOAD_NOTICE.text + LOAD_NOTICE.action);
      await expect(notice(page)).toHaveCount(0);
      // The error page's alert would have the line by now, and would keep it for some seconds.
      await expect(page.getByRole("alert")).toHaveText([""]);
    });

    test("the notice stays away while the error page shows, and comes for a later failure on another page",
      async ({ page }) => {
        const address = at("/practice"), node = [...await preloads(page, address)].find(url => PAGE_NODES.test(url))!;
        const failedNode = `Failed to fetch dynamically imported module: ${node}`;
        await page.route(PAGE_NODES, route => route.abort());
        await page.goto(address);
        await expect(errorPage(page)).toBeVisible();
        await expect(notice(page)).toHaveCount(0);
        await failModule(page, failedNode);
        await expect(notice(page)).toHaveCount(0);
        await failLink(page, node);

        // A link to a page that works: what failed before, and while the error page showed, counts no more there.
        await page.unroute(PAGE_NODES);
        await page.getByRole("banner").getByRole("link", { name: "Notation", exact: true }).click();
        await expect(page.getByRole("heading", { level: 1, name: /^The notation of / })).toBeVisible();
        await expect(errorPage(page)).toHaveCount(0);
        await expect(notice(page)).toHaveCount(0);
        // The first page's node fails again, as when the pointer is on its link: SvelteKit catches that.
        await page.evaluate(message => {
          dispatchEvent(Object.assign(new Event("vite:preloadError"), { payload: new TypeError(message) }));
        }, failedNode);
        // Safari's words name no module, and no link of this page's code failed.
        await failModule(page, "Importing a module script failed.");
        await expect(notice(page)).toHaveCount(0);
        // A node that nothing handles is the page's own code.
        await failModule(page, failedNode);
        await expect(notice(page)).toBeVisible();
        await expect(notice(page)).toContainText(LOAD_NOTICE.text);
      });

    test("a 404 page whose error page's code does not load says to load it again", async ({ page }) => {
      // The 404.html fallback preloads only the root layout's node (nodes/0), and its start loads the error page's node
      // (nodes/1) with no catch. The preview renders its own 404 page, which preloads both: the case takes the error
      // page's preload out, so that only the unhandled failure of a node can show the notice.
      let preloadsErrorPage = true;
      await page.route("**/no-such-page", async route => {
        const response = await route.fetch(), html = await response.text();
        const body = html.replace(/<link href="[^"]*\/nodes\/1\.[^"]*" rel="modulepreload">/, "");
        preloadsErrorPage = body === html;
        await route.fulfill({ response, body });
      });
      await page.route("**/_app/immutable/nodes/1.*", route => route.abort());
      await page.goto(at("/no-such-page"));
      await expect(notice(page)).toBeVisible();
      expect(preloadsErrorPage).toBe(false);
    });

    test("a page that works shows no notice when a part that it loads later does not load", async ({ page }) => {
      const address = at("/");
      const own = await preloads(page, address);
      const postHogUrls: string[] = [], failed: string[] = [], errors: string[] = [];
      page.on("requestfailed", request => failed.push(request.url()));
      page.on("pageerror", error => errors.push(error.message));
      await page.addInitScript(() => addEventListener("vite:preloadError", () => {
        document.documentElement.dataset.preloadError = "";
      }));
      // PostHog's client and the replay's scenes fail: two modules that the page's HTML does not preload, known by
      // their text. The others load: SvelteKit's preloads leave out some modules of the page's own code too
      // (addressHash.ts).
      await page.route("**/_app/immutable/**/*.js", async route => {
        const url = route.request().url();
        if (own.has(url)) return route.continue();
        const response = await route.fetch(), text = await response.text();
        if (text.includes("posthog")) postHogUrls.push(url);
        else if (!text.includes("scripts/home-replay.mjs")) return route.fulfill({ response });
        await route.abort();
      });
      await page.goto(address);
      // PostHog's client did not load, and its code caught that (analytics.svelte.ts). The page's code ran, since the
      // layout starts PostHog once it has mounted.
      await expect.poll(() => postHogUrls.some(url => failed.includes(url))).toBe(true);
      // Vite's loader told the page (`vite:preloadError`), as it does for the page's own code.
      await expect(page.locator("html[data-preload-error]")).toHaveCount(1);
      // The replay's scenes did not load, and nothing caught that (Replay.svelte): an unhandled rejection.
      if (replay) await expect.poll(() => errors.some(message => MODULE_NOT_LOADED.test(message))).toBe(true);
      // The app's own rejections with the browsers' words, for a file that is not the page's code: the engine's, a
      // worker's. Safari's words name no file: no link of the page's code failed.
      await page.evaluate(() => {
        for (const path of ["/engine/x/rules.js", "/_app/immutable/workers/worker.js"])
          void Promise.reject(new TypeError(`Failed to fetch dynamically imported module: ${location.origin}${path}`));
        void Promise.reject(new TypeError("Importing a module script failed."));
        return new Promise(resolve => setTimeout(resolve, 100));
      });
      await expect(notice(page)).toHaveCount(0);
    });
  });
}
