// Below the layout test's 360 pixels: pages that were wider than a 320-pixel window, each on every site that has it.
// Each case checks that neither the page nor the page area (#page, which scrolls with a mouse) scrolls sideways. The
// faults showed in Linux's font, DejaVu Sans, which is wider than Windows' Segoe UI: run them with HS_TEST_FONTS on
// Windows (page-log.ts). The Tests workflow draws them in DejaVu Sans by itself.
//   - The board editor: the position's field kept its default width of 20 characters as its least width, which made
//     the panel wider than the window (each site's editor page, the field's `w-0`).
//   - The Notices page: a library's URL in its copyright line could not break (packages/site, LibraryNotices.svelte).
//   - The header: in the early edition, in DejaVu Sans, the row did not fit 320 pixels with "Early Access" on Hedge
//     School and Cyanotype, and pushed the theme button out of the window (packages/site, SiteName.svelte: the label
//     shows "EA" when the row does not fit with "Early Access").
// Run: npx playwright test tests/narrow.spec.ts (the previews running first).
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { CYANOTYPE, LITE, toolLink } from "./cyanotype-review.ts";
import { MISTAK, NO_MISTAK, atMistak, keepEngineOff } from "./mistak-review.ts";
import { ENGINE_KEY } from "../src/lib/keys.ts";
import { ENGINE_KEY as CYANOTYPE_ENGINE_KEY } from "../../cyanotype/src/lib/site.ts";

const NO_CYANOTYPE = "CYANOTYPE_BASE_URL gives no Cyanotype preview";

/** The page's and the page area's sideways scroll, each with what passes its right edge furthest (the elements, then
 *  the text runs, outside any box that clips them): empty when neither scrolls sideways. It measures once every font
 *  face has loaded and the layout has followed: the position's monospaced font (Fira Code) comes after the field
 *  shows, and makes the field's default width a sixth wider. */
async function scrollsSideways(page: Page): Promise<string[]> {
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.evaluate(() => {
    const root = document.documentElement, area = document.getElementById("page");
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}.${[...e.classList].slice(0, 4).join(".")}`;
    /** Whether a box between `e` and the page's scroller clips `e` sideways (`e` itself too, with `self`). */
    const clipped = (e: Element, self: boolean) => {
      for (let a = self ? e : e.parentElement; a && a !== root && a !== area; a = a.parentElement)
        if (getComputedStyle(a).overflowX !== "visible") return true;
      return false;
    };
    /** The text runs past the edge in an element that ends inside it, as a long word in a paragraph: the first 3. */
    const texts = (scroller: HTMLElement, edge: number) => {
      const found: string[] = [], walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n && found.length < 3; n = walker.nextNode()) {
        const range = document.createRange(), parent = n.parentElement!;
        range.selectNodeContents(n);
        const right = Math.max(...[...range.getClientRects()].map(r => r.right));
        if (right > edge + 0.5 && parent.getBoundingClientRect().right <= edge + 0.5 && !clipped(parent, true))
          found.push(`text in ${name(parent)} to ${right.toFixed(1)} "${(n.textContent ?? "").trim().slice(0, 60)}"`);
      }
      return found;
    };
    const past = (scroller: HTMLElement, edge: number) => [...scroller.querySelectorAll("*")]
      .map(e => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ e, r }) => r.width > 0 && r.right > edge + 0.5 && !clipped(e, false))
      .sort((a, b) => b.r.right - a.r.right).slice(0, 3)
      .map(({ e, r }) => `${name(e)} to ${r.right.toFixed(1)} "${(e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40)}"`)
      .concat(texts(scroller, edge)).join("; ");
    const out: string[] = [];
    if (root.scrollWidth > root.clientWidth + 1)
      out.push(`the page: ${root.scrollWidth} in ${root.clientWidth}; ${past(root, root.clientWidth)}`);
    if (area && area.scrollWidth > area.clientWidth + 1)
      out.push(`the page area: ${area.scrollWidth} in ${area.clientWidth}; ` +
               past(area, area.getBoundingClientRect().left + area.clientLeft + area.clientWidth));
    return out;
  });
}

const at320 = (page: Page) => page.setViewportSize({ width: 320, height: 700 });

test("Hedge School's board editor at 320 pixels does not scroll sideways", async ({ page }) => {
  await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
  await at320(page);
  await page.goto("/editor");
  await expect(page.locator("#position-text")).toBeVisible({ timeout: 120_000 });
  expect(await scrollsSideways(page)).toEqual([]);
});

test("Cyanotype's board editor at 320 pixels does not scroll sideways", async ({ page }) => {
  test.skip(!CYANOTYPE, NO_CYANOTYPE);
  await keepBefore(page, CYANOTYPE_ENGINE_KEY, { on: false, ...LITE });
  await at320(page);
  await page.goto(new URL("/editor", CYANOTYPE).href);
  await expect(page.locator("#position-text")).toBeVisible({ timeout: 120_000 });
  expect(await scrollsSideways(page)).toEqual([]);
});

// A position that no game reaches gives the panel its longest text: the two reasons.
test("Mistak's board editor at 320 pixels does not scroll sideways", async ({ page }) => {
  test.skip(!MISTAK, NO_MISTAK);
  await keepEngineOff(page);
  await at320(page);
  await page.goto(atMistak(`/editor#${new URLSearchParams({ position: "x6/x6/x2,2C,x3/x2,1C,x3/x,2S,x4/2,1,1212121,x3 1 5" })}`));
  await expect(page.getByText("No game reaches this position:")).toBeVisible({ timeout: 120_000 });
  expect(await scrollsSideways(page)).toEqual([]);
});

for (const [site, base, skip] of [["Hedge School", "", ""], ["Cyanotype", CYANOTYPE, NO_CYANOTYPE],
                                  ["Mistak", MISTAK, NO_MISTAK]] as const) {
  test(`${site}'s Notices page at 320 pixels does not scroll sideways`, async ({ page }) => {
    test.skip(base === undefined, skip);
    await at320(page);
    await page.goto(base ? new URL("/notices", base).href : "/notices");
    await expect(page.getByText("These libraries are under the MIT licence")).toBeVisible();
    expect(await scrollsSideways(page)).toEqual([]);
  });
}

/** Whether the case draws the pages in Linux's font, DejaVu Sans: in the Tests workflow, or with HS_TEST_FONTS. */
const LINUX_FONT = Boolean(process.env.HS_TEST_FONTS) || process.platform === "linux";

/** The header as it shows, once the fonts have loaded: the edition's label ("Early Access", "EA", or "nothing" when
 *  neither is in its box), how many links in it are named "Early Access" for assistive technology, and the header's
 *  links and buttons that leave the window. */
async function header(page: Page) {
  await page.waitForFunction(() => document.fonts.status === "loaded");
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const named = await page.locator("header").getByRole("link", { name: "Early Access", exact: true }).count();
  return { named, ...(await page.evaluate(() => {
    const a = document.querySelector('header a[href="/about#early-access"]');
    const full = a?.querySelector("[data-full]"), short = a?.querySelector("[data-short]");
    /** Whether `e` shows whole: inside `box`, the box that clips it. */
    const whole = (e: Element, box: Element) => {
      const r = e.getBoundingClientRect(), b = box.getBoundingClientRect();
      return r.width > 0 && r.left >= b.left - 0.5 && r.right <= b.right + 0.5 && r.top >= b.top - 0.5 && r.bottom <= b.bottom + 0.5;
    };
    // A label with no short form (before SiteName had one) shows "Early Access" whole.
    const label = !a ? "no label" : !full || !short || whole(full, a) ? "Early Access"
      : whole(short, short.parentElement!) ? "EA" : "nothing";
    const width = document.documentElement.clientWidth;
    const out = [...document.querySelectorAll("header a, header button")]
      .map(e => ({ e, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.left < -0.5 || r.right > width + 0.5))
      .map(({ e, r }) => `${e.getAttribute("aria-label") ?? (e.textContent ?? "").trim()} at ${r.left.toFixed(1)} to ${r.right.toFixed(1)} of ${width}`);
    return { label, out };
  })) };
}

// The header in a 320-pixel window: in DejaVu Sans the row does not fit with "Early Access" on Hedge School (it needs
// 357.6 pixels) and Cyanotype (342.4), and the label shows "EA" (packages/site, SiteName.svelte). Mistak's row fits
// (297.8), and keeps "Early Access". On every site and in every font, the label is the link named "Early Access", the
// menu's and the theme's buttons are in the window, and the page does not scroll sideways. Each site's pages: the home
// page, the Review tab, and Cyanotype's import page and Mistak's editor. At 390 pixels "Early Access" fits everywhere.
const SHORT_AT_320: Record<string, boolean> = { "Hedge School": true, Cyanotype: true, Mistak: false };
for (const [site, base, skip, paths] of [["Hedge School", "", "", ["/", "/review"]],
                                         ["Cyanotype", CYANOTYPE, NO_CYANOTYPE, ["/", "/review", "/import"]],
                                         ["Mistak", MISTAK, NO_MISTAK, ["/", "/review", "/editor"]]] as const) {
  for (const touch of [false, true]) {
    const input = touch ? "with touch" : "with a mouse";
    test.describe(`${site}'s header ${input}`, () => {
      test.use({ hasTouch: touch });
      test(`at 320 pixels keeps its items in the window`, async ({ page }) => {
        test.skip(base === undefined, skip);
        if (site === "Hedge School") await keepBefore(page, ENGINE_KEY, { on: false, gpu: "off" });
        else if (site === "Cyanotype") await keepBefore(page, CYANOTYPE_ENGINE_KEY, { on: false, ...LITE });
        else await keepEngineOff(page);
        await at320(page);
        for (const path of paths) {
          // The import page with a tool's game in its address: alone, it leads to the tools page.
          await page.goto(path === "/import" ? toolLink({ at: 5 }) : base ? new URL(path, base).href : path);
          if (path === "/import") {
            await expect(page.getByRole("button", { name: "Analyze on the board" })).toBeVisible({ timeout: 120_000 });
          }
          // The editor's field asks for its font, Fira Code, only once it shows, and is narrower before it.
          if (path === "/editor") await expect(page.locator("#position-text")).toBeVisible({ timeout: 120_000 });
          const shows = await header(page);
          const want = LINUX_FONT ? (SHORT_AT_320[site] ? "EA" : "Early Access") : shows.label;
          expect({ ...shows, page: new URL(page.url()).pathname }).toEqual({ named: 1, label: want, out: [], page: path });
          expect(await scrollsSideways(page), path).toEqual([]);
        }
      });
      // Beside a page that scrolls, a touch screen's scroll bar lies over the page: the 15 pixels that it takes here
      // are the test's, so this narrowest width is for the mouse's frame, where the header is the window's width.
      if (!touch) test("at 280 pixels keeps its items in the window", async ({ page }) => {
        test.skip(base === undefined, skip);
        await page.setViewportSize({ width: 280, height: 700 });
        await page.goto(base ? new URL("/", base).href : "/");
        expect((await header(page)).out).toEqual([]);
      });
      test(`at 390 pixels shows "Early Access"`, async ({ page }) => {
        test.skip(base === undefined, skip);
        await page.setViewportSize({ width: 390, height: 700 });
        await page.goto(base ? new URL("/", base).href : "/");
        expect(await header(page)).toEqual({ named: 1, label: "Early Access", out: [] });
      });
    });
  }
}
