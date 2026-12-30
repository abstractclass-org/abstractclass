// Checks the buttons that Hedge School's two tools put beside the games of strategyjam.org's history list of Enclosure, and
// Cyanotype's beside those of Blueprints' (design 11, "Buttons in the history lists"; packages/import/src/
// historyButtons.ts and jamRows.ts), each tool on stand-ins with made-up players: the page with the list, one file for
// both games (tests/fixtures/strategyjam-history.html), and a game's own page (strategyjam-enclosure.html and
// strategyjam-blueprints.html there), which a button opens in a new tab. Playwright's routes serve them at
// strategyjam.org's addresses, and the browser resolves no address of it (playwright.config.ts), so nothing goes to it.
// Tampermonkey's functions are stubs, and the userscript's address of its own site is the preview's here. The cases of
// what each site gives run for both sites, and those of the shared code alone for Hedge School.
// history-buttons.spec.ts has the same buttons on meaf.us's list, which opens a game in its own document.
// Run, with BASE_URL and CYANOTYPE_BASE_URL: npm run test:layout -- --project=chromium tests/history-jam.spec.ts.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "./page-log.ts";
import { HEAD_COAT, HEAD_SILHOUETTE } from "../src/lib/collie.ts";
import { LOGO } from "../../cyanotype/src/lib/brand/logo.ts";
import { declineGames } from "./cyanotype-consent.ts";
import { CYANOTYPE, noReview } from "./cyanotype-review.ts";
import { PHONE, TAP_MS, touchOn } from "./touch.ts";
import { TOOLS, menuNames, openedTabs, servePage, toolCode, watchLogin, type ToolName, type ToolSite } from "./userscript-page.ts";

const JAM = /^https?:\/\/([^/]*\.)?strategyjam\.org\//;
const JAM_ORIGIN = "https://strategyjam.org";
const fixture = (file: string) => readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8");
const listHtml = fixture("strategyjam-history.html");
interface Game { id: string; first: string; second: string; moves: number }
const GAMES = JSON.parse(/<script type="application\/json" id="games">([^]*?)<\/script>/.exec(listHtml)![1]) as Game[];
const WITH_MOVES = GAMES.filter(g => g.moves > 0);

/** What a case needs of a site: its name, the elements that hold its buttons in the list (`beside`) and the round one on
 *  a game's page (`round`), the page's row that takes the round one (`row`), the shapes of its picture, its game's page
 *  with the list (`page`, `list`), and a game's page: its file, the length of its one game as the import page gives it,
 *  the text of its props, and a change that gives it another first position. `login` is what the tools say to a player
 *  who is not logged in. */
interface Site extends ToolSite {
  name: string; beside: string; round: string; row: string; picture: readonly (readonly [string, Readonly<Record<string, string | number>>])[];
  page: string; list: string; html: string; length: string; props: string; otherStart: [string, string]; login: string;
}
const HEDGE_SCHOOL: Site = {
  name: "Hedge School", base: () => test.info().project.use.baseURL!, id: "hedge-school", tool: "Review in Hedge School",
  beside: "hedge-school-history", round: "hedge-school", row: ".enc-legend",
  picture: [["path", { fill: "#fff", d: HEAD_SILHOUETTE }], ["path", { fill: "#0b0c0e", d: HEAD_COAT }]],
  page: `${JAM_ORIGIN}/enclosure/`, list: `${JAM_ORIGIN}/enclosure/#history`, html: fixture("strategyjam-enclosure.html"),
  length: "9 edges", props: 'const props = { game: { rules }, state, status: "live" };', otherStart: ["{ turn: 0,", "{ turn: 1,"],
  login: "strategyjam.org shows a finished game only to a player who is logged in. Log in.",
};
const CYANOTYPE_SITE: Site = {
  name: "Cyanotype", base: () => CYANOTYPE!, id: "cyanotype", tool: "Open in Cyanotype",
  beside: "cyanotype-history", round: "cyanotype-tool", row: ".stage .actions", picture: LOGO,
  page: `${JAM_ORIGIN}/blueprints/`, list: `${JAM_ORIGIN}/blueprints/#history`, html: fixture("strategyjam-blueprints.html"),
  length: "9 moves", props: 'const props = { game: { rules }, gameId: "test01", state, status: "live" };',
  otherStart: ['"-6,0": [0,"star"]', '"-6,0": [0,"plain"]'],
  login: "strategyjam.org shows a finished game only after you log in. Log in to strategyjam.org.",
};
const SITES = [HEDGE_SCHOOL, CYANOTYPE_SITE];
const { page: PAGE, list: LIST, tool: NAME } = HEDGE_SCHOOL;
const openLabel = (site: Site) => `Open this game in ${site.name}`; // the round button, and the menu's entry
const OPEN = openLabel(HEDGE_SCHOOL);
const label = (game: Game, site = HEDGE_SCHOOL) => `${site.tool}: ${game.first} vs ${game.second}`;
/** Skips the case when a site of it has no preview here that can show a game (Cyanotype's import page checks a game with
 *  the engine's rules), and keeps Cyanotype's consent card away. */
async function needs(page: Page, ...sites: Site[]) {
  if (!sites.includes(CYANOTYPE_SITE)) return;
  const skip = await noReview(page);
  test.skip(!!skip, skip);
  await declineGames(page.context());
}

/** How a game's page is there: how long its document takes (`slow`), how long the page then has no game (`late`), or the
 *  game with no move (`bare`), whether it lacks its replay slider, as before it draws one (`noSlider`), the status
 *  that it shows when no game comes, another first position (`moved`), a header of its answer, and code of its own
 *  (`code`). */
interface GamePage {
  slow?: number; late?: number; bare?: boolean; noSlider?: boolean; status?: string; moved?: boolean; headers?: Record<string, string>; code?: string;
}

/** A text with this part of it changed, which must be there once. */
const changed = (text: string, part: string, to: string) => {
  expect(text.split(part), part).toHaveLength(2);
  return text.replace(part, () => to);
};
/** The page of this game: the site's page first has no game (`state` is null) or no move, and then the whole game. */
const gamePage = (site: Site, game: Game, { late = 300, bare, noSlider, status, moved }: GamePage) => {
  let html = changed(site.html, 'seats: ["alder_test", "birch_test"]', `seats: ${JSON.stringify([game.first, game.second]).replaceAll("<", "\\u003c")}`);
  if (moved) html = changed(html, ...site.otherStart);
  if (noSlider) html = changed(html, '<input class="replay-slider" type="range" min="0" max="9" value="3">', "");
  const first = bare ? "{ ...state, history: [] }" : "null";
  return changed(html, site.props, status
    ? `const props = { game: { rules }, state: null, status: ${JSON.stringify(status)} };`
    : `const props = { game: { rules }, state: ${first}, status: "connecting" };
       setTimeout(() => Object.assign(props, { state, status: "archived" }), ${late});`);
};

/** Shows the list at strategyjam.org's address, and runs the tool there: the userscript by itself, also on each game's
 *  page as Tampermonkey does, and the bookmarklet by a click. `pages` says how a game's page is, by the game's id, and
 *  `css` is added to the list's styles. With `idle`, the bookmarklet waits for `start`. Gives the addresses that the browser asked for, the messages of the list's own
 *  box (`said`), the tabs that the list opened, and `start`, which runs the tool again. */
async function openList(page: Page, tool: ToolName, { site = HEDGE_SCHOOL, pages = {}, css = "", address = site.list, idle }:
                        { site?: Site; pages?: Record<string, GamePage>; css?: string; address?: string; idle?: boolean } = {}) {
  const base = site.base(), said = boxes(page), tabs: Page[] = [], run = await toolCode(page, site, tool, JAM_ORIGIN);
  const asked = await servePage(page, JAM, site.page, changed(listHtml, "</style>", `${css}</style>`));
  await page.context().route(url => url.href.startsWith(`${site.page}game/`), async route => {
    const id = route.request().url().split("/").at(-1)!, how = pages[id] ?? {};
    if (how.slow) await new Promise(done => setTimeout(done, how.slow));
    const inList = (id: string) => (0, eval)("games").find((g: Game) => g.id === id) as Game;
    let body = gamePage(site, GAMES.find(g => g.id === id) ?? await page.evaluate(inList, id), how);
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
  if (!idle) await start();
  return { asked, said, tabs, start, base };
}

/** The button beside a game, by its words for a screen reader. */
const buttonOf = (page: Page, game: Game, site = HEDGE_SCHOOL) => page.getByRole("button", { name: label(game, site), exact: true });
const hosts = (page: Page, site = HEDGE_SCHOOL) => page.locator(site.beside);
/** Presses a game's button, and gives the new tab. */
async function press(page: Page, game: Game, site = HEDGE_SCHOOL) {
  const opened = page.waitForEvent("popup");
  await buttonOf(page, game, site).click();
  return opened;
}
/** Checks the game on the import page, which this tab went on to. The player chose no position, so the page names none
 *  that the game's page showed. */
async function showsGame(tab: Page, game: Game, site = HEDGE_SCHOOL) {
  await expect(tab.getByRole("heading", { level: 1 })).toHaveText("A game from strategyjam.org", { timeout: 60_000 });
  await expect(tab.getByText(`${game.first} against ${game.second}, ${site.length}.`)).toBeVisible();
  await expect(tab.getByText("The game's page")).toHaveCount(0);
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
/** The rows that `rows` gives for these games when the site's tool runs: a game with no move has no button. */
const wantedRows = (games: Game[], site = HEDGE_SCHOOL) => games.map(g => ({ id: g.id, more: 0, button: g.moves ? label(g, site) : "none" }));
/** The rows of the stand-in's own games, the first in its list. */
const firstRows = async (page: Page) => (await rows(page)).slice(0, GAMES.length);

for (const site of SITES) for (const tool of TOOLS) {
  const again = tool === "userscript" ? `the ${site.name} button` : `the ${site.tool} bookmark`;

  test(`${site.name}'s ${tool}: one click on a game's button opens one tab, which shows the game's page and goes on to the import page`, async ({ page }) => {
    await needs(page, site);
    const { asked, base, said, tabs } = await openList(page, tool, { site, pages: { made02: { slow: 400, late: 800 } } });
    const game = GAMES[1]; // its first player's name is HTML, which the page and the button show as text
    await expect(buttonOf(page, game, site)).toHaveAttribute("title", site.tool);
    await page.evaluate(() => Object.assign(window, { same: true }));
    const tab = await press(page, game, site), seen: string[] = [];
    tab.on("framenavigated", frame => seen.push(frame.url()));
    await showsGame(tab, game, site);
    const address = `${site.page}game/${game.id}`, sent = new URLSearchParams(new URL(seen.find(url => url.includes("/import#"))!).hash.slice(1));
    expect(asked.filter(url => JAM.test(url)), "the game's own page came first, once").toEqual([site.page, address]);
    expect({ tool: sent.get("tool"), site: sent.get("site"), at: sent.get("at"), game: /\[Site "(.*)"\]/.exec(sent.get("record")!)?.[1] })
      .toEqual({ tool, site: "strategyjam.org", at: "", game: address });
    expect(new URL(tab.url()).origin).toBe(new URL(base).origin);
    // The list is as it was, in its own tab, with no message, and no second tab came.
    expect(await page.evaluate(() => "same" in window), "the list's own document").toBe(true);
    expect(page.url()).toBe(site.list);
    await expect(buttonOf(page, game, site)).toBeVisible();
    await expect(page.getByRole("status")).toHaveCount(0);
    expect(said).toEqual([]);
    expect(tabs).toHaveLength(1);
    if (tool === "userscript") expect(await openedTabs(page), "none by Tampermonkey").toEqual([]);
  });

  test(`${site.name}'s ${tool}: a game that the tool cannot take, and a player who is not logged in: the new tab gives the message`, async ({ page }) => {
    await needs(page, site);
    const { said, tabs } = await openList(page, tool, { site, pages: { made01: { moved: true }, made03: { status: "login" } } });
    for (const [game, words] of [
      [GAMES[0], `${site.name}: this game starts from another position. ${site.name} reviews only games from the standard start.`],
      [GAMES[2], `${site.name}: ${site.login} Then click ${again} again.`],
    ] as const) {
      const tab = await press(page, game, site), own = boxes(tab);
      if (tool === "userscript") await expect(tab.getByRole("status").filter({ visible: true })).toHaveText(words);
      else await expect.poll(() => own).toEqual([words]);
      expect(tab.url(), "the tab stays on the game's page").toBe(`${site.page}game/${game.id}`);
      if (tool === "userscript") await expect(tab.getByRole("button", { name: openLabel(site) }), "the usual button").toBeVisible();
    }
    expect(said, "nothing on the list").toEqual([]);
    expect(tabs).toHaveLength(2);
  });

  test(`${site.name}'s ${tool}: a game's page that has no move at first: the new tab waits for the game's moves`, async ({ page }) => {
    await needs(page, site);
    const { said } = await openList(page, tool, { site, pages: { made01: { bare: true, late: 1500 } } });
    const tab = await press(page, GAMES[0], site), own = boxes(tab);
    await showsGame(tab, GAMES[0], site);
    expect([...said, ...own], "no message that the game has no moves").toEqual([]);
  });

  test(`${site.name}'s ${tool}: a click on a game's own page that has not drawn its replay slider: the import page says nothing of a position on it`, async ({ page }) => {
    await needs(page, site);
    const run = await toolCode(page, site, tool, JAM_ORIGIN), address = `${site.page}game/${GAMES[0].id}`;
    await servePage(page, JAM, address, gamePage(site, GAMES[0], { late: 0, noSlider: true }));
    await page.goto(address);
    const opened = tool === "bookmarklet" ? page.waitForEvent("popup") : null;
    await page.addScriptTag({ content: run }); // for the bookmarklet, the click
    if (!opened) {
      await page.getByRole("button", { name: openLabel(site) }).click();
      await page.goto((await openedTabs(page))[0]);
    }
    const tab = (await opened) ?? page;
    await showsGame(tab, GAMES[0], site);
    await expect(tab.getByText("The Analysis board shows the position after the last move of the game.")).toBeVisible({ timeout: 60_000 });
  });

  test(`${site.name}'s ${tool}: it sends nothing to strategyjam.org and reads nothing of the login, on the list and in the new tab`, async ({ page }) => {
    await needs(page, site);
    // The game's page itself reads one key, which shows that the notes work in the new tab.
    const reads = await watchLogin(page, JAM_ORIGIN);
    const { asked } = await openList(page, tool, { site, pages: { made01: { code: 'sessionStorage.getItem("a key of the page");' } } }), tab = await press(page, GAMES[0], site);
    await showsGame(tab, GAMES[0], site);
    await page.waitForTimeout(1200); // two looks of the tools' timers more
    const game = `${site.page}game/${GAMES[0].id}`;
    expect(asked.filter(url => JAM.test(url)), "the list, and the game's page as after a click on its row").toEqual([site.page, game]);
    // The userscript's own key, which names a game of this tab that waits for a reload
    const key = `${site.id}:review-after-load`, path = new URL(site.page).pathname;
    expect([...new Set(reads)].sort()).toEqual([
      ...(tool === "userscript" ? [`${path} ${key}`] : []), `${path}game/${GAMES[0].id} a key of the page`,
      ...(tool === "userscript" ? [`${path}game/${GAMES[0].id} ${key}`] : [])]);
  });

  test(`${site.name}'s ${tool}: at 390 and 1,100 pixels, each game with a move has one button with the site's picture, at its row's right end`, async ({ page }) => {
    await needs(page, site);
    await openList(page, tool, { site });
    await expect.poll(() => firstRows(page)).toEqual(wantedRows(GAMES, site));
    await expect(hosts(page, site)).toHaveCount(49);
    const shapes = site.picture.map(([tag, own]) => [tag, Object.fromEntries(Object.entries(own).map(([k, v]) => [k, String(v)]))]);
    for (const width of [390, 1100]) {
      await page.setViewportSize({ width, height: 800 });
      // The tool places the buttons at the resize, before the next frame is drawn.
      await page.evaluate(() => new Promise(drawn => requestAnimationFrame(() => requestAnimationFrame(drawn))));
      const places = await hosts(page, site).evaluateAll(all => all.map(host => {
        const button = host.shadowRoot!.querySelector("button")!, svg = button.querySelector("svg")!, li = host.parentElement!.getBoundingClientRect();
        const b = button.getBoundingClientRect(), drawn = svg.getBoundingClientRect();
        return { size: [b.width, b.height], right: Math.round(li.right - b.right), inside: b.top >= li.top - 1 && b.bottom <= li.bottom + 2,
                 drawn: drawn.width > 20 && drawn.left >= b.left && drawn.right <= b.right && drawn.top >= b.top && drawn.bottom <= b.bottom,
                 shapes: [...svg.children].map(e => [e.localName, Object.fromEntries([...e.attributes].map(a => [a.name, a.value]))]) };
      }));
      for (const place of places) expect(place, `${width} pixels`).toEqual({ size: [44, 44], right: 0, inside: true, drawn: true, shapes });
    }
  });
}

for (const tool of TOOLS) {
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
    await expect.poll(() => rows(page)).toEqual(wantedRows(all.slice(0, 50)));
    await start(); // a second run adds none
    await page.getByRole("button", { name: "Show more" }).click();
    await expect.poll(() => rows(page), "50 more").toEqual(wantedRows(all.slice(0, 100)));
    await page.getByRole("combobox").selectOption("draw");
    const draws = all.filter(g => g.verb === "drew with");
    await expect.poll(() => rows(page), "the draws").toEqual(wantedRows(draws));
    await page.getByPlaceholder("Player").fill("alder");
    await page.getByPlaceholder("Player").press("Enter");
    await expect.poll(() => rows(page), "one player's draws").toEqual(wantedRows(draws.filter(g => `${g.first} ${g.second}`.includes("alder"))));
    expect(page.url()).toBe(`${LIST}?result=draw&player=alder`);
    await page.getByPlaceholder("Player").fill("nobody");
    await page.getByPlaceholder("Player").press("Enter");
    await expect.poll(() => rows(page), "no game").toEqual([]);
    await page.getByRole("link", { name: "Players" }).click();
    await expect(page.getByRole("heading", { name: "Players" })).toBeVisible();
    await expect(hosts(page)).toHaveCount(0);
    await page.getByRole("link", { name: "History" }).click();
    await expect.poll(() => rows(page), "the list again, from its start").toEqual(wantedRows(all.slice(0, 50)));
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

}

// A browser keeps `:hover` on a tapped button until the next tap elsewhere, and the list stays while the game opens in a
// new tab. The looks of a mouse and of the keyboard's focus are in history-buttons.spec.ts.
test.describe("on a touch screen", () => {
  test.use(PHONE);
  test("a game's button keeps its usual border after a tap", async ({ page }) => {
    const { tabs } = await openList(page, "userscript");
    const button = buttonOf(page, GAMES[0]);
    // One look at all: with two, a hover that ends between them would pass a button that had the white border.
    const look = () => button.evaluate(b => {
      const picture = getComputedStyle(b.querySelector("span")!);
      return { hovered: b.matches(":hover"), border: picture.borderTopColor, ring: picture.boxShadow, outline: getComputedStyle(b).outlineStyle };
    });
    const usual = await look();
    expect(usual).toMatchObject({ hovered: false, ring: "none", outline: "none" });
    await touchOn(page, button, TAP_MS);
    await expect.poll(() => tabs.length, "the tap opens the game's tab").toBe(1);
    await page.bringToFront(); // the player comes back to the list
    await expect.poll(look, "the tapped button").toEqual({ ...usual, hovered: true });
  });
});

for (const site of SITES) {
  test(`${site.name}'s userscript: outside the list it shows nothing on the page, and Tampermonkey's menu keeps its entry`, async ({ page }) => {
    await needs(page, site);
    await openList(page, "userscript", { site, address: site.page });
    await expect(page.getByRole("heading", { name: "Chat" })).toBeVisible();
    await page.waitForTimeout(1200); // two looks of the tool's timer
    await expect(hosts(page, site)).toHaveCount(0);
    await expect(page.getByRole("button", { name: openLabel(site) })).toHaveCount(0);
    expect(await menuNames(page)).toEqual([openLabel(site)]);
    await page.getByRole("link", { name: "History" }).click(); // the same document
    await expect(buttonOf(page, GAMES[0], site)).toBeVisible();
    await expect(page.getByRole("button", { name: openLabel(site) }), "the button for a game's page").toHaveCount(0);
  });

  test(`${site.name}'s userscript: on the sandbox, which has the round button's row too, the page stays as it is`, async ({ page }) => {
    await needs(page, site);
    const script = await toolCode(page, site, "userscript", JAM_ORIGIN);
    await servePage(page, JAM, `${site.page}sandbox`, site.html);
    await page.goto(`${site.page}sandbox`);
    const row = () => page.locator(site.row).evaluate(el => [el.children.length, el.getBoundingClientRect().height]);
    const before = await row();
    await page.addScriptTag({ content: script });
    await expect(page.locator(site.round)).toHaveCount(2); // the notes and the button, in the page's body
    await page.waitForTimeout(600); // a look of the script's timer
    expect(await row()).toEqual(before);
    await expect(page.getByRole("button", { name: openLabel(site) })).toHaveCount(0);
  });
}

for (const site of SITES)
  test(`a player with both sites' userscripts sees ${site.name}'s button alone beside each game of ${site.page}`, async ({ page }) => {
    await needs(page, ...SITES);
    const scripts = [];
    for (const own of SITES) scripts.push({ own, run: await toolCode(page, own, "userscript", JAM_ORIGIN) });
    // Tampermonkey runs the one script whose header names this page.
    const runs = scripts.filter(({ run }) => [...run.matchAll(/^\/\/ @match +(.*)\*$/gm)].some(([, start]) => site.list.startsWith(start)));
    expect(runs.map(({ own }) => own.name)).toEqual([site.name]);
    await servePage(page, JAM, site.page, listHtml);
    await page.goto(site.list);
    await page.addScriptTag({ content: runs[0].run });
    await expect.poll(() => firstRows(page)).toEqual(wantedRows(GAMES, site));
    // The other script adds nothing here, also when it runs.
    const other = scripts.find(({ own }) => own !== site)!;
    await page.addScriptTag({ content: other.run });
    await expect(page.locator(other.own.round), "it runs: its notes and its round button").toHaveCount(2);
    await page.waitForTimeout(1200); // two looks of the scripts' timers
    expect(await firstRows(page)).toEqual(wantedRows(GAMES, site));
    await expect(page.locator(other.own.beside)).toHaveCount(0);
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

// The live test's code (scripts/jam-live-test.mjs), which a coordinator pastes into the real page: here on the stand-ins,
// whose account is made up.
for (const site of SITES) {
  const account = "account_test";
  // The text that the command line prints: the browser's tool needs its `await`, and page.evaluate a function around it.
  const code = () => {
    const printed = execFileSync(process.execPath, [fileURLToPath(new URL("../scripts/jam-live-test.mjs", import.meta.url)),
      "--preview", site.base(), "--site", site.id, "--account", account], { encoding: "utf8" });
    expect(printed).toMatch(/^await \(async function /);
    return `(async () => ${printed.trim()})()`;
  };
  const signIn = (page: Page, name: string) => page.context().route(`${JAM_ORIGIN}/api/me`, route => route.fulfill({ json: { name } }));

  test(`the live test's code for ${site.name}: a good list, a fault of each kind, and one click`, async ({ page }) => {
    await needs(page, site);
    const { asked, base, said, tabs } = await openList(page, "bookmarklet", { site, idle: true });
    await signIn(page, account);
    asked.length = 0;
    // The rows come late, as on the real page.
    const left = await page.evaluate(() => {
      const lists = new Set([...document.querySelectorAll("li.game-row")].map(li => li.parentElement!));
      const late = [...lists].map(list => [list, [...list.childNodes]] as const);
      for (const list of lists) list.replaceChildren();
      setTimeout(() => { for (const [list, own] of late) list.append(...own); }, 1000);
      return document.querySelectorAll("li.game-row").length;
    });
    expect(left).toBe(0);
    const answer = JSON.parse(await page.evaluate(code()));
    const good = { rows: 50, buttons: 49, twice: [], outside: [], off: expect.any(Number), grown: 0, wrongNames: [], without: [{ row: 4, moves: 0 }] };
    expect(answer).toMatchObject({ first: good, scrolled: good, more: { ...good, rows: 100, buttons: 99 }, said: [], errors: [] });
    for (const { off } of [answer.first, answer.scrolled, answer.more]) expect(off).toBeLessThanOrEqual(1);
    expect(asked, "the code's requests").toEqual([`${JAM_ORIGIN}/api/me`, new URL("/bookmarklet.js?bookmark=1", base).href]);

    // Each fault, put into the page by hand and taken out again before the bookmarklet's next look
    const faults = await page.evaluate(tag => {
      const { toolTest } = window as unknown as { toolTest: () => string };
      const li = document.querySelectorAll("li.game-row")[2] as HTMLElement, host = li.querySelector(tag) as HTMLElement;
      const button = host.shadowRoot!.querySelector("button")!, name = button.getAttribute("aria-label")!;
      const now = () => JSON.parse(toolTest()).now;
      host.style.translate = "0 60px";
      const outside = now();
      host.style.translate = "";
      const second = document.createElement(tag);
      second.attachShadow({ mode: "open" }).append(button.cloneNode(true));
      host.after(second);
      const twice = now();
      second.remove();
      button.setAttribute("aria-label", `${name}x`);
      const wrongNames = now();
      button.setAttribute("aria-label", name);
      li.style.height = `${li.getBoundingClientRect().height + 9}px`;
      const grown = now();
      li.style.height = "";
      return { outside, twice, wrongNames, grown };
    }, site.beside);
    expect(faults.outside.outside).toEqual([3]);
    expect(faults.outside.off).toBeGreaterThan(50);
    expect(faults.twice.twice).toEqual([3]);
    expect(faults.wrongNames.wrongNames).toMatchObject([{ row: 3 }]);
    expect(faults.grown.grown).toBe(9);

    // The click that it names opens the game, and a later one, or one on the site's own link, opens nothing.
    const [{ row, at, says }] = answer.press;
    expect(row).toBe(1);
    const opened = page.waitForEvent("popup");
    await page.mouse.click(at[0], at[1]);
    const tab = await opened;
    await showsGame(tab, GAMES[0], site);
    await expect(tab.getByText(says)).toBeVisible();
    await page.mouse.click(at[0], at[1]);
    await page.locator("a.game-pick").first().click();
    expect(JSON.parse(await page.evaluate("toolTest()")).clicks).toEqual([
      { row: 1, on: "our button", opens: true }, { row: 1, on: "our button", opens: false }, { row: 1, on: expect.any(String), opens: false },
    ]);
    expect(page.url()).toBe(site.list);
    expect(tabs).toHaveLength(1);
    expect(said).toEqual([]);
  });

  test(`the live test's code for ${site.name}: another account stops it, and a game's own page goes to the import page`, async ({ page }) => {
    await needs(page, site);
    const { asked, base } = await openList(page, "bookmarklet", { site, idle: true });
    await signIn(page, "another_test");
    asked.length = 0;
    await expect(page.evaluate(code())).rejects.toThrow("this is not the test account: the test did nothing");
    await expect(hosts(page, site)).toHaveCount(0);
    expect(asked).toEqual([`${JAM_ORIGIN}/api/me`]);

    await signIn(page, account);
    await page.goto(`${site.page}game/${GAMES[0].id}`);
    const opened = page.waitForEvent("popup");
    expect(JSON.parse(await page.evaluate(code()))).toEqual({ page: "game", slider: [3, 9] });
    const tab = await opened;
    await expect(tab.getByRole("heading", { name: "A game from strategyjam.org" })).toBeVisible();
    expect(new URL(tab.url()).origin).toBe(new URL(base).origin);
    await expect(tab.getByText(site === HEDGE_SCHOOL ? "the position that you saw on strategyjam.org"
      : "The game's page showed the position after move 3.")).toBeVisible();
  });
}
