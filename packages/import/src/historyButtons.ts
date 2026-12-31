// The buttons in a game site's history list (design 11, "Buttons in the history lists"): a button with the site's
// picture beside each game that the site's page code finds in the list (pageCode.ts, `rows`). One click on it brings
// that game to the import page, in both tools:
// 1. the site's own page loads the game, as after the player's click. Our code sends no request to the game's site and
//    reads nothing from the player's login. A row says how its site opens a game (HistoryRow):
//    - `press`: our button presses the site's own row, and the game shows in the list's document (meaf.us);
//    - `url`: our button opens the game's page in a new tab, and the list stays (strategyjam.org);
//    - `fetch`: no page of the site loads. Our button opens the import page in a new tab with the game's id, and that
//      page fetches the game (playtak.com, whose games are public). Steps 2 and 3 are not for such a row;
// 2. the code waits until the page holds that very game, by its id, with its moves (waitForGame, with `read` as on a
//    click of the tool). In a new tab, the list's page starts it there once the game's page has loaded. It runs on that
//    page's own timers, so the wait no longer needs the list;
// 3. the tool opens the import page, with no position: the board opens at the game's end. After a press, it opens it as
//    it does today (`open`). A new tab goes there itself, so one click opens one tab.
// No mark tells the game's page to go on: only the page that opened the tab can start the wait there. When it has no
// hold on the tab (a Cross-Origin-Opener-Policy of the game's page), or when the player closes the list before the
// game's page has loaded, the tab stays on the game's page, with the tool's usual button.
// The userscript (userscript.ts) starts the watch of the list on each page that it runs on, the bookmarklet
// (bookmarklet.ts) at a click on a page that shows a list. The watch follows the page's changes until the player leaves
// the page: a new row gets a button, and the button of a row that is gone goes.
//
// The site's page stays as it is, but for the buttons and the room that they take. A button is a sibling after its row,
// and takes no room in the page's flow: no row is moved or wrapped, as React would lose it. It covers no text of the
// row:
// - It stands at the row's right end, over room that a padding of the row keeps free. The names of a row that has too
//   little room then wrap, as the site wraps them.
// - A site that cuts long names instead names the part of the row under them (`under`, pageCode.ts). In a narrow window
//   the button then stands there, and the names keep their room.
// - When a text of the row does not wrap enough, and would reach under the button or make the row wider, the button
//   stands under the texts at the right end, and the row grows for it. A text that the site cuts counts as far as it
//   shows.
// In a table (`inside`), the row is a cell, and the button its last child, over room at the cell's right end. The column
// grows by that room, and no line of the table gets higher.
// The tools of two sites on one list give a row a button each, side by side. The tool whose button is the first after
// the row keeps the room for both. No tool insists on the place right after the row: two that do would move their
// buttons past each other without end, and the page would stop. In a cell, two would cover each other: only one site of
// ours reads such a list.
//
// The place is taken when the row, the window or the page's elements change, and twice a second. In a cell it is one
// rule of CSS, for each size and scroll. Else it has two forms:
// - An offset from the box that holds both the row and the button (`offsetLeft`, `offsetTop`). It rests on this: no box
//   that scrolls by itself is between the row and that box, as the button would then stay behind while the row scrolls.
//   meaf.us's list has none.
// - For a row in a flex box of its own (`flow`), an offset from the button's own place in that box, where it has no
//   size. The box moves the two together, in a list that scrolls by itself too (strategyjam.org's).
// The page can show the list larger or smaller than it lays it out (a transform, as in a view that grows as it comes,
// or a CSS zoom). A measurement on the screen has that scale, and a length that we set does not: scaleOf gives it.
//
// When the page code finds no row, nothing is drawn. An error in this code ends the watch and takes away what it added.
import type { BookmarkletSite } from "./bookmarklet.ts";
import type { AnyPageCode, Found, HistoryRow, OpenGame, PageCode, RowLink } from "./pageCode.ts";
import type { Tool } from "./importHash.ts";
import { gameOpener, lateText, pageCodeText, WAIT_MS } from "./pageCode.ts";

/** What the list's code takes of the site, as data: its name, which starts each message, `tag`, the name of the
 *  elements that hold the buttons, `label`, the tools' own name, which is the button's title, its picture, what the
 *  player clicks on the game's page, as the messages name it (`click`), how long the wait for the moves is, and its
 *  message (`late`). */
export interface HistoryData {
  name: string; tag: string; label: string; icon: string; click: string; waitMs: number; late: string;
}

/** How a tool talks to the player: how it shows a message, and what it shows while it waits for a game's moves:
 *  `waiting` gives the function that takes it away, which runs when the wait ends, before the game opens or a message
 *  shows. */
export interface Talk { tell(text: string): void; waiting(): () => void }

/** What waits for a game (waitForGame): a tool's name, the site's address, how it opens a game on the import page, and
 *  how it talks. */
export interface GameTool extends Talk { tool: Tool; origin: string; open: OpenGame }

/** The tool that runs the list's code, with what it needs for a game in a new tab: its version (`v`, importHash.ts),
 *  and how it talks there, as the source of a Talk that uses nothing of the list's page. */
export interface HistoryTool extends GameTool { v: string; talk: string }

/** The list's part of a tool's script, or null for a site whose page code finds no rows. `run` is historyButtons, with
 *  the functions that it gets. */
export type HistoryPart = { data: HistoryData; run(d: HistoryData, page: AnyPageCode, by: HistoryTool): boolean } | null;

/** Waits until this page holds the game of this id with its moves, and opens it. The wait ends with a message when the
 *  time is over or when the page says that the game will not come, and with none when the player goes on: `where` gives
 *  the part of the page's address that stays while the game shows. Gives the function that stops the wait.
 *  Self-contained: it runs in the list's page after a press, and in the game's own page in a new tab. */
export function waitForGame(d: HistoryData, page: AnyPageCode, by: GameTool, id: string, where: () => string): () => void {
  const here = where(), until = Date.now() + d.waitMs, end = by.waiting();
  const wait = setInterval(() => {
    let now: Found | null = null;
    const left = where() !== here; // on to another view or game
    try { if (!left) now = page.read(page, by.tool, d.click, by.origin); } catch { /* as a page with no game */ }
    const come = now && !("say" in now) && !now.empty && now.id === id ? now : null;
    const last = now && "say" in now && now.last ? now.say : "";
    if (!left && !come && !last && Date.now() <= until) return;
    clearInterval(wait);
    end();
    if (come) by.open(come.record, ""); else if (!left) by.tell(last || d.late);
  }, 250);
  return () => clearInterval(wait);
}

/** Starts the wait in a game's new tab, where the tab's own `eval` runs it (openTab). The tab itself then goes to the
 *  import page. Self-contained: it gets data, a page code, and the functions that it needs. */
export function waitInTab([d, tool, origin, v, id]: [d: HistoryData, tool: Tool, origin: string, v: string, id: string],
                          page: AnyPageCode, talk: Talk, opener: typeof gameOpener, waitFor: typeof waitForGame) {
  const open = opener(d.name, tool, origin, v, talk.tell, url => location.assign(url));
  waitFor(d, page, { ...talk, tool, origin, open }, id, () => location.pathname);
}

/** Starts the buttons, once for each page and site: a second start, by a second click or by the other tool, adds
 *  nothing. Gives whether the page shows a row for a button. On a page with none, the bookmarklet's click starts
 *  nothing: it is a click for the game on screen. Self-contained: the tools carry its source, and that of the functions
 *  it gets, which a game's new tab gets too. A button's hover is only for a device that hovers: a browser keeps
 *  `:hover` on a tapped button until the next tap elsewhere. */
export function historyButtons(d: HistoryData, page: AnyPageCode, by: HistoryTool, waitFor: typeof waitForGame,
                               inTab: typeof waitInTab, opener: typeof gameOpener, textOf: typeof pageCodeText): boolean {
  const SIZE = 44; // the area that takes the click, for a finger (WCAG 2.5.5)
  const TIGHT = 40; // its height that must be free of texts under names that are cut: the picture's 36, and 2 around it
  const EDGE = 6; // between the button and the row's right edge, where the row's own padding has it
  const NARROW = 600; // a window under this width is narrow, for a site that cuts long names
  const FLOATS = "all: initial; position: absolute; z-index: 1"; // a button's element, out of the page's flow
  // In a table's cell. No z-index: a button in a cell with no layer of its own scrolls under the table's fixed head.
  const INSIDE = `all: initial; position: absolute; right: ${EDGE}px; top: calc(50% - ${SIZE / 2}px)`;
  const FLOWS = "all: initial; position: relative; z-index: 1; display: block; flex: none; align-self: flex-start; width: 0; height: 0";

  /** A row's button. `undo` takes our room away. `right` and `from` give the place: the button's left edge from the
   *  row's right edge, and where its room starts in the row's height. `state` is what the two rest on (stateOf). `x`
   *  and `y` are the offset of a button in a flex box (`flow`). */
  interface Made {
    found: HistoryRow; host: HTMLElement; button: HTMLButtonElement; undo: (() => void)[];
    right: number; from: number; state: string; css: string; x: number; y: number;
  }
  const made = new Map<HTMLElement, Made>(); // by the row
  let stop = () => {}; // ends the wait in this page. One at a time: a new press ends the one before

  /** Opens an address in a new tab. When the browser blocks it, says so and gives null. */
  const newTab = (url: string) => {
    const tab = window.open(url, "_blank");
    if (tab && !tab.closed) return tab;
    by.tell(`${d.name}: the browser blocked the new tab. Allow pop-ups for ${location.hostname}. Then click the button again.`);
    return null;
  };
  /** Opens the game's page in a new tab, and starts the wait there once that page has loaded (waitInTab). The wait is
   *  made from its text by the tab's own `eval`, so that it is the tab's: a function of this page would end with it.
   *  Each tab has its own wait. The browser may run a hidden page's timers once a second. */
  const openTab = ({ url, id }: RowLink) => {
    const tab = newTab(url) as (Window & { eval(code: string): void }) | null;
    if (!tab) return;
    const { origin, pathname } = new URL(url), until = Date.now() + d.waitMs;
    const load = setInterval(() => {
      try {
        // `closed` also says that this page lost its hold on the tab. On another site, the tab refuses the next line.
        const come = !tab.closed && tab.location.origin === origin && tab.location.pathname === pathname
          && tab.document.readyState !== "loading";
        if (!come && !tab.closed && Date.now() <= until) return;
        clearInterval(load);
        if (!come) return;
        const own = JSON.stringify([d, by.tool, by.origin, by.v, id]);
        tab.eval(`(${inTab})(${own}, ${textOf(page)}, ${by.talk}, ${opener}, ${waitFor})`);
      } catch { clearInterval(load); } // the tab stays on the page that it shows, with the tool's usual button
    }, 250);
  };
  const press = (m: Made) => {
    // The page can give a row another game with no new element (a text, an address). The watch does not see that before
    // its next look, half a second later at most, so a press looks first: it opens the game that the row shows.
    keep();
    if (made.get(m.found.row) !== m) return; // the row has no game with moves now
    const { found } = m;
    if ("url" in found) { openTab(found); return; }
    if ("fetch" in found) {
      newTab(by.origin + "/import#" + new URLSearchParams({ tool: by.tool, v: by.v, site: location.hostname, ...found.fetch }));
      return;
    }
    stop();
    let id = "";
    try { id = found.press(); } catch { /* as a press that opens no game */ }
    if (id) { stop = waitFor(d, page, by, id, () => location.href); return; }
    let now: Found | null = null;
    try { now = page.read(page, by.tool, d.click, by.origin); } catch { /* as a page with no game */ }
    by.tell(now && "say" in now ? now.say : d.late);
  };

  /** The style of a button's element before its place. In a flex box, a margin takes back the box's gap before it. */
  const base = ({ row, flow, inside }: HistoryRow) => (inside ? INSIDE
    : flow ? `${FLOWS}; margin-left: ${-(parseFloat(getComputedStyle(row.parentElement!).columnGap) || 0)}px` : FLOATS);
  const make = (found: HistoryRow): Made => {
    const host = document.createElement(d.tag);
    host.style.cssText = base(found); // from the start: in the page's flow, it would move the rows that are then measured
    host.attachShadow({ mode: "open" }).innerHTML = `<style>
      button { display: grid; place-items: center; width: ${SIZE}px; height: ${SIZE}px; padding: 0; border: 0; background: none;
               cursor: pointer; }
      span { display: grid; place-items: center; box-sizing: border-box; width: 36px; height: 36px; border: 2px solid #ffffff55;
             border-radius: 50%; background: #0b0c0e; }
      span svg { width: 73%; height: 73%; }
      button:focus-visible span { border-color: #fff; }
      @media (hover: hover) { button:hover span { border-color: #fff; box-shadow: 0 0 0 2px #0b0c0e; } }
      button:focus-visible { outline: 2px solid #fff; outline-offset: -1px; border-radius: 50%; box-shadow: 0 0 0 4px #0b0c0e; }
    </style><button type="button"><span>${d.icon}</span></button>`;
    const button = host.shadowRoot!.querySelector("button")!;
    const m: Made = { found, host, button, undo: [], right: 0, from: 0, state: "", css: "", x: 0, y: 0 };
    button.title = d.label;
    button.addEventListener("click", event => {
      if (m.found.inside) event.stopPropagation(); // the button is in the page's row, which takes each click as its own
      press(m);
    });
    return m;
  };
  /** The tools' buttons of a row, in their order: ours, and another site's. Each is after the row, before the next. The
   *  tools know each other by the end of the elements' name, "-history" (historyText). */
  const beside = (row: HTMLElement) => {
    const hosts: Element[] = [];
    for (let el = row.nextElementSibling; el && el.localName !== row.localName; el = el.nextElementSibling)
      if (el.localName.endsWith("-history")) hosts.push(el);
    return hosts;
  };

  /** Ends the page's own transition of a padding that we changed (`transition: all`): a measurement needs its end. */
  const settle = (el: HTMLElement) => {
    for (const a of el.getAnimations()) if (a instanceof CSSTransition && a.transitionProperty.startsWith("padding")) a.finish();
  };
  const pad = (m: Made, el: HTMLElement, side: "padding-right" | "padding-bottom", extra: number) => {
    const { style } = el, all = style.cssText, own = style.getPropertyValue(side), priority = style.getPropertyPriority(side);
    style.setProperty(side, `${parseFloat(getComputedStyle(el).getPropertyValue(side)) + extra}px`, "important");
    const ours = style.cssText;
    settle(el);
    // The element's own style comes back as it was. Where the page changed it meanwhile, our one padding goes.
    m.undo.push(() => {
      if (style.cssText === ours) style.cssText = all; else style.setProperty(side, own, priority);
      settle(el);
    });
  };
  const unfit = (m: Made) => { for (const undo of m.undo.splice(0).reverse()) undo(); };
  /** Where a text's part that shows ends, on the right: a box around it in the row can cut it. */
  const shownTo = (row: HTMLElement, text: Node, right: number) => {
    for (let el = text.parentElement; el && el !== row; el = el.parentElement)
      if (getComputedStyle(el).overflowX !== "visible") right = Math.min(right, el.getBoundingClientRect().right);
    return right;
  };
  /** The row's size on the screen for one pixel of its layout. In hundredths, as the layout's own size is in whole
   *  pixels: a row of 500.4 pixels has no scale. */
  const scaleOf = (row: HTMLElement) => Math.round((100 * row.getBoundingClientRect().width) / row.offsetWidth) / 100 || 1;
  /** Where the row's texts end, from its top, in the strip of this width at its right end: 0 with none there. Each line
   *  of a text counts for itself, as far as it shows. A text that ends at the strip can be a part of a pixel in it, in
   *  a row with a scale: up to half a pixel is not in it. */
  const textsEnd = (row: HTMLElement, strip: number) => {
    const { top, right } = row.getBoundingClientRect(), walk = document.createTreeWalker(row, 4); // 4: the texts alone
    const scale = scaleOf(row), from = right - strip * scale + 0.5;
    let end = 0;
    while (walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const box of range.getClientRects())
        if (box.width && box.right > from && shownTo(row, walk.currentNode, box.right) > from)
          end = Math.max(end, (box.bottom - top) / scale);
    }
    return end;
  };
  /** The height that a button can use, from the row's top: the row's own, and in a flex box also the box's part under
   *  it, without the box's border. */
  const heightOf = ({ row, flow }: HistoryRow) => {
    const { top, height } = row.getBoundingClientRect(), box = row.parentElement!, scale = scaleOf(row);
    if (!flow) return height / scale;
    const border = parseFloat(getComputedStyle(box).borderBottomWidth) || 0;
    return Math.max(height / scale, (box.getBoundingClientRect().bottom - top) / scale - border);
  };
  const isNarrow = (m: Made) => !!m.found.under && innerWidth < NARROW;
  /** What the room and the place depend on: a change of it calls for a new fit. */
  const stateOf = (m: Made) => {
    const { row, players, inside } = m.found;
    // In a cell, only our room. The width is the column's, which each cell of it changes.
    if (inside) return `in ${row.style.cssText}`;
    const hosts = beside(row);
    return [isNarrow(m), row.offsetWidth, row.offsetHeight, hosts.length, hosts.indexOf(m.host), row.style.cssText, ...players].join(" ");
  };
  /** Keeps room free for the row's buttons, when ours is the first of them, and notes our place in it. */
  const fit = (m: Made) => {
    if (m.found.inside) {
      pad(m, m.found.row, "padding-right", SIZE + EDGE - parseFloat(getComputedStyle(m.found.row).getPropertyValue("padding-right")));
      m.state = stateOf(m);
      return;
    }
    const { row, under } = m.found, hosts = beside(row), at = hosts.indexOf(m.host), room = SIZE * hosts.length;
    const strip = Math.min(EDGE, parseFloat(getComputedStyle(row).getPropertyValue("padding-right"))) + room;
    if (at === 0) {
      let below = isNarrow(m);
      if (!below) {
        const width = row.offsetWidth;
        pad(m, row, "padding-right", room);
        // A name that does not wrap can widen the row, and the page with it.
        below = row.offsetWidth > width || textsEnd(row, strip) > 0;
        if (below) unfit(m);
      }
      if (below) {
        if (under) pad(m, under, "padding-right", room);
        // A row with height to spare (a `min-height`) gives that up first, and grows by less than its padding: look
        // again.
        for (let again = 0; again < 3; again++) {
          const missing = (under ? TIGHT : SIZE) - (heightOf(m.found) - textsEnd(row, strip));
          if (missing <= 0) break;
          pad(m, row, "padding-bottom", missing);
        }
      }
    }
    m.right = strip - SIZE * at;
    m.from = textsEnd(row, strip);
    m.state = stateOf(m);
  };
  /** The button's place over that room, in the middle of its height. */
  const placeOf = (m: Made) => {
    const { found: { row, flow, inside }, right, from } = m;
    if (inside) return INSIDE;
    if (flow) {
      const now = m.host.getBoundingClientRect(), box = row.getBoundingClientRect(), scale = scaleOf(row);
      const height = from ? heightOf(m.found) : box.height / scale; // with no text over it, in the middle of the row
      // How far the button is off. The browser rounds a place, so less than half a pixel is no move.
      const x = (box.right - now.left) / scale - right, y = (box.top - now.top) / scale + (from + height - SIZE) / 2;
      if (Math.abs(x) > 0.5) m.x += x;
      if (Math.abs(y) > 0.5) m.y += y;
      return `${base(m.found)}; left: ${m.x}px; top: ${m.y}px`;
    }
    const left = row.offsetLeft + row.offsetWidth - right;
    const top = row.offsetTop + (from + heightOf(m.found) - SIZE) / 2;
    return `${FLOATS}; left: ${left}px; top: ${top}px`;
  };
  const drop = (row: HTMLElement, m: Made) => { made.delete(row); m.host.remove(); unfit(m); };
  const sweep = () => {
    const found = new Map(page.rows!(page).map(r => [r.row, r]));
    for (const [row, m] of [...made]) if (!found.has(row)) drop(row, m);
    for (const [row, r] of found) {
      let m = made.get(row);
      if (!m) made.set(row, m = make(r));
      m.found = r;
      const words = `${d.label}: ${r.players.join(" vs ")}`; // the page's names, as text alone. A page can reuse a row
      if (m.button.getAttribute("aria-label") !== words) m.button.setAttribute("aria-label", words);
      if (r.inside) {
        if (m.host.parentElement !== row) row.append(m.host);
        continue;
      }
      const hosts = beside(row);
      if (!hosts.includes(m.host)) (hosts.at(-1) ?? row).after(m.host);
    }
    // One row's old room can hold the whole list wide: each row that changed gives its room up before one is measured.
    const all = [...made.values()], changed = all.filter(m => m.state !== stateOf(m));
    changed.forEach(unfit);
    changed.forEach(fit);
    const places = all.map(placeOf); // all are read before one is written: a layout for each row would cost more
    all.forEach((m, i) => { if (m.css !== places[i]) m.host.style.cssText = m.css = places[i]; });
    watch.takeRecords(); // our own changes call for no second look
    return found.size > 0;
  };

  const root = document.documentElement, mark = `data-${d.tag}`;
  let shows = false;
  try { shows = page.rows!(page).length > 0; } catch { return false; }
  if (root.hasAttribute(mark)) return shows; // the watch runs
  if (by.tool === "bookmarklet" && !shows) return false;

  let tick: ReturnType<typeof setInterval> | undefined;
  const keep = () => {
    try { return sweep(); } catch {
      watch.disconnect();
      removeEventListener("resize", keep);
      clearInterval(tick);
      for (const [row, m] of [...made]) drop(row, m);
      root.removeAttribute(mark);
      return false;
    }
  };
  const watch = new MutationObserver(keep);
  root.setAttribute(mark, "");
  watch.observe(document.body, { childList: true, subtree: true });
  addEventListener("resize", keep);
  tick = setInterval(keep, 500); // a row can move with no change of the page's elements (a font that loads)
  return keep();
}

/** The list's part of a tool's script, as text (HistoryPart). `click` is what the player clicks on the game's page. */
export function historyText<P extends PageCode<P>>(site: BookmarkletSite<P>, click: string): string {
  if (!site.page.rows) return "null";
  const data: HistoryData = { name: site.name, tag: `${site.id}-history`, label: site.toolName, icon: site.icon(36), click, waitMs: WAIT_MS,
                              late: lateText(site.name, click) };
  return `{ data: ${JSON.stringify(data)}, `
    + `run: (d, page, by) => (${historyButtons})(d, page, by, ${waitForGame}, ${waitInTab}, ${gameOpener}, ${pageCodeText}) }`;
}
