// Checks the buttons that Mistak's two tools put in playtak.com's list of past games (design 34, "The tools for
// playtak's pages"; apps/mistak/src/lib/import/playtakPage.ts and packages/import/src/historyButtons.ts), on a stand-in
// of the list with made-up players (tests/fixtures/playtak-history.html). Playwright's routes serve it at playtak.com's
// address, and the browser resolves no address of it (playwright.config.ts), so nothing goes to playtak. Tampermonkey's
// functions are stubs, and the userscript's address of its own site is the preview's here. The import page gets a game
// by its number from Mistak's own address (/api/playtak/ptn), which the tests answer with a record written by hand.
// mistak-tools.spec.ts has the same tools on a game's own page.
// Run, with MISTAK_BASE_URL: npm run test:layout -- --project=chromium tests/mistak-list.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { declineMistakGames } from "./mistak-consent.ts";
import { TOOLS, menuNames, openedTabs, servePage, toolCode, watchLogin, type ToolName } from "./userscript-page.ts";

// The consent card of a build that stores practice games would cover the page (mistak-consent.ts).
test.beforeEach(({ context }) => declineMistakGames(context));

const BASE = process.env.MISTAK_BASE_URL;
test.skip(BASE === undefined, "MISTAK_BASE_URL gives no Mistak preview");

const OUTSIDE = /^https?:\/\/([^/]*\.)?(playtak\.com|ptn\.ninja|ustak\.org)\//;
const LIST = "https://playtak.com/games";
const SITE = { base: () => BASE!, id: "mistak", tool: "Open in Mistak" };
const html = readFileSync(new URL("fixtures/playtak-history.html", import.meta.url), "utf8");
interface Game { id: number; size: number; rules: string[]; white: string; black: string; result: string }
/** The first page's own games. The page makes the others, each of which Mistak takes. */
const GAMES = JSON.parse(/<script type="application\/json" id="games">([^]*?)<\/script>/.exec(html)![1]) as Game[];
/** The games of the stand-in that get no button: another opening, another size, other pieces, and no result. */
const REFUSED = [999928, 999926, 999925, 999924, 999923];
const label = (game: Game) => `Open in Mistak: ${game.white} vs ${game.black}`;

/** Shows the list at its own address or at a past game's, and runs the tool there. Gives the addresses that the browser
 *  asked for, and `start`, which runs the tool again. */
async function openList(page: Page, tool: ToolName, address = LIST) {
  const run = await toolCode(page, SITE, tool, new URL(LIST).origin);
  const asked = await servePage(page, OUTSIDE, address, html);
  await page.context().route("**/api/playtak/ptn/*", route => route.fulfill({ contentType: "text/plain",
    body: `[Site "PlayTak.com"]\n[Player1 "alder_test"]\n[Player2 "birch_test"]\n[Size "5"]\n[Komi "0"]\n[Result "R-0"]\n\n1. a5 e1\n2. c3 c4\n3. b3 R-0\n` }));
  await page.goto(address);
  const start = () => page.addScriptTag({ content: run });
  await start();
  return { asked, start };
}
const buttonOf = (page: Page, game: Game) => page.getByRole("button", { name: label(game), exact: true });
/** The games that the page shows now, in its order. */
const shownGames = (page: Page) => page.evaluate(() => (0, eval)("rows.map(row => row.game).filter(Boolean)") as Game[]);
/** Each row's number, with the words of the buttons in the row and the head's name of their cell. */
const rows = (page: Page) => page.locator("tbody tr").evaluateAll(all => all.map(tr => {
  const heads = [...document.querySelectorAll("thead th")].map(th => th.textContent);
  const hosts = [...tr.querySelectorAll("mistak-history")];
  return { id: Number(/\/games\/(\d+)\//.exec(tr.innerHTML)?.[1]), column: hosts.map(h => heads[[...tr.children].indexOf(h.parentElement!)]).join(),
           button: hosts.map(h => h.shadowRoot!.querySelector("button")!.getAttribute("aria-label")).join() };
}));
const wanted = (games: Game[], column = "ID") => games.map(g =>
  REFUSED.includes(g.id) ? { id: g.id, column: "", button: "" } : { id: g.id, column, button: label(g) });
/** Presses a game's button, and gives the new tab. */
async function press(page: Page, game: Game) {
  const opened = page.waitForEvent("popup");
  await buttonOf(page, game).click();
  return opened;
}
/** The import page of the tab got the game with this number, which left the address, and gives the player the choice. */
async function showsGame(tab: Page, id: number, asked: string[]) {
  await expect(tab.getByRole("heading", { level: 1 })).toHaveText("A game from playtak.com");
  await expect(tab.getByText("alder_test against birch_test, 5 moves.")).toBeVisible();
  await expect(tab).toHaveURL(`${BASE}/import`);
  expect(asked.filter(url => url.includes("/api/playtak/ptn/")).at(-1)).toBe(`${BASE}/api/playtak/ptn/${id}`);
}

for (const tool of TOOLS) {
  test(`playtak's list, ${tool}: a button in the ID cell of each game that Mistak takes, after a filter and the next page too`, async ({ page }) => {
    const { start } = await openList(page, tool);
    await expect.poll(() => rows(page), "the first page").toEqual(wanted(await shownGames(page)));
    expect((await rows(page)).slice(0, GAMES.length).filter(r => !r.button).map(r => r.id), "the rows with none").toEqual(REFUSED);
    await start(); // a second run adds none
    await page.getByRole("button", { name: "The next page" }).click();
    const next = await shownGames(page);
    expect(next.map(g => g.id)).not.toContain(GAMES[0].id);
    await expect.poll(() => rows(page), "the next page").toEqual(wanted(next));
    await page.locator("#size").selectOption("6");
    const six = await shownGames(page);
    expect(new Set(six.map(g => g.size))).toEqual(new Set([6]));
    await expect.poll(() => rows(page), "the size 6").toEqual(wanted(six));
    await page.locator("#size").selectOption("8");
    await expect.poll(() => rows(page), "the size 8").toEqual(wanted([GAMES[4]]));
  });

  test(`playtak's list, ${tool}: one click opens one tab, at the row's number, with the choice, and marks no row`, async ({ page }) => {
    const tabs: Page[] = [];
    page.on("popup", tab => tabs.push(tab));
    const reads = await watchLogin(page, new URL(LIST).origin);
    const { asked } = await openList(page, tool);
    const tab = await press(page, GAMES[1]);
    await showsGame(tab, GAMES[1].id, asked);
    await expect(tab.getByRole("button", { name: "Analyze on the board" })).toBeVisible();
    await expect(tab.getByText("The playtak.com page showed"), "no position of the page").toHaveCount(0);
    await expect(tab.getByText(/Your (bookmarklet|userscript) is/), "the tool is not out of date").toHaveCount(0);
    expect(tabs).toHaveLength(1);
    await expect(page.locator("tr.selected"), "the page did not hear the click").toHaveCount(0);
    expect(asked.filter(url => OUTSIDE.test(url)), "the list alone").toEqual([LIST]);
    // The userscript's own key, which names a game of this tab that waits for a reload (Hedge School's meaf.us alone).
    expect([...new Set(reads)], "nothing of the login").toEqual(tool === "userscript" ? ["/games mistak:review-after-load"] : []);
  });

  test(`playtak's list, ${tool}: the keyboard reaches a row's button before the row's links, and presses it`, async ({ page }) => {
    const { asked } = await openList(page, tool);
    const button = buttonOf(page, GAMES[0]);
    await expect(button).toBeVisible();
    await button.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: GAMES[0].white, exact: true }), "the stop after the button").toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(button).toBeFocused();
    const opened = page.waitForEvent("popup");
    await page.keyboard.press("Enter");
    await showsGame(await opened, GAMES[0].id, asked);
    await expect(page.locator("tr.selected")).toHaveCount(0);
  });
}

test("playtak's list: a press in the same moment as the next page opens the game that the row shows then", async ({ page }) => {
  const { asked } = await openList(page, "userscript");
  await expect(buttonOf(page, GAMES[0])).toBeVisible();
  const opened = page.waitForEvent("popup");
  // In one task: the tool cannot look at the row again between the two.
  const id = await page.evaluate(() => {
    const row = document.querySelector("tbody tr")!, button = row.querySelector("mistak-history")!.shadowRoot!.querySelector("button")!;
    document.querySelector<HTMLElement>("#next")!.click();
    button.click();
    return Number(/\/games\/(\d+)\//.exec(row.innerHTML)![1]);
  });
  expect(id).not.toBe(GAMES[0].id);
  await showsGame(await opened, id, asked);
});

test("playtak's list without the ID column: the button is in the Review cell, and without both there is none", async ({ page }) => {
  await openList(page, "userscript");
  await page.getByText("Columns").click();
  await page.getByRole("checkbox", { name: "ID" }).uncheck();
  await expect.poll(() => rows(page)).toEqual(wanted(await shownGames(page), "Review"));
  // This cell has no layer of its own, unlike the ID cell: the table's head must still cover a button that scrolls under it.
  const hit = await buttonOf(page, GAMES[0]).evaluate(button => {
    const box = document.querySelector(".q-table__middle")!;
    box.scrollTo(box.scrollWidth, 50);
    const b = button.getBoundingClientRect(), name = document.elementFromPoint(b.left + 22, b.top + 22)?.localName;
    box.scrollTo(0, 0);
    return name;
  });
  expect(hit, "the head covers the button in the Review cell").toBe("th");
  await page.getByRole("checkbox", { name: "Review" }).uncheck();
  await expect(page.locator("mistak-history")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "ID" }).check();
  await expect(page.locator("mistak-history")).toHaveCount(15 - REFUSED.length);
});

for (const width of [1280, 390, 320])
  test(`playtak's list at ${width} pixels: each button is 44 pixels wide and high, in its row, over no text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openList(page, "userscript");
    await expect(page.locator("mistak-history")).toHaveCount(15 - REFUSED.length);
    const heights = await page.locator("tbody tr").evaluateAll(all => all.map(tr => tr.getBoundingClientRect().height));
    expect(new Set(heights).size, "a row with a button is as high as one with none").toBe(1);
    for (const side of ["left", "right"]) {
      // The box scrolls sideways by itself, and the ID column stays at its left end.
      await page.locator(".q-table__middle").evaluate((box, side) => { box.scrollLeft = side === "left" ? 0 : box.scrollWidth; }, side);
      const places = await page.locator("mistak-history").evaluateAll(all => all.map(host => {
        const button = host.shadowRoot!.querySelector("button")!, b = button.getBoundingClientRect(), tr = host.closest("tr")!, r = tr.getBoundingClientRect();
        const box = document.querySelector(".q-table__middle")!.getBoundingClientRect();
        // The texts of the row that show: those of the ID cell, and those of the others past its right end.
        const edge = tr.children[0].getBoundingClientRect().right, walk = document.createTreeWalker(tr, NodeFilter.SHOW_TEXT), over: string[] = [];
        while (walk.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          const own = tr.children[0].contains(walk.currentNode);
          for (const t of range.getClientRects())
            if (t.width && Math.max(t.left, own ? 0 : edge) < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top) over.push(walk.currentNode.nodeValue!);
        }
        const top = document.elementFromPoint(b.left + 2, b.top + b.height / 2) === host && document.elementFromPoint(b.right - 2, b.top + b.height / 2) === host;
        return { size: [b.width, b.height], inside: b.top >= r.top && b.bottom <= r.bottom, shows: b.left >= box.left && b.right <= box.right, over, top: b.bottom > box.bottom || top };
      }));
      expect(places).toHaveLength(15 - REFUSED.length);
      for (const place of places) expect(place, `the box at its ${side} end`).toEqual({ size: [44, 44], inside: true, shows: true, over: [], top: true });
    }
  });

test("playtak's list: on a phone's width the button moves with its row, and goes under the table's head", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await openList(page, "userscript");
  const button = buttonOf(page, GAMES[0]);
  await expect(button).toBeVisible();
  const place = () => button.evaluate(b => {
    const at = b.getBoundingClientRect(), host = (b.getRootNode() as ShadowRoot).host;
    return { below: at.top - host.closest("tr")!.getBoundingClientRect().top, hit: document.elementFromPoint(at.left + 22, at.top + 22)?.localName };
  });
  const before = await place();
  expect(before.hit).toBe("mistak-history");
  await page.locator(".q-table__middle").evaluate(box => { box.scrollTop = 50; });
  expect(await place(), "the head covers the button that scrolled under it").toEqual({ below: before.below, hit: "th" });
});

// The list under the address of one past game, which stands in no row of the list here. playtak shows the game's PTN over
// the list at /view, and downloads it at the other address (the stand-in does not). The userscript has no button of its
// own there, and its entry in Tampermonkey's menu does what the bookmarklet's click does.
const PAST = 123456;
const pressMenu = (page: Page) => page.evaluate(() => (window as unknown as { menu: [string, () => void][] }).menu[0][1]());
for (const tool of TOOLS) for (const path of [`/games/${PAST}/view`, `/games/${PAST}`]) {
  test(`playtak's list at ${path}, ${tool}: the list has its buttons, and a click of the tool opens the address's game in one tab`, async ({ page }) => {
    const address = new URL(path, LIST).href, tabs: Page[] = [];
    page.on("popup", tab => tabs.push(tab));
    const { asked } = await openList(page, tool, address); // the bookmarklet's start is its click
    await expect.poll(() => rows(page), "the buttons").toEqual(wanted(await shownGames(page)));
    if (tool === "userscript") {
      expect(await openedTabs(page), "no tab before a click").toEqual([]);
      await expect(page.getByRole("button", { name: "Open this game in Mistak" }), "no button for the page's own game").toHaveCount(0);
      await pressMenu(page);
      const opened = await openedTabs(page);
      expect(opened, "the menu entry's one tab").toHaveLength(1);
      tabs.push(await page.context().newPage());
      await tabs[0].goto(opened[0]);
    }
    await expect.poll(() => tabs.length, "one tab").toBe(1);
    await showsGame(tabs[0], PAST, asked);
    await expect(tabs[0].getByText("The playtak.com page showed"), "no position of the page").toHaveCount(0);
    expect(asked.filter(url => OUTSIDE.test(url)), "the page alone").toEqual([address]);
    // The dialog lies over the buttons. Once it is closed, each opens the game of its own row.
    if (path.endsWith("/view")) await page.getByRole("button", { name: "Close" }).click();
    await showsGame(await press(page, GAMES[1]), GAMES[1].id, asked);
  });
}

for (const tool of TOOLS)
  test(`playtak's list at an address whose number is none, ${tool}: the message of a page with no game, and no button`, async ({ page }) => {
    const NONE = /^Mistak: this page shows no game that Mistak can read\./, said: string[] = [], tabs: Page[] = [];
    page.on("popup", tab => tabs.push(tab));
    page.on("dialog", dialog => { said.push(dialog.message()); void dialog.dismiss(); });
    await openList(page, tool, "https://playtak.com/games/0/view");
    if (tool === "userscript") {
      await pressMenu(page);
      await expect(page.getByRole("status")).toHaveText(NONE);
      expect(await openedTabs(page)).toEqual([]);
    } else await expect.poll(() => said, "the browser's own box").toEqual([expect.stringMatching(NONE)]);
    expect(tabs).toEqual([]);
    await expect(page.locator("mistak-history")).toHaveCount(0);
  });

test("playtak.com outside the list: the userscript adds no button, and its menu keeps the entry", async ({ page }) => {
  const run = await toolCode(page, SITE, "userscript", new URL(LIST).origin), address = "https://playtak.com/games/999930/playtakviewer";
  await servePage(page, OUTSIDE, address, html);
  await page.goto(address);
  await page.addScriptTag({ content: run });
  expect(await menuNames(page)).toEqual(["Open this game in Mistak"]);
  await page.waitForTimeout(700); // two looks of the tool's timer
  await expect(page.locator("mistak-history")).toHaveCount(0);
});
