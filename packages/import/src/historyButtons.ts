// The buttons in a game site's history list (design 11, "Buttons in the history lists"): a button with the site's
// picture beside each game that the site's page code finds in the list (pageCode.ts, `rows`). One click on it brings
// that game to the import page, in both tools:
// 1. the button presses the site's own row, so that the site's own page loads the game, as after the player's click. Our
//    code sends no request to the game's site and reads nothing from the player's login;
// 2. the code waits until the page holds that very game, by its id, with its moves (`read`, as on a click of the tool);
// 3. the tool opens the import page as it does today (`open`), with no position: the board opens at the game's end.
// The userscript (userscript.ts) starts the watch of the list on each page that it runs on, the bookmarklet
// (bookmarklet.ts) at a click on a page that shows a list. The watch follows the page's changes until the player leaves
// the page: a new row gets a button, and the button of a row that is gone goes.
//
// The site's page stays as it is, but for the buttons and the room that they take. A button is a sibling right after
// its row, out of the page's flow: no row is moved or wrapped, as React would lose it. It covers no text of the row:
// - It stands at the row's right end, over room that a padding of the row keeps free. The names of a row that has too
//   little room then wrap, as the site wraps them.
// - A site that cuts long names instead names the part of the row under them (`under`, pageCode.ts). In a narrow window
//   the button then stands there, and the names keep their room.
// - When a text of the row does not wrap enough, and would reach under the button or make the row wider, the button
//   stands under the texts at the right end, and the row grows for it.
//
// The place is an offset from the box that holds both the row and the button (`offsetLeft`, `offsetTop`), taken when the
// row, the window or the page's elements change, and twice a second. It rests on this: no box that scrolls by itself is
// between the row and that box, as the button would then stay behind while the row scrolls. meaf.us's list has none. A
// site whose list scrolls in a box of its own needs a look first (strategyjam.org's does).
//
// When the page code finds no row, nothing is drawn. An error in this code ends the watch and takes away what it added.
import type { AnyPageCode, Found, HistoryRow, PageCode } from "./pageCode.ts";
import type { Tool } from "./importHash.ts";
import { lateText, WAIT_MS } from "./pageCode.ts";

/** What the list's code takes of the site, as data: `tag`, the name of the elements that hold the buttons, `label`, the
 *  tools' own name, which is the button's title, its picture, what the player clicks on the game's page, as the messages
 *  name it (`click`), how long the wait for the moves is, and its message (`late`). */
export interface HistoryData { tag: string; label: string; icon: string; click: string; waitMs: number; late: string }

/** The tool that runs the list's code: its name, the site's address, how it opens a game on the import page, how it
 *  shows a message, and what it does when a wait starts. */
export interface HistoryTool {
  tool: Tool; origin: string;
  open(record: () => string, at: string): void;
  tell(text: string): void;
  waiting(): void;
}

/** The list's part of a tool's script, or null for a site whose page code finds no rows. */
export type HistoryPart = { data: HistoryData; run: typeof historyButtons } | null;

/** Starts the buttons, once for each page and site: a second start, by a second click or by the other tool, adds
 *  nothing. Gives whether the page shows a row for a button. On a page with none, the bookmarklet's click starts
 *  nothing: it is a click for the game on screen. Self-contained: the tools carry its source. */
export function historyButtons(d: HistoryData, page: AnyPageCode, by: HistoryTool): boolean {
  const SIZE = 44; // the area that takes the click, for a finger (WCAG 2.5.5)
  const EDGE = 6; // between the button and the row's right edge, where the row's own padding has it
  const NARROW = 600; // a window under this width is narrow, for a site that cuts long names

  interface Made { found: HistoryRow; host: HTMLElement; undo: (() => void)[]; from: number; edge: number; size: string; css: string }
  const made = new Map<HTMLElement, Made>(); // by the row
  let wait: ReturnType<typeof setInterval> | undefined; // one at a time: a new press ends the one before

  const read = (): Found | null => {
    try { return page.read(page, by.tool, d.click, by.origin); } catch { return null; }
  };
  const press = (found: HistoryRow) => {
    clearInterval(wait);
    let id = "";
    try { id = found.press(); } catch { /* as a press that opens no game */ }
    if (!id) {
      const now = read();
      by.tell(now && "say" in now ? now.say : d.late);
      return;
    }
    const here = location.href, until = Date.now() + d.waitMs;
    by.waiting();
    wait = setInterval(() => {
      const now = read(), left = location.href !== here; // the player went on to another view or game
      const come = !!now && !("say" in now) && now.id === id;
      if (!left && !come && Date.now() <= until) return;
      clearInterval(wait);
      if (left) return;
      if (come) by.open(now.record, ""); else by.tell(d.late);
    }, 250);
  };

  const make = (found: HistoryRow): Made => {
    const host = document.createElement(d.tag);
    const m: Made = { found, host, undo: [], from: 0, edge: 0, size: "", css: "" };
    host.attachShadow({ mode: "open" }).innerHTML = `<style>
      button { display: grid; place-items: center; width: ${SIZE}px; height: ${SIZE}px; padding: 0; border: 0; background: none;
               cursor: pointer; }
      span { display: grid; place-items: center; box-sizing: border-box; width: 36px; height: 36px; border: 2px solid #ffffff55;
             border-radius: 50%; background: #0b0c0e; }
      span svg { width: 73%; height: 73%; }
      button:hover span, button:focus-visible span { border-color: #fff; }
      button:hover span { box-shadow: 0 0 0 2px #0b0c0e; }
      button:focus-visible { outline: 2px solid #fff; outline-offset: -1px; border-radius: 50%; box-shadow: 0 0 0 4px #0b0c0e; }
    </style><button type="button"><span>${d.icon}</span></button>`;
    const button = host.shadowRoot!.querySelector("button")!;
    button.title = d.label;
    button.setAttribute("aria-label", `${d.label}: ${found.players.join(" vs ")}`); // the page's names, as text alone
    button.addEventListener("click", () => press(m.found));
    return m;
  };
  const pad = (m: Made, el: HTMLElement, side: "padding-right" | "padding-bottom", by: number) => {
    const old = el.style.getPropertyValue(side);
    el.style.setProperty(side, `${parseFloat(getComputedStyle(el).getPropertyValue(side)) + by}px`);
    m.undo.push(() => el.style.setProperty(side, old));
  };
  const unfit = (m: Made) => { for (const undo of m.undo.splice(0).reverse()) undo(); };
  /** The boxes of the row's texts, each line its own, that reach into the button's strip at the row's right end. */
  const inStrip = (m: Made) => {
    const { row } = m.found, left = row.getBoundingClientRect().right - m.edge - SIZE, found: DOMRect[] = [];
    const walk = document.createTreeWalker(row, 4); // 4: the texts alone
    while (walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const box of range.getClientRects()) if (box.width && box.right > left) found.push(box);
    }
    return found;
  };
  /** What the room depends on: a change of it calls for a new fit. */
  const sizeOf = (row: HTMLElement) => `${innerWidth} ${row.offsetWidth} ${row.offsetHeight}`;
  /** Keeps room free for the button, and notes where it starts in the row's height (`from`). */
  const fit = (m: Made) => {
    unfit(m);
    const { row, under } = m.found;
    m.from = 0;
    m.edge = Math.min(EDGE, parseFloat(getComputedStyle(row).getPropertyValue("padding-right")));
    let below = !!under && innerWidth < NARROW;
    if (!below) {
      const width = row.offsetWidth;
      pad(m, row, "padding-right", SIZE);
      below = row.offsetWidth > width || inStrip(m).length > 0; // a name that does not wrap can widen the row, and the page
      if (below) unfit(m);
    }
    if (below) {
      if (under) pad(m, under, "padding-right", SIZE);
      // A row with height to spare (a `min-height`) gives that up first, and grows by less than its padding: so look again.
      for (let again = 0; again < 3; again++) {
        const box = row.getBoundingClientRect();
        m.from = Math.max(box.top, ...inStrip(m).map(text => text.bottom)) - box.top;
        if (box.height - m.from < SIZE) pad(m, row, "padding-bottom", SIZE - (box.height - m.from));
      }
    }
    m.size = sizeOf(row);
  };
  /** Puts the button over that room, in the middle of its height. */
  const stand = (m: Made) => {
    const { row } = m.found, { height } = row.getBoundingClientRect();
    const left = row.offsetLeft + row.offsetWidth - SIZE - m.edge, top = row.offsetTop + (m.from + height - SIZE) / 2;
    const css = `all: initial; position: absolute; z-index: 1; left: ${left}px; top: ${top}px`;
    if (m.css !== css) m.host.style.cssText = m.css = css;
  };
  const drop = (row: HTMLElement, m: Made) => { made.delete(row); m.host.remove(); unfit(m); };
  const sweep = () => {
    const found = new Map(page.rows!(page).map(r => [r.row, r]));
    for (const [row, m] of [...made]) if (!found.has(row)) drop(row, m);
    for (const [row, r] of found) {
      let m = made.get(row);
      if (!m) made.set(row, m = make(r));
      m.found = r;
      if (row.nextElementSibling !== m.host) row.after(m.host);
    }
    // One row's old room can hold the whole list wide: each row that changed gives its room up before one is measured.
    const all = [...made.values()], changed = all.filter(m => m.size !== sizeOf(m.found.row));
    changed.forEach(unfit);
    changed.forEach(fit);
    all.forEach(stand);
    return found.size > 0;
  };

  const root = document.documentElement, mark = `data-${d.tag}`;
  let shows = false;
  try { shows = page.rows!(page).length > 0; } catch { return false; }
  if (root.hasAttribute(mark)) return shows; // the watch runs
  if (by.tool === "bookmarklet" && !shows) return false;

  const watch = new MutationObserver(() => keep()), resize = () => keep();
  let tick: ReturnType<typeof setInterval> | undefined;
  const keep = () => {
    try { return sweep(); } catch {
      watch.disconnect();
      removeEventListener("resize", resize);
      clearInterval(tick);
      for (const [row, m] of [...made]) drop(row, m);
      root.removeAttribute(mark);
      return false;
    }
  };
  root.setAttribute(mark, "");
  watch.observe(document.body, { childList: true, subtree: true });
  addEventListener("resize", resize);
  tick = setInterval(() => keep(), 500); // a row can move with no change of the page's elements (a font that loads)
  return keep();
}

/** The list's part of a tool's script, as text (HistoryPart). `click` is what the player clicks on the game's page. */
export function historyText<P extends PageCode<P>>(site: { id: string; name: string; toolName: string; page: P;
                                                          icon(size: number): string }, click: string): string {
  if (!site.page.rows) return "null";
  const data: HistoryData = { tag: `${site.id}-history`, label: site.toolName, icon: site.icon(36), click, waitMs: WAIT_MS,
                              late: lateText(site.name, click) };
  return `{ data: ${JSON.stringify(data)}, run: ${historyButtons} }`;
}
