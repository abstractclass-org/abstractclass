// Checks the buttons that Hedge School's two tools put beside the games of strategyjam.org's history list (design 11,
// "Buttons in the history lists"; packages/import/src/historyButtons.ts and jamRows.ts), each tool on stand-ins with
// made-up players: the page with the list (tests/fixtures/strategyjam-history.html), and a game's own page
// (tests/fixtures/strategyjam-enclosure.html), which a button opens in a new tab. Playwright's routes serve them at
// strategyjam.org's addresses, and the browser resolves no address of it (playwright.config.ts), so nothing goes to it.
// Tampermonkey's functions are stubs, and the userscript's address of its own site is the preview's here.
// history-buttons.spec.ts has the same buttons on meaf.us's list, which opens a game in its own document.
// Run, with BASE_URL: npm run test:layout -- --project=chromium tests/history-jam.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { menuNames, openedTabs, servePage, stubTampermonkey } from "./userscript-page.ts";

const JAM = /^https?:\/\/([^/]*\.)?strategyjam\.org\//;
const PAGE = "https://strategyjam.org/enclosure/", LIST = `${PAGE}#history`;
const fixture = (file: string) => readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8");
const listHtml = fixture("strategyjam-history.html"), gameHtml = fixture("strategyjam-enclosure.html");
interface Game { id: string; first: string; second: string; moves: number }
const GAMES = JSON.parse(/<script type="application\/json" id="games">([^]*?)<\/script>/.exec(listHtml)![1]) as Game[];
const WITH_MOVES = GAMES.filter(g => g.moves > 0);
const LENGTH = 9; // the edges of the stand-in's one game, which each game's page shows

const NAME = "Review in Hedge School", OPEN = "Open this game in Hedge School";
const label = (game: Game) => `${NAME}: ${game.first} vs ${game.second}`;
const TOOLS = ["userscript", "bookmarklet"] as const;
type ToolName = (typeof TOOLS)[number];

/** How a game's page is there: how long its document takes (`slow`), how long the page then has no game (`late`), the
 *  status that it shows when no game comes, another first position (`turn`), a header of its answer, and code of its
 *  own (`code`). */
interface GamePage {
  slow?: number; late?: number; status?: string; turn?: number; headers?: Record<string, string>; code?: string;
}

/** A text with this part of it changed, which must be there once. */
const changed = (text: string, part: string, to: string) => {
  expect(text.split(part), part).toHaveLength(2);
  return text.replace(part, () => to);
};
/** The page of this game: the site's page first has no game (`state` is null), and then the whole one. */
const gamePage = (game: Game, { late = 300, status, turn = 0 }: GamePage) => {
  let html = changed(gameHtml, 'seats: ["alder_test", "birch_test"]', `seats: ${JSON.stringify([game.first, game.second]).replaceAll("<", "\\u003c")}`);
  html = changed(html, "{ turn: 0,", `{ turn: ${turn},`);
  return changed(html, 'const props = { game: { rules }, state, status: "live" };', status
    ? `const props = { game: { rules }, state: null, status: ${JSON.stringify(status)} };`
    : `const props = { game: { rules }, state: null, status: "connecting" };
       setTimeout(() => Object.assign(props, { state, status: "archived" }), ${late});`);
};

/** Shows the list at strategyjam.org's address, and runs the tool there: the userscript by itself, also on each game's
 *  page as Tampermonkey does, and the bookmarklet by a click. `pages` says how a game's page is, by the game's id, and
 *  `css` is added to the list's styles. Gives the addresses that the browser asked for, the messages of the list's own
 *  box (`said`), the tabs that the list opened, and `start`, which runs the tool again. */
async function openList(page: Page, tool: ToolName, { pages = {}, css = "", address = LIST }:
                        { pages?: Record<string, GamePage>; css?: string; address?: string } = {}) {
  const base = test.info().project.use.baseURL!, said = boxes(page), tabs: Page[] = [];
  let run: string;
  if (tool === "userscript") {
    run = await (await page.request.get("/hedge-school.user.js")).text();
    const own = /^\/\/ @namespace +(https?:\/\/[^/\n]+)\/$/m.exec(run)![1];
    run = run.replaceAll(own, new URL(base).origin);
    await stubTampermonkey(page);
  } else {
    await page.goto("/tools");
    const href = await page.getByRole("link", { name: NAME, exact: true }).getAttribute("href");
    run = decodeURIComponent(href!.slice("javascript:".length));
    // The bookmark loads its code from the preview on this computer: a page on a public address needs the permission.
    await page.context().grantPermissions(["local-network-access"], { origin: new URL(LIST).origin });
  }
  const asked = await servePage(page, JAM, PAGE, changed(listHtml, "</style>", `${css}</style>`));
  await page.context().route(/^https:\/\/strategyjam\.org\/enclosure\/game\/[^/]+$/, async route => {
    const id = route.request().url().split("/").at(-1)!, how = pages[id] ?? {};
    if (how.slow) await new Promise(done => setTimeout(done, how.slow));
    const inList = (id: string) => (0, eval)("games").find((g: Game) => g.id === id) as Game;
    let body = gamePage(GAMES.find(g => g.id === id) ?? await page.evaluate(inList, id), how);
    if (how.code) body = changed(body, "<body>", `<body><script>${how.code}</script>`);
    // Tampermonkey runs the script on this page too, when the page is ready.
    if (tool === "userscript") {
      expect(run).not.toContain("</script");
      const stubs = "window.tabs = []; window.GM_registerMenuCommand = () => {}; window.GM_openInTab = url => window.tabs.push(url);";
      body = changed(body, "</body>", `<script>${stubs}\n${run}</script></body>`);
    }
    await route.fulfill({ contentType: "text/html", headers: how.headers, body });
  });
  page.on("popup", tab => tabs.push(tab));
  await page.goto(address);
  const start = () => page.addScriptTag({ content: run });
  await start();
  return { asked, said, tabs, start, base };
}

/** The button beside a game, by its words for a screen reader. */
const buttonOf = (page: Page, game: Game) => page.getByRole("button", { name: label(game), exact: true });
const hosts = (page: Page) => page.locator("hedge-school-history");
/** Presses a game's button, and gives the new tab. */
async function press(page: Page, game: Game) {
  const opened = page.waitForEvent("popup");
  await buttonOf(page, game).click();
  return opened;
}
/** Checks the game on the import page, which this tab went on to. */
async function showsGame(tab: Page, game: Game) {
  await expect(tab.getByRole("heading", { level: 1 })).toHaveText("A game from strategyjam.org", { timeout: 60_000 });
  await expect(tab.getByText(`${game.first} against ${game.second}, ${LENGTH} edges.`)).toBeVisible();
}
/** The messages of a tab: the texts of the browser's own boxes there, from this call on. */
function boxes(tab: Page) {
  const said: string[] = [];
  tab.on("dialog", async dialog => { said.push(dialog.message()); await dialog.dismiss(); });
  return said;
}
/** Each game's link in the list with the words of the button after it, or "none", and what else stands in the row. */
const rows = (page: Page) => page.locator("li.game-row").evaluateAll(all => all.map(li => {
  const [link, host, ...more] = li.children;
  return { id: link.getAttribute("href")!.split("/").at(-1), more: more.length,
           button: host?.shadowRoot?.querySelector("button")?.getAttribute("aria-label") ?? "none" };
}));

for (const tool of TOOLS) {
  const again = tool === "userscript" ? "the Hedge School button" : `the ${NAME} bookmark`;

  test(`${tool}: one click on a game's button opens one tab, which shows the game's page and goes on to the import page`, async ({ page }) => {
    const { asked, base, said, tabs } = await openList(page, tool, { pages: { made02: { slow: 400, late: 800 } } });
    const game = GAMES[1]; // its first player's name is HTML, which the page and the button show as text
    await expect(buttonOf(page, game)).toHaveAttribute("title", NAME);
    await page.evaluate(() => Object.assign(window, { same: true }));
    const tab = await press(page, game), seen: string[] = [];
    tab.on("framenavigated", frame => seen.push(frame.url()));
    await showsGame(tab, game);
    const address = `${PAGE}game/${game.id}`, sent = new URLSearchParams(new URL(seen.find(url => url.includes("/import#"))!).hash.slice(1));
    expect(asked.filter(url => JAM.test(url)), "the game's own page came first, once").toEqual([PAGE, address]);
    expect({ tool: sent.get("tool"), site: sent.get("site"), at: sent.get("at"), game: /\[Site "(.*)"\]/.exec(sent.get("record")!)?.[1] })
      .toEqual({ tool, site: "strategyjam.org", at: "", game: address });
    expect(new URL(tab.url()).origin).toBe(new URL(base).origin);
    // The list is as it was, in its own tab, with no message, and no second tab came.
    expect(await page.evaluate(() => "same" in window), "the list's own document").toBe(true);
    expect(page.url()).toBe(LIST);
    await expect(buttonOf(page, game)).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
    expect(said).toEqual([]);
    expect(tabs).toHaveLength(1);
    if (tool === "userscript") expect(await openedTabs(page), "none by Tampermonkey").toEqual([]);
  });

  test(`${tool}: a tab that the browser blocks gives its message on the list`, async ({ page }) => {
    const { said, tabs } = await openList(page, tool);
    await page.evaluate(() => { window.open = () => null; }); // as a popup blocker answers
    await buttonOf(page, GAMES[0]).click();
    const words = "Hedge School: the browser blocked the new tab. Allow pop-ups for strategyjam.org. Then click the button again.";
    if (tool === "userscript") await expect(page.getByRole("status")).toHaveText(words);
    else await expect.poll(() => said).toEqual([words]);
    expect(page.url()).toBe(LIST);
    expect(tabs).toEqual([]);
  });

  test(`${tool}: a game that the tool cannot take, and a player who is not logged in: the new tab gives the message`, async ({ page }) => {
    const { said, tabs } = await openList(page, tool, { pages: { made01: { turn: 1 }, made03: { status: "login" } } });
    for (const [game, words] of [
      [GAMES[0], "Hedge School: this game starts from another position. Hedge School reviews only games from the standard start."],
      [GAMES[2], `Hedge School: strategyjam.org shows a finished game only to a player who is logged in. Log in. Then click ${again} again.`],
    ] as const) {
      const tab = await press(page, game), own = boxes(tab);
      if (tool === "userscript") await expect(tab.getByRole("status").filter({ visible: true })).toHaveText(words);
      else await expect.poll(() => own).toEqual([words]);
      expect(tab.url(), "the tab stays on the game's page").toBe(`${PAGE}game/${game.id}`);
      if (tool === "userscript") await expect(tab.getByRole("button", { name: OPEN }), "the usual button").toBeVisible();
    }
    expect(said, "nothing on the list").toEqual([]);
    expect(tabs).toHaveLength(2);
  });

  test(`${tool}: a list closed once the game's page has loaded: the tab goes on by itself`, async ({ page }) => {
    await openList(page, tool, { pages: { made01: { late: 3000 } } });
    const tab = await press(page, GAMES[0]);
    if (tool === "userscript") await expect(tab.getByRole("status").filter({ visible: true }))
      .toHaveText("Hedge School: waiting for the game's moves. Then Hedge School opens the game.");
    else {
      await tab.waitForLoadState();
      await page.waitForTimeout(1200); // the list's page looks four times a second, and once a second when it is hidden
    }
    await page.close();
    await showsGame(tab, GAMES[0]);
  });

  test(`${tool}: a list closed too early, or a game's page that no other page can hold: the tab stays, with no message`, async ({ page }) => {
    const { said } = await openList(page, tool, { pages: { made01: { headers: { "Cross-Origin-Opener-Policy": "same-origin" } }, made03: { slow: 1500 } } });
    const alone = await press(page, GAMES[0]), aloneSaid = boxes(alone);
    await expect(alone.locator(".stage")).toBeVisible();
    // Playwright tells of a new tab when its page answers, which is after the list closes here.
    const comes = page.context().waitForEvent("page");
    await buttonOf(page, GAMES[2]).click();
    await page.waitForTimeout(500); // the game's page has not come
    expect(said, "nothing on the list").toEqual([]);
    await expect(page.getByRole("status")).toHaveCount(0);
    await page.close();
    const early = await comes, earlySaid = boxes(early);
    await expect(early.locator(".stage")).toBeVisible();
    await early.waitForTimeout(2500); // the game has come, and the tool's timers looked
    for (const [tab, game, own] of [[alone, GAMES[0], aloneSaid], [early, GAMES[2], earlySaid]] as const) {
      expect(tab.url()).toBe(`${PAGE}game/${game.id}`);
      expect(own).toEqual([]);
      await expect(tab.getByRole("status").filter({ visible: true })).toHaveCount(0);
      if (tool === "bookmarklet") continue;
      await tab.getByRole("button", { name: OPEN }).click(); // the usual button, as on each game's page
      await expect.poll(() => openedTabs(tab)).toHaveLength(1);
    }
  });

  test(`${tool}: two games pressed one after the other: each has its own tab`, async ({ page }) => {
    await openList(page, tool, { pages: { made01: { slow: 700, late: 700 } } });
    const first = await press(page, GAMES[0]);
    await page.bringToFront();
    const second = await press(page, GAMES[4]);
    await Promise.all([showsGame(first, GAMES[0]), showsGame(second, GAMES[4])]);
  });

  test(`${tool}: "Show more", the filters and the page's other views: each game has one row, with one button`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    const { start } = await openList(page, tool);
    const all = (await page.evaluate(() => (0, eval)("games") as (Game & { verb: string })[]));
    const wanted = (games: Game[]) => games.map(g => ({ id: g.id, more: 0, button: g.moves ? label(g) : "none" })); // none with no move
    await expect.poll(() => rows(page)).toEqual(wanted(all.slice(0, 50)));
    await start(); // a second run adds none
    await page.getByRole("button", { name: "Show more" }).click();
    await expect.poll(() => rows(page), "50 more").toEqual(wanted(all.slice(0, 100)));
    await page.getByRole("combobox").selectOption("draw");
    const draws = all.filter(g => g.verb === "drew with");
    await expect.poll(() => rows(page), "the draws").toEqual(wanted(draws));
    await page.getByPlaceholder("Player").fill("alder");
    await page.getByPlaceholder("Player").press("Enter");
    await expect.poll(() => rows(page), "one player's draws").toEqual(wanted(draws.filter(g => `${g.first} ${g.second}`.includes("alder"))));
    expect(page.url()).toBe(`${LIST}?result=draw&player=alder`);
    await page.getByPlaceholder("Player").fill("nobody");
    await page.getByPlaceholder("Player").press("Enter");
    await expect.poll(() => rows(page), "no game").toEqual([]);
    await page.getByRole("link", { name: "Players" }).click();
    await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
    await expect(hosts(page)).toHaveCount(0);
    await page.getByRole("link", { name: "History" }).click();
    await expect.poll(() => rows(page), "the list again, from its start").toEqual(wanted(all).slice(0, 50));
    expect(errors, "the page found each of its elements where it put it").toEqual([]);
  });

  test(`${tool}: the keyboard reaches a game's button after its link, and presses it`, async ({ page }) => {
    await openList(page, tool);
    const button = buttonOf(page, GAMES[0]), links = page.locator("a.game-pick");
    await expect(button).toBeVisible();
    await links.first().focus();
    await page.keyboard.press("Tab");
    await expect(button, "the stop after the link").toBeFocused();
    expect(await button.evaluate(b => getComputedStyle(b).outlineStyle), "the focus shows").toBe("solid");
    await page.keyboard.press("Tab");
    await expect(links.nth(1), "the stop after the button").toBeFocused();
    await page.keyboard.press("Shift+Tab");
    const opened = page.waitForEvent("popup");
    await page.keyboard.press("Enter");
    await showsGame(await opened, GAMES[0]);
  });

  test(`${tool}: it sends nothing to strategyjam.org and reads nothing of the login, on the list and in the new tab`, async ({ page }) => {
    // Each page notes each use of what a login can be in, by any code, as in history-buttons.spec.ts. The new
    // tab's window is the one of its empty first page, whose address is about:blank and whose origin is the list's, and
    // the browser runs this script there alone. The game's page itself reads one key, which shows that the notes work.
    const reads: string[] = [];
    await page.context().exposeFunction("noteRead", (what: string) => { reads.push(what); });
    await page.context().addInitScript(() => {
      if (self.origin !== "https://strategyjam.org") return;
      const note = (what: string) => (window as unknown as { noteRead(what: string): void }).noteRead(`${location.pathname} ${what}`);
      const noted = (owner: object, name: string, give = (value: object) => { note(name); return value; }) => {
        const { get, ...own } = Object.getOwnPropertyDescriptor(owner, name)!;
        Object.defineProperty(owner, name, { ...own, get() { return give(get!.call(this)); } });
      };
      noted(Document.prototype, "cookie");
      for (const name of ["cookieStore", "localStorage", "indexedDB", "caches"]) noted(window, name);
      noted(window, "sessionStorage", store => new Proxy(store as Storage, {
        ownKeys: () => { note("every key"); return []; },
        get: (_, key) => (key === "getItem" ? (item: string) => { note(item); return (store as Storage).getItem(item); }
          : key === "setItem" || key === "removeItem" ? (store as Storage)[key].bind(store)
          : (note(String(key)), Reflect.get(store, key))),
      }));
      for (const name of ["WebSocket", "EventSource"] as const)
        Object.assign(window, { [name]: new Proxy(window[name], { construct(made, [url]: [string]) { note(`a socket to ${url}`); return new made(url); } }) });
    });
    const { asked } = await openList(page, tool, { pages: { made01: { code: 'sessionStorage.getItem("a key of the page");' } } }), tab = await press(page, GAMES[0]);
    await showsGame(tab, GAMES[0]);
    await page.waitForTimeout(1200); // two looks of the tools' timers more
    const game = `${PAGE}game/${GAMES[0].id}`;
    expect(asked.filter(url => JAM.test(url)), "the list, and the game's page as after a click on its row").toEqual([PAGE, game]);
    // The userscript's own key, which names a game of this tab that waits for a reload
    const key = "hedge-school:review-after-load";
    expect([...new Set(reads)].sort()).toEqual([
      ...(tool === "userscript" ? [`/enclosure/ ${key}`] : []), `/enclosure/game/${GAMES[0].id} a key of the page`,
      ...(tool === "userscript" ? [`/enclosure/game/${GAMES[0].id} ${key}`] : [])]);
  });
}

test("userscript: outside the list it shows nothing on the page, and Tampermonkey's menu keeps its entry", async ({ page }) => {
  await openList(page, "userscript", { address: PAGE });
  await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
  await page.waitForTimeout(1200); // two looks of the tool's timer
  await expect(hosts(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: OPEN })).toHaveCount(0);
  expect(await menuNames(page)).toEqual([OPEN]);
  await page.getByRole("link", { name: "History" }).click(); // the same document
  await expect(buttonOf(page, GAMES[0])).toBeVisible();
  await expect(page.getByRole("button", { name: OPEN }), "the button for a game's page").toHaveCount(0);
});

test("userscript: on the sandbox, which has the move list's legend too, the page stays as it is", async ({ page }) => {
  await openList(page, "userscript"); // the script's stubs and the routes
  await page.context().route(`${PAGE}sandbox`, route => route.fulfill({ contentType: "text/html", body: gameHtml }));
  const script = await (await page.request.get("/hedge-school.user.js")).text();
  await page.goto(`${PAGE}sandbox`);
  const legend = () => page.locator(".enc-legend").evaluate(el => [el.children.length, el.getBoundingClientRect().height]);
  const before = await legend();
  await page.addScriptTag({ content: script });
  await expect(page.locator("hedge-school")).toHaveCount(2); // the notes and the button, in the page's body
  await page.waitForTimeout(600); // a look of the script's timer
  expect(await legend()).toEqual(before);
  await expect(page.getByRole("button", { name: OPEN })).toHaveCount(0);
});

test("the list scrolls in its own box, and each button stays with its row", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 500 });
  await openList(page, "userscript");
  await expect(hosts(page)).toHaveCount(49);
  /** How far each button's middle is from its row's, and its right edge from the row's, one frame after the scroll. */
  const off = (top: number) => page.locator(".lobby").evaluate(async (box, top) => {
    box.scrollTop = top;
    await new Promise(drawn => requestAnimationFrame(drawn));
    const all = [...document.querySelectorAll("hedge-school-history")].map(h => {
      const b = h.shadowRoot!.querySelector("button")!.getBoundingClientRect(), row = h.previousElementSibling!.getBoundingClientRect();
      return `${Math.round(row.right - b.right)} ${Math.round(Math.abs((b.top + b.bottom - row.top - row.bottom) / 2))}`;
    });
    return { top: box.scrollTop, places: [...new Set(all)] };
  }, top);
  for (const top of [0, 137, 1000, 2500]) expect(await off(top)).toEqual({ top, places: ["0 0"] });
  // A press on a row far down the list opens that row's game.
  const last = hosts(page).last(), name = await last.getByRole("button").getAttribute("aria-label");
  await last.getByRole("button").scrollIntoViewIfNeeded();
  const opened = page.waitForEvent("popup");
  await last.getByRole("button").click();
  await expect((await opened).getByText(name!.replace(`${NAME}: `, "").replace(" vs ", " against "))).toBeVisible({ timeout: 60_000 });
});

test("a row that the page gives another game, with no new element: a press at once opens the game that the row shows", async ({ page }) => {
  await openList(page, "userscript");
  const [before, now] = [GAMES[0], GAMES[4]], opened = page.waitForEvent("popup");
  await expect(buttonOf(page, before)).toBeVisible();
  await page.evaluate(({ id, first, second }) => {
    const link = document.querySelector<HTMLAnchorElement>("a.game-pick")!, names = link.querySelectorAll(".name");
    link.href = `/enclosure/game/${id}`;
    names[0].firstChild!.nodeValue = first;
    names[1].firstChild!.nodeValue = second;
    document.querySelector("hedge-school-history")!.shadowRoot!.querySelector("button")!.click(); // before the next look
  }, now);
  await showsGame(await opened, now);
});

test("a list that the page shows larger or smaller, or that grows as it comes: each button comes to rest at its place", async ({ page }) => {
  await openList(page, "userscript");
  await expect(hosts(page)).toHaveCount(49);
  /** Each button's right edge and middle from its row's, in the pixels of the row's layout, and the row's own style. */
  const places = () => hosts(page).evaluateAll(all => [...new Set(all.map(h => {
    const b = h.shadowRoot!.querySelector("button")!.getBoundingClientRect(), row = h.previousElementSibling as HTMLElement;
    const r = row.getBoundingClientRect(), scale = r.width / row.offsetWidth;
    return [(r.right - b.right) / scale, (b.top + b.bottom - r.top - r.bottom) / 2 / scale].map(x => Math.abs(Math.round(x))).join(" ")
      + ` ${row.style.cssText}`;
  }))]);
  const rest = ["0 0 padding-right: 44px !important;"], column = page.locator(".lobby-column");
  expect(await places()).toEqual(rest);
  for (const css of ["zoom: 0.8", "zoom: 2", "transform: scale(2.5)", "transform: scale(1.5) translateX(10%)"]) {
    await column.evaluate((el, css) => { el.style.cssText = css; }, css);
    // A look comes twice a second. Two in a row that see the same place: the button neither moves on nor back.
    for (let look = 0; look < 3; look++) {
      await page.waitForTimeout(600);
      expect(await places(), `${css}, look ${look + 1}`).toEqual(rest);
    }
  }
  await column.evaluate(async el => { // 50 new rows, which the tool first measures in the motion
    el.style.cssText = "";
    const motion = el.animate([{ transform: "scale(0.5) rotate(3deg)" }, { transform: "none" }], 1200);
    el.querySelector<HTMLElement>(":scope > button")!.click();
    await motion.finished;
  });
  await expect(hosts(page)).toHaveCount(99); // of 100 rows, one game has no move
  await page.waitForTimeout(600);
  expect(await places(), "after the motion").toEqual(rest);
});

// The font decides how much of a name shows, and whether the second line wraps. Linux's is a wide one, and Verdana is
// wide on Windows too. In the site's own row, the link or the row's box can have the space around the texts.
const FONTS = [["the page's font", ""], ["a wide font", 'body { font-family: Verdana, "DejaVu Sans", sans-serif; }'],
  ["a list with the space around the texts in the row's box", ".game-row { padding: 13px 0 17px; } .game-pick { padding: 0; }"]];
for (const [font, css] of FONTS)
  test(`from 320 to 1,100 pixels in ${font}: each button stands in its row, over no text, and takes no name's room when narrow`, async ({ page }) => {
    await openList(page, "userscript", { css });
    await expect(hosts(page)).toHaveCount(49);
    for (let width = 320; width <= 1100; width += 20) {
      await page.setViewportSize({ width, height: 800 });
      const { seen, now, alone } = await page.evaluate(async count => {
        await new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))); // after the resize event
        const lobby = document.querySelector(".lobby")!, ours = [...document.querySelectorAll<HTMLElement>("hedge-school-history")].slice(0, count);
        /** The row's texts that show, each line its own: a box around a text can cut it. */
        const texts = (row: Element) => {
          const all: { left: number; right: number; top: number; bottom: number }[] = [], walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          while (walk.nextNode()) {
            const range = document.createRange(), cut = walk.currentNode.parentElement!.closest(".name")?.getBoundingClientRect();
            range.selectNodeContents(walk.currentNode);
            for (const r of range.getClientRects())
              all.push({ left: r.left, right: Math.min(r.right, cut?.right ?? Infinity), top: r.top, bottom: r.bottom });
          }
          return all;
        };
        const names = (row: Element) => [...row.querySelectorAll(".name")].map(n => Math.round(n.getBoundingClientRect().width));
        const now = lobby.scrollWidth - lobby.clientWidth;
        const seen = ours.map(h => {
          const row = h.previousElementSibling as HTMLElement, li = row.parentElement!, box = li.getBoundingClientRect();
          const how = row.querySelector<HTMLElement>(".game-how")!, button = h.shadowRoot!.querySelector("button")!.getBoundingClientRect();
          const over = texts(row).filter(t => t.left < button.right - 1 && t.right > button.left + 1
                                           && t.top < button.bottom - 2 && t.bottom > button.top + 2).length;
          const inside = button.left >= box.left - 1 && button.right <= box.right + 1 && button.top >= box.top - 1 && button.bottom <= box.bottom + 2;
          const lines = how.getClientRects().length + texts(how).length, own = names(row), wide = row.getBoundingClientRect().width;
          const css = [row, how, h].map(el => el.style.cssText); // and the row without us
          row.style.cssText = how.style.cssText = "";
          h.style.display = "none";
          const before = li.getBoundingClientRect().height, wrapped = how.getClientRects().length + texts(how).length !== lines;
          const one = { size: [button.width, button.height], over, inside, wide: Math.round(wide - row.getBoundingClientRect().width),
                        grown: Math.round(box.height - before), wrapped, names: names(row).map((n, i) => n - own[i]) };
          [row, how, h].forEach((el, i) => { el.style.cssText = css[i]; });
          return one;
        });
        for (const h of ours) h.style.display = "none";
        const alone = lobby.scrollWidth - lobby.clientWidth;
        for (const h of ours) h.style.display = "block";
        return { seen, now, alone };
      }, WITH_MOVES.length);
      for (const { grown, wrapped, names, ...one } of seen) {
        expect(one, `${width} pixels`).toEqual({ size: [44, 44], over: 0, inside: true, wide: 0 });
        // The row stays as high as it was, but where its second line has to wrap beside the button.
        expect(grown, `the row's growth at ${width} pixels`).toBeLessThanOrEqual(wrapped ? 24 : 1);
        // Two names give the button's room between them in a wide window, and nothing in a narrow one.
        for (const less of names) expect(less, `the room that a name gives at ${width} pixels`).toBeLessThanOrEqual(width < 600 ? 0 : 22);
      }
      expect(now, `nothing scrolls sideways for our buttons at ${width} pixels`).toBeLessThanOrEqual(alone);
    }
  });
