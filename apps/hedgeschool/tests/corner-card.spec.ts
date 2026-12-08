// The consent banner on a phone (packages/site's CornerCard, Hedge School's design 25), on both sites, while the
// visitor has not answered it. Below 640 pixels the card spans the window's foot and covers up to 410 px of it. While
// it shows, the page keeps room at its end as tall as the part that it covers (site.css), so that every line can
// scroll above it, and a new line that says why a load failed, with its help line, scrolls clear of it
// (intoViewClearOfCard, pageScroll.ts): the Review tab's review file and paste, the import page and the shared review's
// arrival. With the banner answered, the room goes and a failure line does not move the page. From 640 pixels the card
// is narrower than the window and the page keeps no room. A touch screen, as a phone: the document scrolls (site.css).
// The review file and the keeps fail with the browser's site data blocked. Mistak shows no banner.
// Cyanotype's cases skip when CYANOTYPE_BASE_URL gives no preview. Run: npx playwright test tests/corner-card.spec.ts
// --project=chromium, with BASE_URL and CYANOTYPE_BASE_URL.
import { expect, test, type BrowserContext, type Locator, type Page } from "./page-log.ts";
import { reviewLink } from "../../../packages/analysis/src/share.ts";
import { parseRecord } from "../src/lib/game/record.ts";
import { ENCLOSURE_CODE } from "../src/lib/game/share.ts";
import { parseRecord as readBlueprints } from "../../cyanotype/src/lib/game/record.ts";
import { reviewLink as blueprintsLink } from "../../cyanotype/src/lib/game/share.ts";
import { CYANOTYPE, testRecord, toolLink } from "./cyanotype-review.ts";

const FIXTURE = "tests/fixtures/hedgefund-review.json";
/** A review that ran with a CPU module and a network that neither site has: the arrival keeps its game first. */
const RUN = { module: "0".repeat(64), model: "0".repeat(64), visits: 1024 };
const sent = <G extends { tags: Record<string, string> }>(game: G) => ({ ...game, tags: { ...game.tags, Blue: "Ann", Red: "Bo" } });
const RECORD = "1. D10-G10 2. N11-Q10 L10-N11 *";

/** A site as these tests use it: its name, an address on it, and its pages with a failure line after a failed keep,
 *  each by its address and the button that keeps the game. */
const SITES = [
  { name: "Hedge School", at: (path: string) => path,
    arrivals: () => ({
      "the import page": { path: `/import#${new URLSearchParams({ tool: "bookmarklet", v: "1", site: "meaf.us", record: RECORD })}`,
                           button: "Review the game" },
      "the shared review's arrival": { path: reviewLink("", RUN, sent(parseRecord(RECORD)), [], ENCLOSURE_CODE), button: "Review it" },
    }) },
  { name: "Cyanotype", at: (path: string) => new URL(path, CYANOTYPE).href,
    arrivals: () => ({
      "the import page": { path: toolLink({ at: 5 }), button: "Review the game" },
      "the shared review's arrival": { path: blueprintsLink("", sent(readBlueprints(testRecord(2))), [], RUN), button: "Review it" },
    }) },
] as const;
const skipNoSite = (name: string) => test.skip(name === "Cyanotype" && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");

/** Blocked site data, as in a private window: each page opens no database (IndexedDB's open throws SecurityError), from
 *  before the page's code runs. */
const blockStorage = (target: Page | BrowserContext) => target.addInitScript(() => {
  IDBFactory.prototype.open = () => { throw new DOMException("blocked", "SecurityError"); };
});
/** The consent banner. */
const card = (page: Page) => page.locator("div.fixed[role=region]");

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

/** The player scrolls the control to 8 px above the card (when it is lower) and taps it, or clicks it with a mouse. */
async function pressAboveCard(page: Page, control: Locator, touch: boolean) {
  const top = await card(page).evaluate(c => c.getBoundingClientRect().top);
  await control.evaluate((b, top) => {
    const dy = b.getBoundingClientRect().bottom - (top - 8);
    const desktop = matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (dy > 0) (desktop ? document.getElementById("page")! : window).scrollBy(0, dy);
  }, top);
  expect(await control.evaluate(b => b.getBoundingClientRect().bottom)).toBeLessThanOrEqual(top);
  await (touch ? control.tap({ timeout: 10_000 }) : control.click({ timeout: 10_000 }));
}

const scrollTop = (page: Page) => page.evaluate(() => window.scrollY + document.getElementById("page")!.scrollTop);
/** The part of the window that the card covers: from the window's bottom edge to the card's top. The window less its
 *  scroll bars (clientHeight): a page wider than the window has a scroll bar at its foot, above which the card sits. */
const cardCover = (page: Page) => card(page).evaluate(c => document.documentElement.clientHeight - c.getBoundingClientRect().top);

/** Opens the Review tab, with the card, and loads the review file that fails (the storage blocked): the player taps
 *  "Load a review file" just above the card. */
async function failFile(page: Page, at: (path: string) => string, touch = true) {
  await blockStorage(page);
  await page.goto(at("/review"));
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('input[type="file"][accept*="json"][data-ready]')).toBeAttached({ timeout: 60_000 });
  const chooser = page.waitForEvent("filechooser", { timeout: 10_000 });
  await pressAboveCard(page, page.locator("label:has(input[type=file])"), touch);
  await (await chooser).setFiles(FIXTURE);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 60_000 });
}

/** Opens the Review tab, with the card, and reviews a paste that is not a game record: the player taps Review just
 *  above the card. */
async function failPaste(page: Page, at: (path: string) => string) {
  await page.goto(at("/review"));
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await page.locator("textarea#record").fill("this is not a game record");
  await pressAboveCard(page, page.getByRole("button", { name: "Review", exact: true }), true);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 60_000 });
}

/** The phones of the tests: a small one, a common Android phone and a common iPhone. */
const PHONES = { 320: 640, 360: 740, 390: 844 } as const;

for (const site of SITES) {
  test.describe(`${site.name}, a phone`, () => {
    test.use({ hasTouch: true });
    test.beforeEach(() => skipNoSite(site.name));

    for (const width of [320, 360, 390] as const) {
      test.describe(`${width} px wide`, () => {
        test.use({ viewport: { width, height: PHONES[width] } });

        test("the review file's failure line and its help line scroll clear of the card", async ({ page }) => {
          await failFile(page, site.at);
          await expect.poll(() => underCard(page)).toBe(0);
        });

        test("the paste's failure line scrolls clear of the card", async ({ page }) => {
          await failPaste(page, site.at);
          await expect.poll(() => underCard(page)).toBe(0);
        });

        test("Load a review file can scroll clear of the card and takes a tap", async ({ page }) => {
          await page.goto(site.at("/review"));
          await expect(card(page)).toBeVisible({ timeout: 60_000 });
          await expect(page.locator('input[type="file"][data-ready]')).toBeAttached({ timeout: 60_000 });
          const chooser = page.waitForEvent("filechooser", { timeout: 10_000 });
          await pressAboveCard(page, page.locator("label:has(input[type=file])"), true);
          await chooser;
        });
      });
    }

    test.describe("360 px wide", () => {
      test.use({ viewport: { width: 360, height: 740 } });

      test("while the card shows, the page's end scrolls above it; once answered, the room goes and a failure line does not move the page",
           async ({ page }) => {
        await page.goto(site.at("/review"));
        await expect(card(page)).toBeVisible({ timeout: 60_000 });
        // The room at the end of the page's area is as tall as the card's cover (once the card stops changing its height:
        // its text wraps again when the page's scroll bar comes)
        const room = () => page.evaluate(() => getComputedStyle(document.getElementById("page")!, "::after").height);
        await expect.poll(async () => Math.abs(parseFloat(await room()) - await cardCover(page))).toBeLessThan(0.5);
        const cover = await cardCover(page);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        // The page's content (its footer last), above the card at the page's end
        const last = await page.evaluate(() => {
          const range = document.createRange();
          range.selectNodeContents(document.getElementById("page")!);
          return range.getBoundingClientRect().bottom;
        });
        expect(last).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight) - cover + 0.5);
        await card(page).getByRole("button", { name: "Decline" }).click();
        await expect(card(page)).toHaveCount(0);
        // Once answered, no room
        expect(await room()).toBe("0px");
        // A failure line now: the page does not scroll
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator("textarea#record").fill("this is not a game record");
        await page.getByRole("button", { name: "Review", exact: true }).evaluate((b: HTMLElement) => b.click());
        await expect(page.getByRole("alert")).toBeVisible({ timeout: 60_000 });
        await page.waitForTimeout(500);
        expect(await scrollTop(page)).toBe(0);
      });

      test("for a player who asks for reduced motion, the failure line is clear of the card at once", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await failFile(page, site.at);
        expect(await underCard(page)).toBe(0);
      });
    });

    for (const width of [360, 390] as const) {
      test.describe(`${width} px wide, a failed keep`, () => {
        test.use({ viewport: { width, height: PHONES[width] } });
        for (const [name, { path, button }] of Object.entries(site.arrivals())) {
          test(`${name}: the failure line and its help line are clear of the card`, async ({ page }) => {
            await blockStorage(page);
            await page.goto(site.at(path));
            // Once the button takes a click (the import page's check of the record), from code: it may be under the card
            const keep = page.getByRole("button", { name: button, exact: true });
            await expect(keep).toBeEnabled({ timeout: 120_000 });
            await keep.dispatchEvent("click");
            await expect(page.getByRole("alert")).toBeVisible({ timeout: 120_000 });
            await expect(card(page)).toBeVisible({ timeout: 60_000 });
            await expect.poll(() => underCard(page)).toBe(0);
          });
        }
      });
    }
  });

  test.describe(`${site.name}, a screen 1280 px wide with a mouse`, () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    test.beforeEach(() => skipNoSite(site.name));

    test("the review file's failure line is clear of the card, and the page keeps no room for it", async ({ page }) => {
      await failFile(page, site.at, false);
      await expect.poll(() => underCard(page)).toBe(0);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById("page")!, "::after").content)).toBe("none");
    });
  });
}
