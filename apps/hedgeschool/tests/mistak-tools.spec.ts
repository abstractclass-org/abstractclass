// Checks Mistak's tools for playtak.com (apps/mistak/src/lib/import/tools.ts) in the browser, on saved pages with the
// state shape of playtak's web client: tests/fixtures/playtak-finished.html (a finished game) and playtak-playing.html
// (a game in progress), each written by hand with made-up players. Playwright's routes serve each page at playtak.com's
// address, and the browser resolves no address of playtak (playwright.config.ts), so nothing goes to playtak. The
// bookmarklet from the tools page and the userscript from /mistak.user.js run on the page, with Tampermonkey's
// functions as stubs, and Mistak's import page shows the game that each opens, with the choice of the review or the
// Analysis board. The board opens at the position that the playtak page showed. Each message of the bookmarklet shows
// in the browser's own box, although the saved page, as playtak's own, replaces `alert` with a function that loses
// it. Run, with MISTAK_BASE_URL:
// npm run test:layout -- tests/mistak-tools.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { menuNames, openedTabs, servePage, stubTampermonkey } from "./userscript-page.ts";

// The consent card of a build that stores practice games would cover the board (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

const BASE = process.env.MISTAK_BASE_URL;
test.skip(BASE === undefined, "MISTAK_BASE_URL gives no Mistak preview");

const PLAYTAK = "https://playtak.com/";
/** An address of playtak, PTN Ninja or ustak.org: the browser resolves none (playwright.config.ts). */
const OUTSIDE = /^https?:\/\/([^/]*\.)?(playtak\.com|ptn\.ninja|ustak\.org)\//;
const OPEN = "Open this game in Mistak";
// `at`: the moves before the position that the page showed.
const GAMES = [
  { name: "finished", shown: "The playtak.com page showed the position after the last move.", result: '[Result "R-0"]',
    first: "1. e5 a1", length: "11 moves", at: 11 },
  { name: "playing", shown: "The playtak.com page showed the position after Black's move 3.", result: "5. b3 *",
    first: "1. a6 f1", length: "9 moves", at: 6 },
] as const;

/** Shows the saved page `name` at playtak.com's address, and keeps each address that the browser asks for from then. */
async function openSaved(page: Page, name: string): Promise<string[]> {
  const html = readFileSync(new URL(`fixtures/playtak-${name}.html`, import.meta.url), "utf8");
  const asked = await servePage(page, OUTSIDE, PLAYTAK, html);
  // The bookmark loads its code from the preview on this computer, and Chromium lets a page on a public address
  // reach this computer only with the permission. The live site's address is public, and needs none.
  await page.context().grantPermissions(["local-network-access"], { origin: new URL(PLAYTAK).origin });
  await page.goto(PLAYTAK);
  // The page is in one state: it highlights the ply that led to the position that move_shown names, as playtak-ui's
  // setShownMove does (src/js/game-interface.js).
  const shown = await page.evaluate(() => (0, eval)("gameData").move_shown as number);
  await expect(page.locator("#moveslist .curmove")).toHaveClass(new RegExp(`(^| )moveno${shown - 1}( |$)`));
  return asked;
}

/** The code of the bookmark on the tools page, which the browser runs on a click. */
async function bookmarkletCode(page: Page): Promise<string> {
  await page.goto(`${BASE}/tools`);
  const href = await page.getByRole("link", { name: "Open in Mistak" }).getAttribute("href");
  expect(href).toMatch(/^javascript:/);
  return decodeURIComponent(href!.slice("javascript:".length));
}

/** Checks the game that the tool opened in a new tab, on Mistak's import page, then opens it on the Analysis board:
 *  the board is at the position that the playtak page showed. */
async function checkOpened(tab: Page, game: (typeof GAMES)[number], asked: string[]) {
  await expect(tab.getByRole("heading", { level: 1 })).toHaveText("A game from playtak.com");
  await expect(tab).toHaveURL(`${BASE}/import`); // the game left the address
  await expect(tab.getByText(`alder_test against birch_test, ${game.length}.`)).toBeVisible();
  await expect(tab.getByText(game.shown)).toBeVisible();
  await tab.getByText("The record").click();
  await expect(tab.locator("details pre")).toContainText(game.result);
  await expect(tab.locator("details pre")).toContainText(game.first);
  await expect(tab.getByText("Your bookmarklet is an old version")).toHaveCount(0);
  await expect(tab.getByText("Your userscript is older")).toHaveCount(0);
  // The saved page was the one address of playtak that the browser asked for, and Playwright's route answered it.
  expect(asked.filter(url => OUTSIDE.test(url))).toEqual([PLAYTAK]);
  await tab.getByRole("button", { name: "Analyze on the board" }).click();
  await expect(tab).toHaveURL(`${BASE}/analysis`, { timeout: 30_000 });
  // The current move's path holds the moves to it, one word each.
  const here = tab.locator('button.mv[aria-current="location"]');
  await expect(here).toHaveAttribute("data-path", new RegExp(`^\\S+( \\S+){${game.at - 1}}$`), { timeout: 60_000 });
}

for (const game of GAMES) {
  test(`the bookmarklet from the tools page opens the ${game.name} game on Mistak's import page`, async ({ page }) => {
    const content = await bookmarkletCode(page);
    const asked = await openSaved(page, game.name);
    const tab = page.waitForEvent("popup");
    await page.addScriptTag({ content });
    await checkOpened(await tab, game, asked);
  });

  test(`the userscript's button, under the move list, opens the ${game.name} game on Mistak's import page`, async ({ page }) => {
    const source = await (await page.request.get(`${BASE}/mistak.user.js`)).text();
    expect(source).toMatch(/^\/\/ ==UserScript==/);
    await stubTampermonkey(page);
    const asked = await openSaved(page, game.name);
    await page.addScriptTag({ content: source });
    expect(await menuNames(page)).toEqual([OPEN]);
    const button = page.locator("#notationbar + .optlist").getByRole("button", { name: OPEN });
    await expect(button).toBeVisible();
    // It sits on a line of its own under the row of buttons, at the row's middle.
    const [row, last, own] = await Promise.all([page.locator(".optlist").boundingBox(),
      page.locator(".navitem").last().boundingBox(), button.boundingBox()]);
    expect(own!.y).toBeGreaterThanOrEqual(last!.y + last!.height);
    expect(own!.x + own!.width / 2).toBeCloseTo(row!.x + row!.width / 2, 0);
    await button.click();
    const tabs = await openedTabs(page);
    expect(tabs).toHaveLength(1);
    const url = new URL(tabs[0]);
    expect(url.pathname).toBe("/import");
    // The site is the one that built the script, as the header names it. The preview below stands in for it.
    const built = new URL(/^\/\/ @updateURL +(.*)$/m.exec(source)![1]).origin;
    expect(url.origin, "the site that the click opens").toBe(built);
    const tab = await page.context().newPage();
    await tab.goto(`${BASE}/import${url.hash}`);
    await checkOpened(tab, game, asked);
  });
}

// Each message of the bookmarklet, with what makes it: the saved page that the test changes, and the message's start.
// The loader's message comes when the site's script cannot load. A reading's error is a fault in the record's writer,
// which this test makes: the writer is the page code's one user of `replaceAll`.
const MESSAGES: { name: string; change: (page: Page) => Promise<unknown>; message: RegExp }[] = [
  { name: "a page with no game", message: /^Mistak: this page shows no game that Mistak can read\./,
    change: page => page.evaluate(() => document.querySelector("#moveslist")!.remove()) },
  { name: "a game with no move yet", message: /^Mistak: this game has no moves yet\./,
    change: page => page.evaluate(() => document.querySelector("#moveslist")!.replaceChildren()) },
  { name: "a game from a set-up start", message: /^Mistak: this game has a set-up start\. The page does not keep the position of that start, /,
    change: page => page.evaluate(() => (0, eval)("gameData.move_start = 3")) },
  { name: "a reading's error", message: /^Mistak: a fault that the test makes$/,
    change: page => page.evaluate(() => {
      String.prototype.replaceAll = () => { throw new Error("a fault that the test makes"); };
    }) },
  { name: "the loader's message",
    message: /^Mistak: the bookmarklet could not load its code from http:\/\/[^ ]+\. Check/,
    change: page => page.route(/\/bookmarklet\.js\?bookmark=/, route => route.abort()) },
];

for (const { name, change, message } of MESSAGES) {
  test(`${name}: the bookmarklet's message shows in the browser's box, not by the page's alert, and opens nothing`,
       async ({ page }) => {
    const content = await bookmarkletCode(page);
    await openSaved(page, "finished");
    await change(page);
    let opened = false;
    page.on("popup", () => { opened = true; });
    const said = page.waitForEvent("dialog", { timeout: 15_000 });
    const added = page.addScriptTag({ content });
    const dialog = await said;
    expect(dialog.type()).toBe("alert");
    expect(dialog.message()).toMatch(message);
    await dialog.dismiss();
    await added;
    // The page's own alert took no call, so its banner did not show, and the message's frame went with the box.
    expect(await page.evaluate(() => (0, eval)("alertCalls") as number)).toBe(0);
    await expect(page.locator("#page-banner")).toBeHidden();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(opened).toBe(false);
  });
}

test("a narrow window: the userscript's message is whole inside it, above its button", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await stubTampermonkey(page);
  const source = await (await page.request.get(`${BASE}/mistak.user.js`)).text();
  await openSaved(page, "finished");
  await page.evaluate(() => (0, eval)("gameData.move_start = 3"));
  await page.addScriptTag({ content: source });
  const button = page.getByRole("button", { name: OPEN });
  await button.click();
  const message = page.getByRole("status");
  await expect(message).toHaveText(/^Mistak: this game has a set-up start\./);
  const box = (await message.boundingBox())!, under = (await button.boundingBox())!;
  expect(box.width, "a message wider than the room at the left of the button's right edge").toBeGreaterThan(under.x + under.width - 8);
  expect(box.x, "8 pixels at the left").toBeGreaterThanOrEqual(8);
  expect(box.x + box.width, "8 pixels at the right").toBeLessThanOrEqual(390 - 8);
  expect(box.y + box.height, "above the button").toBeLessThanOrEqual(under.y);
});

test("the tools page: the bookmark, the userscript, and the way to it from the header", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/`);
  await page.getByRole("banner").getByRole("link", { name: "Tools" }).click();
  await expect(page).toHaveURL(`${BASE}/tools`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bring your games from playtak.com");
  await expect(page.getByRole("link", { name: "the Mistak userscript" })).toHaveAttribute("href", "/mistak.user.js");
  const header = await (await page.request.get(`${BASE}/mistak.meta.js`)).text();
  expect(header).toMatch(/^\/\/ ==UserScript==[^]*\/\/ @match +https:\/\/playtak\.com\/\*[^]*==\/UserScript==\n$/);
});

test("the import page alone goes to the tools page", async ({ page }) => {
  await page.goto(`${BASE}/import`);
  await expect(page).toHaveURL(`${BASE}/tools`);
});

test("an out-of-date userscript: the notice says how to update it, over the game", async ({ page }) => {
  const record = '[Player1 "alder_test"]\n[Player2 "birch_test"]\n[Size "5"]\n\n1. e5 a1 *\n';
  await page.goto(`${BASE}/import#${new URLSearchParams({ tool: "userscript", v: "old", site: "playtak.com", at: "2", record })}`);
  await expect(page.getByText("Your userscript is older than the userscript on this site.")).toBeVisible();
  await expect(page.getByText("alder_test against birch_test, 2 moves.")).toBeVisible();
});
