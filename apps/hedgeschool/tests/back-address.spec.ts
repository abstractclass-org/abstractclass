// Back and Forward over a page that took a link's start or game out of its address (takeHash in
// packages/site/src/takeHash.ts), on the three sites (abscls-xkmk3, abscls-czrte): Practice from the Analysis board,
// Practice from a link that brings no start, a tool's game on the import page, the board editor from a link with a
// position and from a second link pasted over it (abscls-onxqe), and Hedge School's arrival step on the review
// (Arrival.svelte). Once the part after the `#` has left the
// address, a link of the header opens another page. Back then shows the page that its address names, and Forward the
// other page again. The import page has lost its game by then, so Back to it goes on to the tools page, as `/import`
// alone does. The entry of the history that lost the router's state kept the other page on the screen at Back, under
// the first page's address.
//
// The part after the `#` leaves the address before the analytics start (design 22, a promise of the Privacy page). The
// analytics' start reads the browser's flag of internal traffic (packages/site/src/internalTraffic.ts), in the same
// task and before it asks for PostHog's code, and nothing else on a page reads that flag. The page's getItem here notes
// the address at that read. So the case does not depend on time: a start that comes one microtask before the address
// changes fails it. The page's fetch notes the address at each request to PostHog too, and no event holds a `#`.
//
// Back also opens the page at its scroll place, and the tab's storage keeps no `#` part (abscls-jatcd). The frame
// (packages/site/src/SiteFrame.svelte) once kept the place under the router's address, which still held the link's game.
// With a mouse the frame's own area scrolls, and on a touch screen the window does. The router keeps no place of the area
// as a link to a place in the page (`#`) leaves an entry, so the frame does: an older place must not come back, also
// after a reload between the link and Back, or another load and Back over both (abscls-fv2yf).
//
// A reload opens the page at its scroll place too (abscls-4ugt6). The router puts the window there before the page's
// code draws the page, and Practice is lower until then. Playwright's touch screen cannot show this: its emulation ends
// after `beforeunload`, before the page is hidden, so the frame then takes the form for a mouse, and the router keeps 0
// for the window. The reload's touch cases start a browser whose own settings give the touch screen. A player can
// scroll before the page's code draws the page, and stays there, but for a player at the page's end then. Below 640
// pixels the consent notice has room at the page's end, a frame after the drawing, and a place in it comes with the
// room (abscls-fv2yf).
// A reload also ends the load of Practice's engine, and Practice then shows one line in place of its page as it goes.
// That must not cut the place that the router keeps (abscls-fv2yf).
//
// While the tab's memory holds the games (the browser refused its store), the review's games share one number of the
// router, which does nothing for Back between them. The frame then brings each game's own place (abscls-fv2yf). The
// case is Hedge School's: the frame is the three sites' own.
//
// Cyanotype's cases run when CYANOTYPE_BASE_URL gives its preview, and Mistak's when MISTAK_BASE_URL gives its. The
// builds have a PostHog key, as check:all's have. Run, with BASE_URL (and CYANOTYPE_BASE_URL, MISTAK_BASE_URL):
//   npm run test:layout -- tests/back-address.spec.ts --project=chromium
import { expect, test, type BrowserContext, type Page } from "./page-log.ts";
import { POSTHOG_PATH } from "../../../packages/site/src/posthogProxy.ts";
import { STANDARD_START } from "../src/lib/engine/notation.ts";
import { STANDARD_START as CYANOTYPE_START } from "../../cyanotype/src/lib/game/position.ts";
import { testRecord } from "./cyanotype-review.ts";
import { answeredAndOff } from "./keep-before.ts";
import { blockStorage, expectTabReview } from "./not-kept.ts";
import { answerPostHog, keepBeacons, lookLikeAVisitor, withBeacons } from "./posthog.ts";
import { PAGE_NODES, SITES } from "./three-sites.ts";

lookLikeAVisitor();

/** A made-up game of each site, the tool that sends it, and two positions for the board editor. */
const GAMES: Record<string, { record: string; tool: string; site: string; position: string; second: string }> = {
  "Hedge School": { record: "1. A10-D9 *", tool: "bookmarklet", site: "meaf.us", position: STANDARD_START, second: "- - b1 0/0 0" },
  Cyanotype: { record: testRecord(2), tool: "bookmarklet", site: "strategyjam.org", position: CYANOTYPE_START,
               second: CYANOTYPE_START.replace(/^\S+ \S+/, "- -") }, // no cell on the board
  Mistak: { record: '[Size "5"]\n\n1. a1 e5 *\n', tool: "userscript", site: "playtak.com",
            position: "x5/x5/x5/x5/2,x4 2 1", second: "x5/x5/x5/x5/x4,2 2 1" },
};
type Game = (typeof GAMES)[string];
const hash = (parts: Record<string, string>) => `#${new URLSearchParams(parts)}`;

/** A page that takes the part after the `#` out of its address: its path, what it shows, and where Back to it leads.
 *  `holds`: the position in the board editor's field, at the opening and after Back. `scrolls`: the page is longer than
 *  the scroll's cases' window. */
interface Place {
  place: string; path: string; shows: RegExp; back: { path: string; shows: RegExp }; only?: string;
  scrolls?: true;
  holds?: (game: Game) => string;
  open(page: Page, at: (path: string) => string, game: Game): Promise<unknown>;
}
const editorField = (page: Page) => page.locator("#position-text");
const PRACTICE = { path: "/practice", shows: /^Practice against bot$/ };
const EDITOR = { path: "/editor", shows: /^Board editor$/ };
const PLACES: Place[] = [
  { place: "Practice from the Analysis board", ...PRACTICE, back: PRACTICE, scrolls: true,
    open: async (page, at, { record }) => {
      await page.goto(at(`/analysis${hash({ record, at: "1" })}`)); // at a move, so that the button has moves to bring
      await page.getByRole("button", { name: "Play the bot from here" }).click({ timeout: 60_000 });
    } },
  { place: "Practice from a link that brings no start", ...PRACTICE, back: PRACTICE, scrolls: true,
    open: (page, at) => page.goto(at(`/practice${hash({ position: "none" })}`)) },
  { place: "a tool's game on the import page", path: "/import", shows: /^A game from /,
    back: { path: "/tools", shows: /^Bring your games from / },
    open: (page, at, { record, tool, site }) => page.goto(at(`/import${hash({ tool, v: "1", site, at: "1", record })}`)) },
  { place: "the board editor from a link with a position", ...EDITOR, back: EDITOR, scrolls: true,
    holds: game => game.position,
    open: (page, at, { position }) => page.goto(at(`/editor${hash({ position })}`)) },
  { place: "the board editor from a second link pasted over it", ...EDITOR, back: EDITOR, holds: game => game.second,
    open: async (page, at, { position, second }) => {
      await page.goto(at(`/editor${hash({ position })}`));
      await expect(editorField(page)).toHaveValue(position, { timeout: 60_000 }); // the page's code runs
      await page.goto(at(`/editor${hash({ position: second })}`)); // it changes the `#` alone, as a paste over the page
    } },
  { place: "a shared review that cannot be read", only: "Hedge School", path: "/review", shows: /could not/,
    back: { path: "/review", shows: /^Review your / },
    open: (page, at) => page.goto(at(`/review${hash({ packed: "none" })}`)) },
];

/** What the page noted (noteHashes): the address's `#` part as the page loads, at each start of the analytics, and at
 *  each request to PostHog. */
interface Noted { brought: string; starts: string[]; requests: string[] }

/** Notes the address in each page of `page`, from its next load (the comment at the top). */
const noteHashes = (page: Page) => page.addInitScript(posthog => {
  const noted: Noted = { brought: location.hash, starts: [], requests: [] };
  Object.assign(window, { noted });
  const getItem = Storage.prototype.getItem, fetch = window.fetch;
  Storage.prototype.getItem = function (key) {
    if (key.endsWith(":internal-traffic:1")) noted.starts.push(location.hash);
    return getItem.call(this, key);
  };
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (new URL(url, location.href).pathname.startsWith(`${posthog}/`)) noted.requests.push(location.hash);
    return fetch(input, init);
  };
}, POSTHOG_PATH);

/** The page's own heading with `text`, or its alert where a page that could not read its link shows no heading. The case
 *  expects it on its own lines, so that a failure names the step (scripts/flips.mjs takes no line outside the case). */
const heading = (page: Page, text: RegExp) =>
  page.locator("main").locator("h1, [role=alert]").filter({ hasText: text }).first();

for (const { name, at, skip } of SITES) {
  for (const { place, path, shows, back, only, holds, open } of PLACES) {
    if (only && only !== name) continue;
    test(`${name}: Back and Forward over ${place}`, async ({ page, context }) => {
      test.setTimeout(180_000);
      test.skip(!!skip, skip);
      await answeredAndOff(context);
      const sent = await answerPostHog(context);
      await keepBeacons(context);
      await noteHashes(page);
      await open(page, at, GAMES[name]);
      await expect(page).toHaveURL(url => url.pathname === path && !url.hash, { timeout: 60_000 });
      await expect(heading(page, shows)).toBeVisible({ timeout: 60_000 });
      const held = holds?.(GAMES[name]);
      if (held) await expect(editorField(page), "the link's position").toHaveValue(held, { timeout: 60_000 });

      // The link brought a `#` part. The analytics started once, and the address had none by then, nor at the requests
      const noted = () => page.evaluate(() => (window as unknown as { noted: Noted }).noted);
      await expect.poll(async () => (await noted()).requests.length, { timeout: 60_000 }).toBeGreaterThan(0);
      const { brought, starts, requests } = await noted();
      expect(brought, "what the link brings after the #").toMatch(/^#./);
      expect(starts, "the address as the analytics start").toEqual([""]);
      expect(requests.filter(Boolean), "the addresses at the requests to PostHog").toEqual([]);

      // A link of the header, Back, and Forward: each address shows its own page
      const about = async () => {
        await expect(page).toHaveURL(url => url.pathname === "/about", { timeout: 60_000 });
        await expect(heading(page, /^About /)).toBeVisible({ timeout: 60_000 });
      };
      await page.getByRole("banner").getByRole("link", { name: "About", exact: true }).click();
      await about();
      await page.goBack();
      await expect(heading(page, back.shows)).toBeVisible({ timeout: 20_000 });
      await expect(page).toHaveURL(url => url.pathname === back.path && !url.hash);
      if (held) await expect(editorField(page), "the position after Back").toHaveValue(held);
      await page.goForward();
      await about();

      const events = await withBeacons(page, sent);
      expect(events.map(e => e.properties.$pathname)).toContain(path);
      for (const e of events) {
        expect(JSON.stringify(e.properties), `${e.event} of ${String(e.properties.$pathname)}`).not.toContain("#");
      }
    });
  }
}

/** Waits until the frame's code runs. */
const started = (page: Page) =>
  expect(page.locator("#page"), "the frame's code runs").toBeFocused({ timeout: 60_000 });
/** The scroll of the frame's own area and of the window. */
const scrolled = (page: Page) => page.evaluate(() => [document.getElementById("page")!.scrollTop, window.scrollY]);
/** Scrolls the area and the window to `place`, once the page is long enough. */
const scrollTo = (page: Page, place: number[]) => expect.poll(async () => {
  await page.evaluate(([area, y]) => { document.getElementById("page")!.scrollTop = area; window.scrollTo(0, y); }, place);
  return scrolled(page);
}, { timeout: 60_000 }).toEqual(place);
/** Chromium's switches for a screen with touch and no mouse, until the page is gone: a coarse pointer, and no hover. */
const TOUCH_SCREEN = ["--touch-events=enabled",
  "--blink-settings=primaryPointerType=2,availablePointerTypes=2,primaryHoverType=1,availableHoverTypes=1"];
/** A finger that moves 200 pixels down the window, which scrolls the page up. */
async function swipeDown(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
  await touch("touchStart", 100);
  for (let y = 120; y <= 300; y += 20) await touch("touchMove", y);
  await touch("touchEnd");
}
/** Opens About by the header's link. The event alone, as a click would first scroll the link into view. */
const openAbout = (page: Page) =>
  page.getByRole("banner").getByRole("link", { name: "About", exact: true }).dispatchEvent("click");

for (const touch of [false, true]) test.describe(() => {
  test.use({ viewport: { width: 1280, height: 400 }, hasTouch: touch, isMobile: touch });
  const top = [0, 0], down = touch ? [0, 120] : [120, 0], screen = touch ? "on a touch screen" : "with a mouse";
  test(`the scroll place of each game that the tab's memory holds, ${screen}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 600, height: 500 }); // the review is longer than this window
    await answeredAndOff(context);
    await answerPostHog(context);
    await blockStorage(page);
    await page.goto("/review");
    await started(page);
    const other = touch ? [0, 60] : [60, 0];
    const review = async (record: string, to: number[]) => {
      await page.getByLabel("A game record", { exact: true }).fill(record, { timeout: 60_000 });
      await page.getByRole("button", { name: "Review", exact: true }).click();
      const id = await expectTabReview(page, "blocked");
      await scrollTo(page, to);
      return `#game=${id}`;
    };
    const first = await review("1. A10-D9 *", other);
    await page.evaluate(() => { location.hash = ""; }); // the Review tab
    const second = await review("1. A10-D9 2. N11-Q10 K9-N11 *", down);
    await page.evaluate(() => history.go(-2));
    await expect(page).toHaveURL(url => url.hash === first);
    await expect.poll(() => scrolled(page), "the first game's place, after Back").toEqual(other);
    await page.evaluate(() => history.go(2));
    await expect(page).toHaveURL(url => url.hash === second);
    await expect.poll(() => scrolled(page), "the second game's place, after Forward").toEqual(down);
    // A link of the header (in the menu at this width) leaves the second game, and the way back goes by the first
    await page.locator('header a[href="/about"]').first().dispatchEvent("click");
    await expect(heading(page, /^About /)).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => history.go(-3));
    await expect(page).toHaveURL(url => url.hash === first);
    await expectTabReview(page, "blocked"); // the page draws the game after the router brings the place, which is cut
    await page.evaluate(() => history.go(2));
    await expect(page).toHaveURL(url => url.hash === second);
    await expect.poll(() => scrolled(page), "the second game's place, by the first").toEqual(down);
  });
  for (const { name, at, skip } of SITES) {
    // With a mouse alone: Playwright's touch screen ends at a reload, and the router keeps the window's place
    for (const reload of touch ? [false] : [false, true]) test(`${name}: the scroll place after ${
      reload ? "a reload and " : ""}Back over a link to a place in the page, ${screen}`, async ({ page, context }) => {
      test.setTimeout(180_000);
      test.skip(!!skip, skip);
      await answeredAndOff(context);
      await answerPostHog(context);
      await page.goto(at("/privacy"));
      await started(page);
      const older = down.map(y => y / 2); // a place that the router keeps for the entry
      await scrollTo(page, older);
      await openAbout(page);
      await expect(heading(page, /^About /)).toBeVisible({ timeout: 60_000 });
      await page.goBack();
      await expect.poll(() => scrolled(page), "the older place, after Back to the page").toEqual(older);
      await scrollTo(page, down);
      await page.locator('main a[href="#practice-games"]').first().dispatchEvent("click");
      await expect(page).toHaveURL(url => url.hash === "#practice-games");
      await expect.poll(() => scrolled(page), "the link's place").not.toEqual(down);
      if (reload) {
        await page.reload();
        await started(page);
      }
      await page.goBack();
      await expect(page).toHaveURL(url => !url.hash);
      await expect.poll(() => scrolled(page), "the scroll place after Back over the link").toEqual(down);
    });
    // The router has no place of the area for an entry that the link alone has left. It keeps the window's
    if (!touch) test(`${name}: the scroll place after a link to a place in the page, another load, and back over both, ${
      screen}`, async ({ page, context }) => {
      test.setTimeout(180_000);
      test.skip(!!skip, skip);
      await answeredAndOff(context);
      await answerPostHog(context);
      await page.goto(at("/privacy"));
      await started(page);
      await scrollTo(page, down);
      await page.locator('main a[href="#practice-games"]').first().dispatchEvent("click");
      await expect(page).toHaveURL(url => url.hash === "#practice-games");
      await page.goto(at("/about"));
      await started(page);
      await page.evaluate(() => history.go(-2));
      await expect(page).toHaveURL(url => url.pathname === "/privacy" && !url.hash);
      await started(page);
      await expect.poll(() => scrolled(page), "the scroll place after Back over two entries").toEqual(down);
    });
    /** A case in a browser whose own settings give the touch screen. */
    const inBrowser = (title: string, run: (page: Page, context: BrowserContext) => Promise<void>) =>
      test(`${name}: ${title}, ${screen}`, async ({ playwright, launchOptions, baseURL }) => {
        test.setTimeout(180_000);
        test.skip(!!skip, skip);
        const args = [...launchOptions.args ?? [], ...(touch ? TOUCH_SCREEN : [])];
        const browser = await playwright.chromium.launch({ ...launchOptions, args });
        try {
          // No emulation: this browser's contexts take the describe's options too
          const context = await browser.newContext({ baseURL, hasTouch: false, isMobile: false });
          await answerPostHog(context);
          await run(await context.newPage(), context);
        } finally {
          await browser.close();
        }
      });
    const reloads = (title: string, run: (page: Page) => Promise<void>) => inBrowser(title, async (page, context) => {
      await answeredAndOff(context);
      await page.goto(at("/practice"));
      await started(page);
      await expect(page.getByRole("button", { name: "Play as Random" })).toBeEnabled({ timeout: 60_000 }); // the engine
      await scrollTo(page, down);
      await run(page);
    });
    reloads("the scroll place after a reload of Practice", async page => {
      await page.reload();
      await started(page);
      await expect.poll(() => scrolled(page), "the scroll place after the reload").toEqual(down);
    });
    if (touch) reloads("a player who scrolls while a reload of Practice loads stays there", async page => {
      // The prerendered page gets a height that a finger can scroll, and that still cuts the place
      await page.addInitScript(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync("#page { min-height: 420px }");
        document.adoptedStyleSheets = [sheet];
      });
      const nodes = Promise.withResolvers<void>();
      await page.route(PAGE_NODES, async route => { await nodes.promise; await route.continue(); });
      await page.reload({ waitUntil: "commit" });
      const place = () => page.evaluate(() => window.scrollY); // the page's area is not there yet at first
      await expect.poll(place, "the router's place, cut").toBeGreaterThan(0);
      expect(await place(), "the router's place, cut").toBeLessThan(down[1]);
      await swipeDown(page);
      await expect.poll(() => scrolled(page), "the finger's place").toEqual(top);
      nodes.resolve();
      await started(page);
      await expect(page.getByRole("button", { name: "Play as Random" })).toBeVisible({ timeout: 60_000 });
      expect(await scrolled(page), "the scroll place once the code has drawn the page").toEqual(top);
    });
    inBrowser("the scroll place after a reload while Practice's engine loads", async (page, context) => {
      await answeredAndOff(context);
      await page.route(url => url.pathname.startsWith("/engine/"), () => {}); // no answer
      await page.goto(at("/practice"));
      await started(page);
      await scrollTo(page, down);
      await page.reload();
      await started(page);
      await expect.poll(() => scrolled(page), "the scroll place after the early reload").toEqual(down);
    });
    inBrowser("the scroll place in the consent notice's room after a reload", async page => {
      await page.setViewportSize({ width: 412, height: 700 });
      await page.goto(at("/privacy"));
      await started(page);
      await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--corner-card")),
        "the notice's room").not.toBe("");
      await page.evaluate(() => {
        for (const box of [document.getElementById("page")!, document.documentElement]) box.scrollTop = box.scrollHeight;
      });
      const end = await scrolled(page);
      await page.reload();
      await started(page);
      await expect.poll(() => scrolled(page), "the place once the room is there").toEqual(end);
    });
    for (const { place, path, shows, back, only, scrolls, open } of PLACES) {
      if (only && only !== name) continue;
      if (scrolls) test(`${name}: the scroll place after Back to ${place}, ${screen}`, async ({ page, context }) => {
        test.setTimeout(180_000);
        test.skip(!!skip, skip);
        await answeredAndOff(context);
        await answerPostHog(context);
        await open(page, at, GAMES[name]);
        await expect(page).toHaveURL(url => url.pathname === path && !url.hash, { timeout: 60_000 }); // the code runs
        await expect(heading(page, shows)).toBeVisible({ timeout: 60_000 });
        await scrollTo(page, down);
        await openAbout(page);
        await expect(heading(page, /^About /)).toBeVisible({ timeout: 60_000 });
        await expect.poll(() => scrolled(page), "another page opens at its top").toEqual(top);
        await page.goBack();
        await expect(heading(page, back.shows)).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => scrolled(page), "the scroll place after Back").toEqual(down);
      });
      // The tab's storage is the same on both screens
      if (!touch) test(`${name}: the tab's storage keeps no # part of ${place}`, async ({ page, context }) => {
        test.setTimeout(180_000);
        test.skip(!!skip, skip);
        await answeredAndOff(context);
        await answerPostHog(context);
        // An earlier build's places, in a tab that stays open over the release
        const oldKey = `${name.toLowerCase().replace(" ", "-")}:scroll-places:1`;
        await page.goto(at("/about"));
        await page.evaluate(([key, value]) => sessionStorage.setItem(key, value),
                            [oldKey, JSON.stringify({ [`${path}#record=older`]: 120 })]);
        await open(page, at, GAMES[name]);
        await expect(page).toHaveURL(url => url.pathname === path && !url.hash, { timeout: 60_000 });
        await expect(heading(page, shows)).toBeVisible({ timeout: 60_000 });
        await openAbout(page);
        await expect(heading(page, /^About /)).toBeVisible({ timeout: 60_000 });
        await page.goBack();
        await expect(heading(page, back.shows)).toBeVisible({ timeout: 20_000 });
        await page.reload(); // the frame and the router write what they keep as the page goes
        await expect(heading(page, back.shows)).toBeVisible({ timeout: 60_000 });
        const kept = await page.evaluate(() => Object.entries({ ...sessionStorage }) as [string, string][]);
        expect(kept.map(([key]) => key), "the places of an earlier build").not.toContain(oldKey);
        expect(kept.filter(entry => entry.join().includes("#")), "what the tab keeps with a # part").toEqual([]);
      });
    }
  }
});
