// Below the layout test's 360 pixels: pages that were wider than a 320-pixel window, each on every site that has it.
// Each case checks that neither the page nor the page area (#page, which scrolls with a mouse) scrolls sideways. The
// faults showed in Linux's font, DejaVu Sans, which is wider than Windows' Segoe UI: run them with HS_TEST_FONTS on
// Windows (page-log.ts). The Tests workflow draws them in DejaVu Sans by itself.
//   - The board editor: the position's field kept its default width of 20 characters as its least width, which made
//     the panel wider than the window (each site's editor page, the field's `w-0`).
//   - The Notices page: a library's URL in its copyright line could not break (packages/site, LibraryNotices.svelte).
// The header's row is not checked here: in the early edition, in DejaVu Sans, it does not fit 320 pixels on Hedge
// School and Cyanotype. Run: npx playwright test tests/narrow.spec.ts (the previews running first).
import { expect, test, type Page } from "./page-log.ts";
import { keepBefore } from "./keep-before.ts";
import { CYANOTYPE, LITE } from "./cyanotype-review.ts";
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
