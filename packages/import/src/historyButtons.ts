// The buttons in a game site's history list (design 11, "Buttons in the history lists"): a button with the site's
// picture beside each game that the site's page code finds in the list (pageCode.ts, `rows`). One click on it brings
// that game to the import page, in both tools:
// 1. the button presses the site's own row, so that the site's own page loads the game, as after the player's click.
//    Our code sends no request to the game's site and reads nothing from the player's login;
// 2. the code waits until the page holds that very game, by its id, with its moves (`read`, as on a click of the tool);
// 3. the tool opens the import page as it does today (`open`), with no position: the board opens at the game's end.
// The userscript (userscript.ts) starts the watch of the list on each page that it runs on, the bookmarklet
// (bookmarklet.ts) at a click on a page that shows a list. The watch follows the page's changes until the player leaves
// the page: a new row gets a button, and the button of a row that is gone goes.
//
// The site's page stays as it is, but for the buttons and the room that they take. A button is a sibling after its row,
// out of the page's flow: no row is moved or wrapped, as React would lose it. It covers no text of the row:
// - It stands at the row's right end, over room that a padding of the row keeps free. The names of a row that has too
//   little room then wrap, as the site wraps them.
// - A site that cuts long names instead names the part of the row under them (`under`, pageCode.ts). In a narrow window
//   the button then stands there, and the names keep their room.
// - When a text of the row does not wrap enough, and would reach under the button or make the row wider, the button
//   stands under the texts at the right end, and the row grows for it.
// The tools of two sites on one list give a row a button each, side by side. The tool whose button is the first after
// the row keeps the room for both. No tool insists on the place right after the row: two that do would move their
// buttons past each other without end, and the page would stop.
//
// The place is an offset from the box that holds both the row and the button (`offsetLeft`, `offsetTop`), taken when
// the row, the window or the page's elements change, and twice a second. It rests on this: no box that scrolls by itself
// is between the row and that box, as the button would then stay behind while the row scrolls. meaf.us's list has none.
// A site whose list scrolls in a box of its own needs a look first (strategyjam.org's does).
//
// When the page code finds no row, nothing is drawn. An error in this code ends the watch and takes away what it added.
import type { BookmarkletSite } from "./bookmarklet.ts";
import type { AnyPageCode, Found, HistoryRow, PageCode } from "./pageCode.ts";
import type { Tool } from "./importHash.ts";
import { lateText, WAIT_MS } from "./pageCode.ts";

/** What the list's code takes of the site, as data: `tag`, the name of the elements that hold the buttons, `label`, the
 *  tools' own name, which is the button's title, its picture, what the player clicks on the game's page, as the
 *  messages name it (`click`), how long the wait for the moves is, and its message (`late`). */
export interface HistoryData { tag: string; label: string; icon: string; click: string; waitMs: number; late: string }

/** The tool that runs the list's code: its name, the site's address, how it opens a game on the import page, how it
 *  shows a message, and what it shows while it waits for a game's moves: `waiting` gives the function that takes it
 *  away, which runs when the wait ends, before the game opens or a message shows. */
export interface HistoryTool {
  tool: Tool; origin: string;
  open(record: () => string, at: string): void;
  tell(text: string): void;
  waiting(): () => void;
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
  const FLOATS = "all: initial; position: absolute; z-index: 1"; // a button's element, out of the page's flow

  /** A row's button. `undo` takes our room away. `right` and `from` give the place: the button's left edge from the
   *  row's right edge, and where its room starts in the row's height. `state` is what the two rest on (stateOf). */
  interface Made {
    found: HistoryRow; host: HTMLElement; button: HTMLButtonElement; undo: (() => void)[];
    right: number; from: number; state: string; css: string;
  }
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
    const here = location.href, until = Date.now() + d.waitMs, end = by.waiting();
    wait = setInterval(() => {
      const left = location.href !== here, now = left ? null : read(); // left: on to another view or game
      const come = now && !("say" in now) && !now.empty && now.id === id ? now : null;
      if (!left && !come && Date.now() <= until) return;
      clearInterval(wait);
      end();
      if (come) by.open(come.record, ""); else if (!left) by.tell(d.late);
    }, 250);
  };

  const make = (found: HistoryRow): Made => {
    const host = document.createElement(d.tag);
    host.style.cssText = FLOATS; // from the start: in the page's flow, it would move the rows that are then measured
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
    const m: Made = { found, host, button, undo: [], right: 0, from: 0, state: "", css: "" };
    button.title = d.label;
    button.addEventListener("click", () => press(m.found));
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
  /** Where the row's texts end, from its top, in the strip of this width at its right end: 0 with none there. Each line
   *  of a text counts for itself. */
  const textsEnd = (row: HTMLElement, strip: number) => {
    const { top, right } = row.getBoundingClientRect(), walk = document.createTreeWalker(row, 4); // 4: the texts alone
    let end = 0;
    while (walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      for (const box of range.getClientRects()) if (box.width && box.right > right - strip) end = Math.max(end, box.bottom - top);
    }
    return end;
  };
  const isNarrow = (m: Made) => !!m.found.under && innerWidth < NARROW;
  /** What the room and the place depend on: a change of it calls for a new fit. */
  const stateOf = (m: Made) => {
    const { row, players } = m.found, hosts = beside(row);
    return [isNarrow(m), row.offsetWidth, row.offsetHeight, hosts.length, hosts.indexOf(m.host), row.style.cssText, ...players].join(" ");
  };
  /** Keeps room free for the row's buttons, when ours is the first of them, and notes our place in it. */
  const fit = (m: Made) => {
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
        // A row with height to spare (a `min-height`) gives that up first, and grows by less than its padding: look again.
        for (let again = 0; again < 3; again++) {
          const missing = SIZE - (row.getBoundingClientRect().height - textsEnd(row, strip));
          if (missing > 0) pad(m, row, "padding-bottom", missing);
        }
      }
    }
    m.right = strip - SIZE * at;
    m.from = textsEnd(row, strip);
    m.state = stateOf(m);
  };
  /** The button's place over that room, in the middle of its height. */
  const placeOf = ({ found: { row }, right, from }: Made) => {
    const left = row.offsetLeft + row.offsetWidth - right;
    const top = row.offsetTop + (from + row.getBoundingClientRect().height - SIZE) / 2;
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
  const data: HistoryData = { tag: `${site.id}-history`, label: site.toolName, icon: site.icon(36), click, waitMs: WAIT_MS,
                              late: lateText(site.name, click) };
  return `{ data: ${JSON.stringify(data)}, run: ${historyButtons} }`;
}
