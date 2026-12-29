// Checks the buttons that Hedge School's two tools put beside the games of meaf.us's history list (design 11, "Buttons
// in the history lists"; packages/import/src/historyButtons.ts), each tool on a stand-in of the list
// (tests/fixtures/meaf-history.html) with made-up players. Playwright's routes serve the stand-in at meaf.us's address
// and answer its request for a game's moves, and the browser resolves no address of meaf.us (playwright.config.ts), so
// nothing goes to it. The userscript runs by itself, with Tampermonkey's functions as stubs (userscript-page.ts). The
// bookmarklet is the bookmark of the tools page, which the test clicks on the list. The shared part's own rules (a
// second start, an error, a changed list) are in the unit tests, packages/import/src/historyButtons.test.ts.
// Run, with BASE_URL: npm run test:layout -- --project=chromium tests/history-buttons.spec.ts.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "./page-log.ts";
import { openedTabs, servePage, stubTampermonkey } from "./userscript-page.ts";

const MEAF = /^https?:\/\/([^/]*\.)?meaf\.us\//;
const LIST = "https://meaf.us/sst1/";
const html = readFileSync(new URL("fixtures/meaf-history.html", import.meta.url), "utf8");
interface Game { gameID: string; blue: string; red: string; historyLength: number }
const GAMES = JSON.parse(/<script type="application\/json" id="games">([^]*?)<\/script>/.exec(html)![1]) as Game[];

// The start of the site's sample game, as meaf.us sends its moves: each move's two nodes (x and y from 0), its color.
const MOVES = ([["blue", [3, 9], [4, 12]], ["red", [15, 9], [16, 7]], ["red", [15, 9], [13, 10]], ["blue", [4, 12], [3, 11]],
                ["blue", [0, 9], [3, 10]]] as const).map(([color, from, to]) => ({ color, from, to, timestamp: Date.UTC(2026, 9, 9) }));

const NAME = "Review in Hedge School";
const label = (game: Game) => `${NAME}: ${game.blue} vs ${game.red}`;
const TOOLS = ["userscript", "bookmarklet"] as const;
type ToolName = (typeof TOOLS)[number];

/** Shows the list at meaf.us's address, and runs the tool there: the userscript by itself, the bookmarklet by a click.
 *  `answer` is the server's part: it runs before each answer with a game's moves, and gives whether it has them. `css`
 *  is added to the page's styles. Gives each address that the browser asked for, the messages of the browser's own box,
 *  and `start`, which runs the tool again, or as the tool of another site with this id. */
async function openList(page: Page, tool: ToolName, answer: () => Promise<boolean> | boolean = () => true, css = "") {
  const base = test.info().project.use.baseURL!, said: string[] = [];
  let run: { content: string };
  if (tool === "userscript") {
    run = { content: await (await page.request.get("/hedge-school.user.js")).text() };
    await stubTampermonkey(page);
  } else {
    await page.goto("/tools");
    const href = await page.getByRole("link", { name: NAME, exact: true }).getAttribute("href");
    run = { content: decodeURIComponent(href!.slice("javascript:".length)) };
    // The bookmark loads its code from the preview on this computer: a page on a public address needs the permission.
    await page.context().grantPermissions(["local-network-access"], { origin: new URL(LIST).origin });
  }
  const asked = await servePage(page, MEAF, LIST, html.replace("</style>", `${css}</style>`));
  await page.context().route(/^https:\/\/meaf\.us\/sst1\/api\/game\?id=/, async route => {
    const game = GAMES.find(g => g.gameID === new URL(route.request().url()).searchParams.get("id"))!;
    if (!await answer()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ json: { ...game, phase: "done", moveHistory: MOVES.slice(0, game.historyLength) } });
  });
  page.on("dialog", async dialog => { said.push(dialog.message()); await dialog.dismiss(); });
  await page.goto(LIST);
  const start = (id = "hedge-school") => page.addScriptTag({ content: run.content.replaceAll("hedge-school", id) });
  await start();
  return { asked, said, start, base };
}

/** The button beside a game, by its words for a screen reader. */
const buttonOf = (page: Page, game: Game) => page.getByRole("button", { name: label(game), exact: true });
/** The buttons of the list, each by the words for a screen reader, with the row that it stands after, or "no row". */
const beside = (page: Page) => page.locator("hedge-school-history").evaluateAll(hosts => hosts.map(h =>
  [h.previousElementSibling?.querySelector(".history-matchup")?.textContent.replaceAll("🏆", "") ?? "no row",
   h.shadowRoot!.querySelector("button")!.getAttribute("aria-label")]));
const pairs = (...games: Game[]) => games.map(g => [`${g.blue}vs${g.red}`, label(g)]);

/** The game that the tool sends to the import page, from the address after the `#`. */
const sentGame = (address: string) => {
  const url = new URL(address), sent = new URLSearchParams(url.hash.slice(1));
  return { path: url.pathname, tool: sent.get("tool"), site: sent.get("site"), at: sent.get("at"),
           id: /\[GameId "(.*)"\]/.exec(sent.get("record") ?? "")?.[1] };
};
/** Waits for the one tab that the userscript opens. */
async function userscriptTab(page: Page) {
  await expect.poll(() => openedTabs(page), "the userscript opens a tab").toHaveLength(1);
  return (await openedTabs(page))[0];
}
/** Checks the game on the import page. */
async function showsGame(tab: Page, game: Game) {
  await expect(tab.getByRole("heading", { level: 1 })).toHaveText("A game from meaf.us", { timeout: 60_000 });
  await expect(tab.getByText(`${game.blue} against ${game.red}, ${game.historyLength} edges.`)).toBeVisible();
}

for (const tool of TOOLS) {
  test(`${tool}: one click on a game's button opens that game on the import page`, async ({ page }) => {
    const { base } = await openList(page, tool);
    const game = GAMES[1]; // its second player's name is HTML, which the page and the button show as text
    await expect(buttonOf(page, game)).toHaveAttribute("title", NAME);
    if (tool === "userscript") {
      await buttonOf(page, game).click();
      const address = await userscriptTab(page);
      expect(sentGame(address)).toEqual({ path: "/import", tool, site: "meaf.us", at: "", id: game.gameID });
      await expect(page.getByRole("status"), "the wait's note goes with the game").toBeHidden();
      const tab = await page.context().newPage();
      await tab.goto(new URL(`/import${new URL(address).hash}`, base).href);
      await showsGame(tab, game);
    } else {
      const opened = page.waitForEvent("popup");
      await buttonOf(page, game).click();
      await showsGame(await opened, game);
    }
    // meaf.us's page shows the game, as after a click on its row, and its list is gone with the buttons.
    expect(page.url()).toBe(`${LIST}?game=${game.gameID}&spectate=1`);
    await expect(page.locator("hedge-school-history")).toHaveCount(0);
  });

  test(`${tool}: a click too old for a new tab still brings the game`, async ({ page }) => {
    // Chromium lets a page open a tab for about 5 seconds after a click. Playwright starts it with no popup blocker, so
    // the stand-in's window.open keeps that rule, by the browser's own word on the click (userActivation). Playwright's
    // calls into the page count as a click, so the page itself says when the click is too old.
    await page.addInitScript(() => {
      const open = window.open.bind(window);
      window.open = (...given) => (navigator.userActivation.isActive ? open(...given) : null);
      addEventListener("click", () => {
        const watch = setInterval(() => {
          if (navigator.userActivation.isActive) return;
          clearInterval(watch);
          console.log("the click is too old");
        }, 100);
      }, { capture: true });
    });
    let old = Promise.resolve<unknown>(null);
    const { base } = await openList(page, tool, () => old.then(() => true));
    old = page.waitForEvent("console", { predicate: m => m.text() === "the click is too old", timeout: 20_000 });
    let popups = 0;
    page.on("popup", () => popups++);
    await buttonOf(page, GAMES[0]).click();
    await old;
    if (tool === "userscript") {
      // Tampermonkey opens the tab, which no popup blocker stops.
      expect(sentGame(await userscriptTab(page)).id).toBe(GAMES[0].gameID);
    } else {
      await page.waitForURL(url => url.href.startsWith(new URL("/import", base).href), { timeout: 30_000 });
      await showsGame(page, GAMES[0]);
    }
    expect(popups).toBe(0);
  });

  test(`${tool}: the buttons follow the list's pages, its search and the return from a game`, async ({ page }) => {
    const { start } = await openList(page, tool);
    // The game with no move has no button.
    await expect.poll(() => beside(page)).toEqual(pairs(...GAMES.slice(0, 3)));
    await start(); // a second run adds none
    await page.getByRole("button", { name: "Next" }).click();
    await expect.poll(() => beside(page), "the next page").toEqual(pairs(...GAMES.slice(4)));
    // A game by its row, and back to the same page of the list
    await page.locator(".history-list > button").first().click();
    await expect(page.locator("svg.board")).toBeVisible();
    await expect(page.locator("hedge-school-history")).toHaveCount(0);
    await page.getByRole("button", { name: "History" }).click();
    await expect.poll(() => beside(page), "the return from a game").toEqual(pairs(...GAMES.slice(4)));
    await page.getByPlaceholder("Player or game ID").fill("alder");
    await page.getByRole("button", { name: "Search" }).click();
    await expect.poll(() => beside(page), "the search").toEqual(pairs(GAMES[0], GAMES[5]));
  });

  test(`${tool}: the keyboard reaches a game's button after its row, and presses it`, async ({ page }) => {
    await openList(page, tool);
    const game = GAMES[2], button = buttonOf(page, game);
    await expect(button).toBeVisible();
    await page.locator(".history-list > button").nth(2).focus();
    await page.keyboard.press("Tab");
    await expect(button, "the stop after the row").toBeFocused();
    expect(await button.evaluate(b => getComputedStyle(b).outlineStyle), "the focus shows").toBe("solid");
    await page.keyboard.press("Tab");
    await expect(page.locator(".history-list > button").nth(3), "the stop after the button").toBeFocused();
    await page.keyboard.press("Shift+Tab");
    if (tool === "userscript") {
      await page.keyboard.press("Enter");
      expect(sentGame(await userscriptTab(page)).id).toBe(game.gameID);
    } else {
      const opened = page.waitForEvent("popup");
      await page.keyboard.press("Space");
      await showsGame(await opened, game);
    }
  });

  test(`${tool}: a game whose moves do not come, a game with none, and one with other rules: each message`, async ({ page }) => {
    await page.clock.install();
    let has = false;
    const { said, start } = await openList(page, tool, () => has);
    const opened: string[] = [];
    page.on("popup", tab => opened.push(tab.url()));
    /** The tool's last message: the userscript's note, or the text of the browser's box. */
    const message = async () => (tool === "userscript" ? page.getByRole("status").textContent() : said.at(-1) ?? "");
    const again = tool === "userscript" ? "the Hedge School button" : `the ${NAME} bookmark`;

    await buttonOf(page, GAMES[0]).click();
    if (tool === "userscript")
      expect(await message()).toBe("Hedge School: waiting for the game's moves. Then Hedge School opens the game.");
    // Back in the list the wait is over, and so is its note. A second press waits anew.
    await page.getByRole("button", { name: "History" }).click();
    await page.clock.runFor(500);
    await expect(page.getByRole("status"), "the note goes with its wait").toBeHidden();
    await buttonOf(page, GAMES[0]).click();
    await page.clock.runFor(29_000);
    expect(said, "no box while the tool waits").toEqual([]);
    await page.clock.runFor(2_000);
    await expect.poll(message).toBe(`Hedge School: the page did not get the game's moves. Click ${again} to try again.`);

    // The game with no move, which the player opens by its row: the tool's click on the game's page
    has = true;
    await page.getByRole("button", { name: "History" }).click();
    await page.locator(".history-list > button").nth(3).click();
    await page.clock.runFor(1_000);
    if (tool === "userscript") await page.getByRole("button", { name: "Open this game in Hedge School" }).click();
    else await start();
    await expect.poll(message).toBe("Hedge School: this game ended before its first move. It has no moves to review.");

    await page.getByRole("button", { name: "History" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await buttonOf(page, GAMES[5]).click();
    await expect.poll(async () => { await page.clock.runFor(500); return message(); })
      .toBe("Hedge School: this game uses another rule variant (tempo: 1-1-1), which the engine does not know");
    if (tool === "userscript") opened.push(...await openedTabs(page));
    expect(opened).toEqual([]);
  });

  test(`${tool}: it sends nothing to meaf.us and reads nothing of the login: the page's own code alone asks`, async ({ page }) => {
    // The page notes each use of what a login can be in, by any code: the cookies, by both of the browser's ways to them,
    // and its stores, of which the tab's own gives each key that is read. It also notes each socket, as the browser asks
    // for no address before it resolves one.
    await page.addInitScript(() => {
      const reads: string[] = [];
      Object.assign(window, { reads });
      const noted = (owner: object, name: string, give = (value: object) => { reads.push(name); return value; }) => {
        const { get, ...own } = Object.getOwnPropertyDescriptor(owner, name)!;
        Object.defineProperty(owner, name, { ...own, get() { return give(get!.call(this)); } });
      };
      noted(Document.prototype, "cookie");
      for (const name of ["cookieStore", "localStorage", "indexedDB", "caches"]) noted(window, name);
      noted(window, "sessionStorage", store => new Proxy(store as Storage, {
        ownKeys: () => { reads.push("every key"); return []; },
        get: (_, key) => (key === "getItem" ? (item: string) => { reads.push(item); return (store as Storage).getItem(item); }
          : key === "setItem" || key === "removeItem" ? (store as Storage)[key].bind(store)
          : (reads.push(String(key)), Reflect.get(store, key))),
      }));
      window.WebSocket = new Proxy(WebSocket, {
        construct(socket, [url]: [string]) { reads.push(`a socket to ${url}`); return new socket(url); },
      });
    });
    const { asked } = await openList(page, tool);
    const opened = tool === "bookmarklet" ? page.waitForEvent("popup") : null;
    await buttonOf(page, GAMES[0]).click();
    if (opened) await opened; else await userscriptTab(page);
    await page.waitForTimeout(1200); // two looks of the tools' timers more
    const own = await page.evaluate(() => (0, eval)("asked") as string[]);
    expect(own, "one press, one game").toEqual([`${LIST}api/game?id=${GAMES[0].gameID}`]);
    expect(asked.filter(url => MEAF.test(url))).toEqual([LIST, ...own]);
    // The userscript's own key, which names a game of this tab that waits for a reload
    const reads = await page.evaluate(() => (window as unknown as { reads: string[] }).reads);
    expect([...new Set(reads)]).toEqual(tool === "userscript" ? ["hedge-school:review-after-load"] : []);
  });
}

/** The page's width now, and as it is without our buttons and their room. A long name does not wrap, so in a narrow window
 *  the page alone can be wider than the window: in Linux's fonts it is at 320 pixels. */
const widths = (page: Page) => page.evaluate(() => {
  const root = document.documentElement, now = root.scrollWidth, ours = [...document.querySelectorAll<HTMLElement>("hedge-school-history")];
  const rows = ours.map(h => h.previousElementSibling as HTMLElement), all = [...ours, ...rows], css = all.map(el => el.style.cssText);
  for (const h of ours) h.style.display = "none";
  for (const row of rows) row.style.cssText = "";
  const alone = root.scrollWidth;
  all.forEach((el, i) => { el.style.cssText = css[i]; });
  return { now, alone };
});

// The font decides where a name wraps. Linux's is a wide one, and Verdana is wide on Windows too.
const FONTS = [["the page's font", ""], ["a wide font", 'body { font-family: Verdana, "DejaVu Sans", sans-serif; }']];
for (const [font, css] of FONTS) {
  test(`from 320 to 1,100 pixels in ${font}: each button stands in its row, over no text, and the row grows little`, async ({ page }) => {
    await openList(page, "userscript", undefined, css);
    await expect(page.locator("hedge-school-history")).toHaveCount(3);
    const lines = new Set<number>(); // in how many lines the names stood
    for (let width = 320; width <= 1100; width += 20) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await page.evaluate(async () => {
        await new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))); // after the resize event
        return [...document.querySelectorAll("hedge-school-history")].map(h => {
          const row = h.previousElementSibling as HTMLElement, button = h.shadowRoot!.querySelector("button")!.getBoundingClientRect();
          const lines = () => new Set([...row.querySelectorAll(".history-matchup > *")].map(p => Math.round(p.getBoundingClientRect().top))).size;
          const boxes = () => { // of the row's texts, each line its own
            const all: DOMRect[] = [], walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(walk.currentNode);
              all.push(...range.getClientRects());
            }
            return all;
          };
          const box = row.getBoundingClientRect(), texts = boxes(), now = lines(), css = row.style.cssText;
          row.style.cssText = ""; // the row without our button's room
          const { height: alone, width } = row.getBoundingClientRect();
          const same = lines() === now && boxes().length === texts.length;
          // Beside the texts, the button would make the row wider, or stand over one of them.
          row.style.setProperty("padding-right", "56px", "important");
          const wide = row.getBoundingClientRect();
          const full = wide.width > width + 0.5 || boxes().some(t => t.right > wide.right - 50);
          const free = !(css.includes("padding-bottom") && full) && same;
          row.style.cssText = css;
          // The browser gives a row's place in whole pixels, so a button can stand 1 pixel off. Its picture has 4 around it.
          return { size: [button.width, button.height], lines: now, grown: box.height - alone, free,
                   over: texts.filter(t => t.left < button.right - 1 && t.right > button.left + 1
                                           && t.top < button.bottom - 1 && t.bottom > button.top + 1).length,
                   outside: texts.filter(t => t.left < box.left || t.right > box.right).length,
                   inside: button.left >= box.left - 1 && button.right <= box.right + 1 && button.top >= box.top - 1
                           && button.bottom <= box.bottom + 1 };
        });
      });
      for (const { lines: count, grown, free, ...one } of seen) {
        lines.add(count);
        expect(one, `${width} pixels`).toEqual({ size: [44, 44], over: 0, outside: 0, inside: true });
        // A row grows only when a text of it takes one more line, or when the button has no room but under the texts.
        expect(grown, `the row's growth at ${width} pixels`).toBeLessThanOrEqual(free ? 1 : 44);
      }
      const { now, alone } = await widths(page);
      expect(now, `the page at ${width} pixels is no wider for our buttons`).toBeLessThanOrEqual(Math.max(width, alone));
    }
    expect([...lines].sort(), "the names stood in one, two and three lines").toEqual([1, 2, 3]);
  });

  test(`two rows with long names in ${font}: when the window gets narrow, the room of neither holds the page wide`, async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await openList(page, "userscript", undefined, css);
    // The page takes the first row for another game, with names as long as the third row's.
    await page.evaluate(() => {
      const names = (row: number) => [...document.querySelectorAll(`.history-list > button:nth-of-type(${row}) .history-player`)];
      names(1).forEach((player, i) => { player.firstChild!.nodeValue = names(3)[i].firstChild!.nodeValue; });
    });
    await expect(buttonOf(page, GAMES[2]), "the first row's button has its new names").toHaveCount(2);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.waitForTimeout(1200); // two looks of the tool's timer
    const { now, alone } = await widths(page);
    expect(now, "no wider for our buttons").toBe(Math.max(320, alone));
  });
}

test("userscript: a press in the list ends the wait after a reload, so one tab opens", async ({ page }) => {
  // The tab waits for this game since a reload, as after a click on the player's own finished game (userscript.ts).
  await page.addInitScript(id => sessionStorage.setItem("hedge-school:review-after-load", `${id} ${Date.now()}`), GAMES[0].gameID);
  await openList(page, "userscript");
  await buttonOf(page, GAMES[0]).click();
  await expect.poll(async () => (await openedTabs(page)).length).toBeGreaterThan(0);
  await page.waitForTimeout(1200); // two looks of the tool's timers
  expect(await openedTabs(page), "one tab").toHaveLength(1);
});

test("userscript: after a reload, the wait goes on while the page shows the game with no move", async ({ page }) => {
  await page.addInitScript(id => sessionStorage.setItem("hedge-school:review-after-load", `${id} ${Date.now()}`), GAMES[0].gameID);
  await openList(page, "userscript", async () => { await new Promise(done => setTimeout(done, 1500)); return true; });
  await page.locator(".history-list > button").first().click(); // the page's own row, which shows the game
  expect(sentGame(await userscriptTab(page)).id).toBe(GAMES[0].gameID);
});

/** For each row with a button: its style, its tools' elements in their order, and the edges of their buttons from the row's
 *  right and top edge, in whole pixels. */
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll(".history-list > button")].slice(0, 3).map(row => {
  const box = row.getBoundingClientRect(), hosts: Element[] = [];
  for (let el = row.nextElementSibling; el && el.localName !== "button"; el = el.nextElementSibling) hosts.push(el);
  const buttons = hosts.map(h => h.shadowRoot!.querySelector("button")!.getBoundingClientRect());
  return { style: (row as HTMLElement).style.cssText, tools: hosts.map(h => h.localName),
           right: buttons.map(b => Math.round(box.right - b.right)),
           middle: buttons.every(b => Math.abs((b.top + b.bottom) / 2 - (box.top + box.bottom) / 2) <= 1) };
}));

test("on a page that animates its rows, each button is at its place from the start", async ({ page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000); // the tool's timers stand still: what shows is its first look alone
  await openList(page, "userscript", undefined, ".history-list > button { transition: all 0.2s; }");
  expect(await places(page)).toEqual(Array(3).fill(
    { style: "padding-right: 56px !important;", tools: ["hedge-school-history"], right: [6], middle: true }));
});

test("the tools of two sites on one list: a row has a button of each, side by side, and the page rests", async ({ page }) => {
  // The page counts the moves of a button. Two tools that each want the place right after the row would never end.
  await page.addInitScript(() => {
    const after = Element.prototype.after;
    let moves = 0;
    Element.prototype.after = function (...added) {
      if (++moves > 100) throw new Error("the tools move their buttons without end");
      after.apply(this, added);
    };
    Object.assign(window, { moves: () => moves });
  });
  const { start } = await openList(page, "userscript");
  await start("other-school");
  await expect.poll(() => places(page)).toEqual(Array(3).fill(
    { style: "padding-right: 100px !important;", tools: ["hedge-school-history", "other-school-history"], right: [50, 6], middle: true }));
  await page.waitForTimeout(1200); // two looks of the tools' timers
  expect(await page.evaluate(() => (window as unknown as { moves(): number }).moves()), "one move for each button").toBe(6);
});

test("under the pointer and with the keyboard's focus, the button has a light and a dark ring", async ({ page }) => {
  await openList(page, "userscript");
  const button = buttonOf(page, GAMES[0]), picture = button.locator("span");
  await button.hover();
  const look = (el: Element) => { const { borderTopColor, boxShadow } = getComputedStyle(el); return [borderTopColor, boxShadow.split(")")[0] + ")"]; };
  expect(await picture.evaluate(look), "the pointer's two tones").toEqual(["rgb(255, 255, 255)", "rgb(11, 12, 14)"]);
  await page.locator(".history-list > button").first().focus();
  await page.keyboard.press("Tab");
  expect(await button.evaluate(b => [getComputedStyle(b).outlineColor, getComputedStyle(b).boxShadow.split(")")[0] + ")"]),
         "the focus's two tones").toEqual(["rgb(255, 255, 255)", "rgb(11, 12, 14)"]);
});
