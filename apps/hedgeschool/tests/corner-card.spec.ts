// The consent banner on a phone (packages/site's CornerCard, Hedge School's design 25), on the three sites, while the
// visitor has not answered it. Below 640 pixels the card spans the window's foot and covers up to 426 px of it, with
// its margin. While it shows, the page keeps room at its end as tall as the part that it covers (site.css), so that
// every line can scroll above it, and a new line on the Review tab that says why a load failed (the review file's and
// the paste's), with its help line, scrolls clear of it (intoViewClearOfCard, pageScroll.ts). The failed keeps of the
// import page and the shared review's arrival, and Cyanotype's refusal of a partner's game, show their line near the
// page's top, clear of the card. On the review in one column, the step bar keeps its own room and the card's room is
// the rest. The room is no layout shift when a page's content comes after the card and pushes it down. With the banner
// answered, the room goes and the form's failure lines do not move the page. From 640 pixels the
// card is narrower than the window and the page keeps no room. The line of a game that the browser did not delete shows in
// the game's row, so that it is in view in a long list too, and from 640 pixels the list keeps the card's room for it
// (GameList.svelte). A touch screen, as a phone: the document scrolls (site.css). In a window as narrow with a mouse, the
// page's area scrolls, and its end clears the card too.
// The review file and the keeps fail with a fault that keeps nothing: each write gives a value that the browser cannot
// copy (not-kept.ts, uncopyableWrites). Mistak shows the banner in a build that stores practice games
// (MISTAK_STORE_PRACTICE_GAMES), as check:all's and CI's do, and its Practice keeps the same room: on its start and in
// a game. Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview, and Mistak's when MISTAK_BASE_URL gives
// none. Run: npx playwright test tests/corner-card.spec.ts --project=chromium, with BASE_URL, CYANOTYPE_BASE_URL and
// MISTAK_BASE_URL.
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { reviewLink } from "../../../packages/analysis/src/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { ENCLOSURE_CODE } from "../src/lib/game/share.ts";
import { parseRecord as readBlueprints } from "../../cyanotype/src/lib/game/record.ts";
import { reviewLink as blueprintsLink } from "../../cyanotype/src/lib/game/share.ts";
import { CYANOTYPE, reviewStoredFile, testRecord, toolLink } from "./cyanotype-review.ts";
import { uncopyableWrites } from "./not-kept.ts";
import { deleteGame, failDeletes, holdGames, openKeptGames } from "./kept-game.ts";
import { fileInput, openReviewFile } from "./review-file.ts";
import { MISTAK, MISTAK_REVIEW, THREE_MOVES, atMistak, openMistakReview, readMistakReview } from "./mistak-review.ts";
import { practiceGameOn } from "./mistak-practice.ts";
import { BOOKMARK_VERSION } from "../../../packages/import/src/bookmarklet.ts";
import { encodeShare } from "../../mistak/src/lib/game/share.ts";
import { parseRecord as readPtn } from "../../mistak/src/lib/game/record.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
/** A review that ran with a CPU module and a network that neither site has: the arrival keeps its game first. */
const RUN = { module: "0".repeat(64), model: "0".repeat(64), visits: 1024 };
const sent = <G extends { tags: Record<string, string> }>(game: G) => ({ ...game, tags: { ...game.tags, Blue: "Ann", Red: "Bo" } });
const RECORD = "1. D10-G10 2. N11-Q10 L10-N11 *";

/** Mistak's shared review of its test game (as mistak-keep-failure.spec.ts makes it): the link holds no engine results,
 *  and names a network and an engine that the site lacks. */
const mistakShared = () => {
  const { tags, moves } = readPtn(readMistakReview().record);
  return encodeShare({ module: "00000000", model: "00000000", visits: 512, tags, moves, branches: [] });
};

const openHedgeSchoolReview = (page: Page) => openReviewFile(page, FIXTURE, { engine: { on: false } });

/** A site as these tests use it: its name, an address on it, the review file that its Review tab loads, the label of
 *  its paste, and its pages with a failure line after a failed keep, each by its address and the button that keeps
 *  the game. The addresses come in the case: Cyanotype's need its preview (toolLink). The partner's arrival
 *  (PartnerArrival) fails its keep only after a partner's link, which no preview has: its refusal of a sender that is
 *  not a partner stands in, at the same place on the page, with no button. Mistak has no partner site. `storeReview`
 *  opens a game's review with the engine off. The browser then keeps the review. */
const SITES = [
  { name: "Hedge School", at: (path: string) => path, game: () => RECORD, file: FIXTURE, paste: "A game record",
    storeReview: openHedgeSchoolReview,
    arrivals: {
      "the import page": { path: () => `/import#${new URLSearchParams({ tool: "bookmarklet", v: "1", site: "meaf.us", record: RECORD })}`,
                           button: "Review the game" },
      "the shared review's arrival": { path: () => reviewLink("", RUN, sent(parseRecord(RECORD)), [], ENCLOSURE_CODE),
                                       button: "Review it" },
    } },
  { name: "Cyanotype", at: (path: string) => new URL(path, CYANOTYPE).href, game: testRecord, file: FIXTURE,
    paste: "A game record", storeReview: reviewStoredFile,
    arrivals: {
      "the import page": { path: () => toolLink({ at: 5 }), button: "Review the game" },
      "the shared review's arrival": { path: () => blueprintsLink("", sent(readBlueprints(testRecord(2))), [], RUN),
                                       button: "Review it" },
      "the partner's arrival": { path: () => `/review#${new URLSearchParams({ from: "https://www.enclosuregame.com" })}`,
                                 button: null },
    } },
  { name: "Mistak", at: atMistak, game: () => THREE_MOVES, file: MISTAK_REVIEW, paste: "A link to a game, or a game record",
    storeReview: openMistakReview,
    arrivals: {
      "the import page": { path: () => `/import#${new URLSearchParams({ tool: "bookmarklet", v: String(BOOKMARK_VERSION),
                                                                         site: "playtak.com", record: THREE_MOVES })}`,
                           button: "Review the game" },
      "the shared review's arrival": { path: () => `/review#packed=${mistakShared()}`, button: "Review it" },
    } },
] as const;
type Site = (typeof SITES)[number];
const PREVIEWS: Record<string, string | undefined> = { Cyanotype: CYANOTYPE, Mistak: MISTAK };
const skipNoSite = (name: string) =>
  test.skip(name in PREVIEWS && !PREVIEWS[name], `${name.toUpperCase()}_BASE_URL gives no ${name} preview`);

/** The phones of the tests, by their width: a small one, a common Android phone and a common iPhone. */
const PHONES = { 320: 640, 360: 740, 390: 844 } as const;
const phone = (width: keyof typeof PHONES) => ({ width, height: PHONES[width] });

/** The consent banner. */
const card = (page: Page) => page.locator("div.fixed[role=region]");
/** A property of the room at the end of the page's area (site.css, #page::after). */
const room = (page: Page, property: "height" | "content") =>
  page.evaluate(property => getComputedStyle(document.getElementById("page")!, "::after")[property], property);

/** How many pixels of the failure line and its help line (the next paragraph) the player cannot read: under the card,
 *  or out of the window. -1 with no line. */
const underCard = (page: Page) => page.evaluate(() => {
  const alert = document.querySelector("p[role=alert]");
  if (!alert) return -1;
  const help = alert.nextElementSibling?.tagName === "P" ? alert.nextElementSibling : null;
  const a = alert.getBoundingClientRect(), h = help?.getBoundingClientRect() ?? a;
  const c = document.querySelector("div.fixed[role=region]")?.getBoundingClientRect();
  const across = c && Math.min(a.right, h.right, c.right) - Math.max(Math.min(a.left, h.left), c.left) > 0;
  const end = across ? c.top : document.documentElement.clientHeight;
  return Math.round(Math.max(0, -a.top) + Math.max(0, h.bottom - end));
});

/** The player scrolls the control to 8 px above the card (when it is lower) and taps it, or on a screen with a mouse
 *  clicks it. */
async function pressAboveCard(page: Page, control: Locator) {
  const top = await card(page).evaluate(c => c.getBoundingClientRect().top);
  const desktop = await control.evaluate((b, top) => {
    const dy = b.getBoundingClientRect().bottom - (top - 8);
    const desktop = matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (dy > 0) (desktop ? document.getElementById("page")! : window).scrollBy(0, dy);
    return desktop;
  }, top);
  expect(await control.evaluate(b => b.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top);
  await (desktop ? control.click({ timeout: 10_000 }) : control.tap({ timeout: 10_000 }));
}

/** The part of the window that the card covers: from the window's bottom edge to the card's top. The window less its
 *  scroll bars (clientHeight): a page wider than the window has a scroll bar at its foot, above which the card sits. */
const cardCover = (page: Page) => card(page).evaluate(c => document.documentElement.clientHeight - c.getBoundingClientRect().top);
const scrollTop = (page: Page) => page.evaluate(() => window.scrollY + document.getElementById("page")!.scrollTop);

/** Opens the Review tab, with the card, and the player taps "Load a review file" just above the card: the file
 *  chooser that opens. */
async function tapLoadFile(page: Page, at: (path: string) => string) {
  await page.goto(at("/review"));
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await expect(fileInput(page).and(page.locator("[data-ready]"))).toBeAttached({ timeout: 60_000 });
  const chooser = page.waitForEvent("filechooser", { timeout: 10_000 });
  await pressAboveCard(page, page.locator("label:has(input[type=file])"));
  return chooser;
}

/** Every layout shift of the page since it opened, added up: at least the browser's Cumulative Layout Shift, which counts
 *  the largest burst alone. WebKit does not measure it: there this gives 0. */
const layoutShift = (page: Page) => page.evaluate(async () => {
  await new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn)));
  const observer = new PerformanceObserver(() => {});
  observer.observe({ type: "layout-shift", buffered: true });
  const shifts = observer.takeRecords() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[];
  observer.disconnect();
  return shifts.filter(shift => !shift.hadRecentInput).reduce((sum, shift) => sum + shift.value, 0);
});

/** The page waits for what `release` lets go, with the card on it and the card's room in the window. Then its `content`
 *  comes. */
async function opensUnderCard(page: Page, content: Locator, release: () => unknown) {
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  // The room is the area's last part. Below the window, its move would be no shift with or without the cure
  await expect.poll(() => page.evaluate(() => {
    const area = document.getElementById("page")!, height = parseFloat(getComputedStyle(area, "::after").height);
    return height > 0 && area.getBoundingClientRect().bottom - height < document.documentElement.clientHeight;
  })).toBe(true);
  await expect(content).toHaveCount(0);
  await release();
  await expect(content).toBeVisible({ timeout: 120_000 });
}

/** The step bar's height (--step-dock), when one is fixed at the window's foot: else 0. */
const dock = (page: Page) => page.evaluate(() =>
  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--step-dock")) || 0);

/** While the card shows, the room at the end of the page's area is as tall as the card's cover, less the step bar's
 *  own room when a bar is at the window's foot (a game in progress), and the page's content (its footer last) ends
 *  above the card once the page scrolls to its end. The content is what the page scrolls: a part fixed to the window,
 *  as the step bar under the card, is not. Nor is a control for screen readers alone (sr-only, 1 pixel high), which the
 *  area's scroll does not move. */
async function endAboveCard(page: Page) {
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  // Once the card stops changing its height: its text wraps again when the page's scroll bar comes
  await expect.poll(async () => Math.abs(parseFloat(await room(page, "height")) - (await cardCover(page) - await dock(page))))
    .toBeLessThan(0.5);
  const cover = await cardCover(page);
  await page.evaluate(() => { // the document, or on a screen with a mouse the area
    for (const scrolls of [document.documentElement, document.getElementById("page")!]) scrolls.scrollTo(0, scrolls.scrollHeight);
  });
  const last = await page.evaluate(() => {
    const area = document.getElementById("page")!;
    const fixed = (e: Element | null): boolean =>
      !!e && e !== area && (getComputedStyle(e).position === "fixed" || fixed(e.parentElement));
    return Math.max(...[...area.querySelectorAll("*")].filter(e => !fixed(e))
      .map(e => e.getBoundingClientRect()).filter(r => r.height > 1).map(r => r.bottom));
  });
  expect(last).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight) - cover + 0.5);
}

/** Loads the site's review file on the Review tab, with the card, and the load fails: each write of the store
 *  fails. */
async function failFile(page: Page, { at, file }: Site) {
  await uncopyableWrites(page);
  await (await tapLoadFile(page, at)).setFiles(file);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 60_000 });
}

/** Opens the Review tab, with the card, and reviews a paste that is not a game record: the player taps Review just
 *  above the card. */
async function failPaste(page: Page, { at, paste }: Site) {
  await page.goto(at("/review"));
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await page.getByLabel(paste, { exact: true }).fill("this is not a game record");
  await pressAboveCard(page, page.getByRole("button", { name: "Review", exact: true }));
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 60_000 });
}

/** Deletes the first of `count` kept games on the Review tab, with the card or once the visitor `answered` it, and the
 *  browser fails the delete. Then the player reads the whole line: in the window, and no part of it under the card. */
async function failDelete(page: Page, { at, game }: Site, { count = 1, answered = false } = {}) {
  await failDeletes(page);
  await openKeptGames(page, at("/review"), game(), count);
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  if (answered) await card(page).getByRole("button", { name: "Decline" }).click();
  await deleteGame(page);
  await expect(page.getByRole("alert")).toHaveText("The site did not delete the game. Try again.");
  await expect.poll(() => underCard(page)).toBe(0);
}

for (const site of SITES) {
  test.describe(`${site.name}, a phone`, () => {
    test.use({ hasTouch: true });
    test.beforeEach(() => skipNoSite(site.name));

    for (const width of [320, 360, 390] as const) {
      test.describe(`${width} px wide`, () => {
        test.use({ viewport: phone(width) });

        test("the review file's failure line and its help line scroll clear of the card", async ({ page }) => {
          await failFile(page, site);
          await expect.poll(() => underCard(page)).toBe(0);
        });

        test("the paste's failure line scrolls clear of the card", async ({ page }) => {
          await failPaste(page, site);
          await expect.poll(() => underCard(page)).toBe(0);
        });

        test("the line of a game not deleted scrolls clear of the card", ({ page }) => failDelete(page, site));

        test("the line of a game not deleted is in the window in a long list, with the banner answered",
             ({ page }) => failDelete(page, site, { count: 30, answered: true }));

        test("Load a review file can scroll clear of the card and takes a tap", async ({ page }) => {
          await tapLoadFile(page, site.at);
        });
      });
    }

    test.describe("360 px wide", () => {
      test.use({ viewport: phone(360) });

      test("while the card shows, the page's end scrolls above it; once answered, the room goes and a failure line does not move the page",
           async ({ page }) => {
        await page.goto(site.at("/review"));
        await endAboveCard(page);
        await card(page).getByRole("button", { name: "Decline" }).click();
        await expect(card(page)).toHaveCount(0);
        // Once answered, no room
        expect(await room(page, "height")).toBe("0px");
        // A review file that cannot load, with "Load a review file" at the window's foot, in a window as short as a
        // phone's with its keyboard open: its failure line shows below the window, and the page does not scroll to it
        await page.setViewportSize({ width: 360, height: 360 });
        await page.locator("label:has(input[type=file])")
          .evaluate(b => window.scrollBy(0, b.getBoundingClientRect().bottom - document.documentElement.clientHeight));
        const before = await scrollTop(page);
        await fileInput(page).setInputFiles({ name: "review.json", mimeType: "application/json", buffer: Buffer.from("{}") });
        await expect(page.getByRole("alert")).toBeAttached({ timeout: 60_000 });
        await page.waitForTimeout(500);
        expect(await scrollTop(page)).toBe(before);
        expect(await page.getByRole("alert").evaluate(a => a.getBoundingClientRect().top - document.documentElement.clientHeight))
          .toBeGreaterThan(0);
      });

      test("for a player who asks for reduced motion, the failure line is clear of the card at once", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await failFile(page, site);
        expect(await underCard(page)).toBe(0);
      });
    });

    test.describe("390 px wide", () => {
      test.use({ viewport: phone(390) });

      // The card comes while the page shows one line, and the room for it stands under that line, in the window. The
      // content then comes and pushes the room down. Each case holds what the page waits for until the room is there, so
      // that the two come in this order on a slow machine too.
      test("a stored review that opens under the card is no layout shift", async ({ page }) => {
        await site.storeReview(page);
        const other = await page.context().newPage();
        await other.goto(site.at("/about"));
        const release = await holdGames(other);
        await page.reload();
        await opensUnderCard(page, page.locator("main.review:not([aria-busy])"), release);
        expect(await layoutShift(page)).toBeLessThan(0.1);
      });

      test("a shared review's arrival that opens under the card is no layout shift", async ({ page }) => {
        const { path, button } = site.arrivals["the shared review's arrival"];
        let release = () => {};
        const released = new Promise<void>(resolve => { release = resolve; });
        await page.route("**/engine/manifest.json", async route => { await released; await route.continue(); });
        await page.goto(site.at(path()));
        await opensUnderCard(page, page.getByRole("button", { name: button, exact: true }), release);
        expect(await layoutShift(page)).toBeLessThan(0.1);
      });
    });

    for (const width of [360, 390] as const) {
      test.describe(`${width} px wide, a failed keep`, () => {
        test.use({ viewport: phone(width) });
        for (const [name, { path, button }] of Object.entries(site.arrivals)) {
          test(`${name}: the failure line and its help line are clear of the card`, async ({ page }) => {
            await uncopyableWrites(page);
            await page.goto(site.at(path()));
            // Once the button takes a click (the import page's check of the record), from code: it may be under the
            // card
            if (button) {
              const keep = page.getByRole("button", { name: button, exact: true });
              await expect(keep).toBeEnabled({ timeout: 120_000 });
              await keep.dispatchEvent("click");
            }
            await expect(page.getByRole("alert")).toBeVisible({ timeout: 120_000 });
            await expect(card(page)).toBeVisible({ timeout: 60_000 });
            await expect.poll(() => underCard(page)).toBe(0);
          });
        }
      });
    }
  });

  test.describe(`${site.name}, a window 390 px wide with a mouse`, () => {
    test.use({ viewport: phone(390) });
    test.beforeEach(() => skipNoSite(site.name));

    test("while the card shows, the page's end scrolls above it in the page's area", async ({ page }) => {
      await page.goto(site.at("/review"));
      await endAboveCard(page);
      expect(await page.evaluate(() => document.getElementById("page")!.scrollTop)).toBeGreaterThan(0);
    });
  });

  // From 640 pixels up to about 800, the card reaches under the line's place at the right of its row
  for (const width of [640, 700, 768, 800, 1280]) {
    test.describe(`${site.name}, a window ${width} px wide with a mouse`, () => {
      test.use({ viewport: { width, height: 800 } });
      test.beforeEach(() => skipNoSite(site.name));

      test("the line of a game not deleted is clear of the card", ({ page }) => failDelete(page, site));
      test("so is the line of the first game of a long list", ({ page }) => failDelete(page, site, { count: 30 }));
    });
  }

  test.describe(`${site.name}, a screen 1280 px wide with a mouse`, () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    test.beforeEach(() => skipNoSite(site.name));

    test("the review file's failure line is clear of the card, and the page keeps no room for it", async ({ page }) => {
      await failFile(page, site);
      await expect.poll(() => underCard(page)).toBe(0);
      expect(await room(page, "content")).toBe("none");
    });

    test("the line of a game not deleted is in the window in a long list, with the banner answered",
         ({ page }) => failDelete(page, site, { count: 30, answered: true }));
  });
}

/** The sites whose review these cases open, each with the way it opens a game's review with the engine off. */
const REVIEWS = [
  { name: "Hedge School", open: openHedgeSchoolReview },
  { name: "Mistak", open: openMistakReview },
] as const;

for (const { name, open } of REVIEWS) {
  test.describe(`${name}, the review in one column on a phone`, () => {
    test.use({ hasTouch: true, viewport: phone(360) });
    test.beforeEach(() => skipNoSite(name));

    test("the step bar keeps its own room, and the card's room is the rest of its cover", async ({ page }) => {
      await open(page);
      await expect(card(page)).toBeVisible({ timeout: 60_000 });
      await expect.poll(() => dock(page)).toBeGreaterThan(0);
      await expect.poll(async () => Math.abs(parseFloat(await room(page, "height")) - (await cardCover(page) - await dock(page))))
        .toBeLessThan(0.5);
    });
  });
}

test.describe("Mistak, Practice on a phone", () => {
  test.use({ hasTouch: true });
  test.beforeEach(() => skipNoSite("Mistak"));

  for (const width of [320, 360, 390] as const) {
    test.describe(`${width} px wide`, () => {
      test.use({ viewport: phone(width) });

      test("Practice's start: while the card shows, the page's end scrolls above it", async ({ page }) => {
        await page.goto(atMistak("/practice"));
        await endAboveCard(page);
      });

      test("a game in progress: while the card shows, the step bar keeps its own room and the page's end scrolls above the card",
           async ({ page }) => {
        await practiceGameOn(page);
        await expect.poll(() => dock(page)).toBeGreaterThan(0);
        await endAboveCard(page);
      });
    });
  }
});
