// Checks the userscripts of Hedge School and Cyanotype (/hedge-school.user.js, /cyanotype.user.js) in the browser, each
// on a stand-in of the pages that its header matches: strategyjam.org for both, and meaf.us for Hedge School. The
// stand-ins (tests/fixtures/strategyjam-enclosure.html, strategyjam-blueprints.html and meaf-game.html) are written by
// hand, with made-up players. Playwright's routes serve each at the game site's address, and the browser resolves no
// address of the two sites (playwright.config.ts), so nothing goes to them. Tampermonkey's functions are stubs
// (userscript-page.ts). The script's button stands in its shadow host, at the place that the tools page names, with
// its label and its picture. A click opens the site's import page with the game, which the preview shows, and the
// Analysis board opens at the position that the game's page showed. The button's border is one rule for every site
// (packages/import/src/userscript.ts), so its cases run on Hedge School's script alone. mistak-tools.spec.ts checks
// Mistak's userscript.
// Run, with BASE_URL and CYANOTYPE_BASE_URL: npm run test:layout -- --project=chromium tests/userscripts.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "./page-log.ts";
import { BOARD_AT_KEY } from "../src/lib/keys.ts";
import { HEAD_COAT, HEAD_SILHOUETTE } from "../src/lib/collie.ts";
import { LOGO } from "../../cyanotype/src/lib/brand/logo.ts";
import { BOARD_AT_KEY as CYANOTYPE_BOARD_AT_KEY } from "../../cyanotype/src/lib/site.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, noReview } from "./cyanotype-review.ts";
import { PHONE, TAP_MS, touchOn } from "./touch.ts";
import { menuNames, openedTabs, servePage, stubTampermonkey } from "./userscript-page.ts";

/** An address of strategyjam.org or meaf.us: the browser resolves none (playwright.config.ts). */
const OUTSIDE = /^https?:\/\/([^/]*\.)?(strategyjam\.org|meaf\.us)\//;

/** What a test needs of a site: `base`, its preview's address, `id`, the name of its script's files, `host`, the name
 *  of the element that holds the button, and `picture`, the shapes of the button's picture. */
interface Site {
  name: string; base: () => string; id: string; host: string; open: string; boardAt: string;
  picture: readonly (readonly [string, Readonly<Record<string, string | number>>])[];
}
const HEDGE_SCHOOL: Site = {
  name: "Hedge School", base: () => test.info().project.use.baseURL!, id: "hedge-school", host: "hedge-school",
  open: "Open this game in Hedge School", boardAt: BOARD_AT_KEY,
  picture: [["path", { fill: "#fff", d: HEAD_SILHOUETTE }], ["path", { fill: "#0b0c0e", d: HEAD_COAT }]],
};
const CYANOTYPE_SITE: Site = {
  name: "Cyanotype", base: () => CYANOTYPE!, id: "cyanotype",
  host: "cyanotype-tool", // a shadow host needs a custom element's name, which has a hyphen
  open: "Open this game in Cyanotype", boardAt: CYANOTYPE_BOARD_AT_KEY, picture: LOGO,
};

// The game pages. `row` is the page's row that the button ends, with `last`, the row's own last item. Without a row,
// the button is fixed in the window's lower right corner. `length` is the game's length as the import page gives it,
// `at` the moves before the position that the page shows, and `record` the start of the moves in the record.
const PAGES = [
  { site: HEDGE_SCHOOL, game: "strategyjam.org", address: "https://strategyjam.org/enclosure/game/test01",
    file: "strategyjam-enclosure.html", row: { selector: ".enc-legend", last: "can't be cut yet" }, size: 36,
    length: "9 edges", at: "A7-A10 R9-T10 Q10-R8", record: "\n1. A7-A10 2. R9-T10 Q10-R8 3. A7-D10 " },
  { site: HEDGE_SCHOOL, game: "meaf.us", address: "https://meaf.us/sst1/?game=test-01&spectate=1",
    file: "meaf-game.html", row: null, size: 60,
    length: "5 edges", at: "D10-E13 Q10-R8", record: "\n1. D10-E13 2. Q10-R8 O11-Q10 3. " },
  { site: CYANOTYPE_SITE, game: "strategyjam.org", address: "https://strategyjam.org/blueprints/game/test01",
    file: "strategyjam-blueprints.html", row: { selector: ".stage .actions", last: "Resign" }, size: 36,
    length: "9 moves", at: "1@-1,1 1@1,-3 1@1,2", record: "\n1. 1@-1,1 2. 1@1,-3 1@1,2 3. 1@-1,-4 " },
] as const;

/** The text of a stand-in. */
const standIn = (file: string) => readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8");

/** A file that the site's preview serves. */
const served = async (page: Page, site: Site, file: string) => {
  const answer = await page.request.get(new URL(file, site.base()).href);
  expect(answer.status(), file).toBe(200);
  return answer.text();
};

for (const site of [HEDGE_SCHOOL, CYANOTYPE_SITE])
  test(`${site.name}'s userscript starts with its header, which /${site.id}.meta.js serves alone`, async ({ page }) => {
    test.skip(site === CYANOTYPE_SITE && !CYANOTYPE, "CYANOTYPE_BASE_URL gives no Cyanotype preview");
    const header = await served(page, site, `/${site.id}.meta.js`);
    const script = await served(page, site, `/${site.id}.user.js`);
    const alone = /^\/\/ ==UserScript==\n(\/\/ @[a-zA-Z-]+( .*)?\n)+\/\/ ==\/UserScript==\n$/;
    expect(header, "the header alone").toMatch(alone);
    expect(script.startsWith(header), "the script starts with the header").toBe(true);
    expect(script.length).toBeGreaterThan(header.length);
    // The pages that the script runs on: each stand-in below is at one of them, and each has a stand-in.
    const matches = [...header.matchAll(/^\/\/ @match +(.*)$/gm)].map(m => m[1]);
    const pages = PAGES.filter(p => p.site === site).map(p => p.address);
    const matched = pages.map(address => matches.find(m => address.startsWith(m.replace(/\*$/, ""))));
    expect(matched.sort(), "a stand-in for each page").toEqual(matches.sort());
    // Tampermonkey's lists draw the icon as a file: an SVG with no xmlns draws nothing.
    const icon = /^\/\/ @icon +(data:.*)$/m.exec(header)![1];
    expect(await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      return image.decode().then(() => image.naturalWidth, () => 0);
    }, icon), "the icon draws").toBe(64);
  });

for (const { site, game, address, file, row, size, length, at, record } of PAGES)
  test(`${site.name}'s userscript on a ${game} page: the button in its place, and a click opens the game`,
       async ({ page }) => {
    if (site === CYANOTYPE_SITE) {
      const skip = await noReview(page); // Cyanotype's import page checks the game with the engine's rules
      test.skip(!!skip, skip);
      await declineGames(page.context()); // the consent card would cover the board
    }
    const script = await served(page, site, `/${site.id}.user.js`);
    await stubTampermonkey(page);
    const asked = await servePage(page, OUTSIDE, address, standIn(file));
    await page.goto(address);
    await page.addScriptTag({ content: script });

    // The button, in the shadow root of its host, at the end of the page's row or of the page
    const host = page.locator(`${row?.selector ?? "body"} > ${site.host}`).filter({ has: page.getByRole("button") });
    await expect(host, "the button's host").toHaveCount(1);
    expect(await host.evaluate(h => h.shadowRoot?.querySelectorAll("button").length), "in the shadow root").toBe(1);
    const button = host.getByRole("button");
    await expect(button, "the button's label").toHaveAccessibleName(site.open);
    await expect(button).toBeVisible();
    expect(await menuNames(page), "the menu's entry").toEqual([site.open]);

    // Its picture: the site's own shapes, drawn inside the button
    const picture = button.locator("svg");
    const shapes = await picture.evaluate(svg => [...svg.children].map(e =>
      [e.localName, Object.fromEntries([...e.attributes].map(a => [a.name, a.value]))]));
    const drawing = site.picture.map(([tag, attributes]) =>
      [tag, Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, String(v)]))]);
    expect(shapes, "the picture's shapes").toEqual(drawing);
    const own = (await button.boundingBox())!, drawn = (await picture.boundingBox())!;
    expect([own.width, own.height], "the button's size").toEqual([size, size]);
    expect(drawn.width).toBeGreaterThan(size / 2);

    // Its place, as the tools page names it: the end of the row, or the lower right corner of the window
    if (row) {
      const box = (await page.locator(row.selector).boundingBox())!;
      const before = (await page.getByText(row.last, { exact: true }).boundingBox())!;
      expect(own.x + own.width, "the button ends the row").toBeCloseTo(box.x + box.width, 0);
      expect(own.x, "the button is after the row's last item").toBeGreaterThanOrEqual(before.x + before.width);
      expect(own.y + own.height / 2, "the button is in the row").toBeCloseTo(box.y + box.height / 2, 0);
    } else {
      const { width, height } = page.viewportSize()!;
      expect([width - own.x - own.width, height - own.y - own.height], "the button is in the corner")
        .toEqual([16, 16]);
    }

    // A click: one new tab, on the site's import page, with the game after the `#`
    await button.click();
    const tabs = await openedTabs(page);
    expect(tabs, "the click opens one tab").toHaveLength(1);
    const url = new URL(tabs[0]), sent = new URLSearchParams(url.hash.slice(1));
    expect(url.pathname, "the page that the click opens").toBe("/import");
    // The site is the one that built the script, as the header names it. The preview below stands in for it.
    const built = new URL(/^\/\/ @updateURL +(.*)$/m.exec(script)![1]).origin;
    expect(url.origin, "the site that the click opens").toBe(built);
    expect([sent.get("tool"), sent.get("site"), sent.get("at")])
      .toEqual(["userscript", game, String(at.split(" ").length)]);
    expect(sent.get("record"), "the game's moves").toContain(record);
    // The page's own address was the one address of the game site that the browser asked for
    expect(asked.filter(a => OUTSIDE.test(a))).toEqual([address]);

    // The preview shows the game, and opens the Analysis board at the position that the page showed
    const tab = await page.context().newPage();
    await tab.goto(new URL(`/import${url.hash}`, site.base()).href);
    await expect(tab.getByRole("heading", { level: 1 })).toHaveText(`A game from ${game}`, { timeout: 60_000 });
    await expect(tab.getByText(`alder_test against birch_test, ${length}.`)).toBeVisible();
    await expect(tab.getByText(/^Your userscript is older/)).toHaveCount(0);
    await tab.getByRole("button", { name: "Analyze on the board" }).click({ timeout: 120_000 });
    await tab.waitForURL(to => to.pathname === "/analysis" && !to.hash, { timeout: 60_000 });
    await expect.poll(() => tab.evaluate(key => localStorage.getItem(key), site.boardAt), { timeout: 120_000 })
      .toBe(at);
  });

/** Shows a game of meaf.us, runs Hedge School's userscript there, and gives its button. */
async function openMeaf(page: Page) {
  const { site, address, file } = PAGES.find(p => p.game === "meaf.us")!;
  const script = await served(page, site, `/${site.id}.user.js`);
  await stubTampermonkey(page);
  await servePage(page, OUTSIDE, address, standIn(file));
  await page.goto(address);
  await page.addScriptTag({ content: script });
  const button = page.getByRole("button", { name: site.open });
  await expect(button).toBeVisible();
  return button;
}

test("Hedge School's userscript on meaf.us: the button hides while the page shows no board", async ({ page }) => {
  const button = await openMeaf(page);
  // meaf.us changes its views without loading a page
  await page.evaluate(() => document.querySelector("svg.board")!.remove());
  await expect(button).toBeHidden();
});

const border = (button: Locator) => button.evaluate(b => getComputedStyle(b).borderTopColor);
const USUAL = "rgba(255, 255, 255, 0.2)", WHITE = "rgb(255, 255, 255)";

// A browser keeps `:hover` on a tapped button until the next tap elsewhere, so the hover's border must ask for a device
// that hovers.
test.describe("on a touch screen", () => {
  test.use(PHONE);
  test("the userscript's button keeps its usual border after a tap", async ({ page }) => {
    const button = await openMeaf(page);
    expect(await border(button), "the border before the tap").toBe(USUAL);
    await touchOn(page, button, TAP_MS);
    await expect.poll(() => openedTabs(page), "the tap opens the game").toHaveLength(1);
    // One look at both: with two, a hover that ends between them would pass a button that had the white border.
    const look = () =>
      button.evaluate(b => ({ hovered: b.matches(":hover"), border: getComputedStyle(b).borderTopColor }));
    await expect.poll(look, "the tapped button").toEqual({ hovered: true, border: USUAL });
  });
});

test("the userscript's button has a white border under a mouse, and with the keyboard's focus", async ({ page }) => {
  const button = await openMeaf(page);
  expect(await border(button), "the border with no pointer on the button").toBe(USUAL);
  await button.hover();
  await expect.poll(() => border(button), "under the mouse").toBe(WHITE);
  await page.mouse.move(1, 1);
  await expect.poll(() => border(button), "the mouse is gone").toBe(USUAL);
  await page.getByRole("slider").focus();
  await page.keyboard.press("Tab");
  await expect(button, "the stop after the page's slider").toBeFocused();
  expect(await border(button), "with the keyboard's focus").toBe(WHITE);
});
