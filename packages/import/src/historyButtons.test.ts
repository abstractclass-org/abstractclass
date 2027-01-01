// Checks the buttons of a history list (historyButtons.ts) on a small stand-in of a page's elements, with a test site's
// page code: which rows have a button, one for each row, the page's own rows left as they were, and the press, the
// wait and its end. The code runs as the tools carry it, as text (historyText). The button's size, its place and the
// keyboard are the browser's: apps/hedgeschool/tests/history-buttons.spec.ts. Run: npm test.
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { bookmarkletScript } from "./bookmarklet.ts";
import { historyText, type HistoryPart, type HistoryTool } from "./historyButtons.ts";
import type { AnyPageCode, Found, HistoryRow } from "./pageCode.ts";
import type { Tool } from "./importHash.ts";

/** An element of the stand-in, with the parts that the list's code uses. Each has a padding of 10 pixels of the page's
 *  own, and is 60 pixels high, of which `spare` are more than its content needs. */
class El {
  children: El[] = [];
  parent: El | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, (event?: { stopPropagation(): void }) => void>();
  shadowRoot: { innerHTML: string; querySelector(selector: string): El } | null = null;
  title = "";
  spare = 0;
  textWidth = 200; // of the row's one line of text, 40 pixels high, at its left end
  need = 0; // the width of what does not wrap in it: with our padding, it can widen the row over its 500 pixels
  offsetLeft = 0; offsetTop = 0;
  get offsetWidth() { return Math.max(500, this.need + parseFloat(this.style.own.get("padding-right") ?? "0")); }
  get offsetHeight() { return this.getBoundingClientRect().height; }
  style = {
    own: new Map<string, string>(), // each value with its "!important"
    get cssText() { return [...this.own].map(([name, value]) => `${name}: ${value}`).join("; "); },
    set cssText(text: string) { this.own = new Map(text.split("; ").filter(Boolean).map(p => p.split(": ") as [string, string])); },
    getPropertyValue(name: string) { return (this.own.get(name) ?? "").replace(" !important", ""); },
    getPropertyPriority(name: string) { return this.own.get(name)?.includes("!important") ? "important" : ""; },
    setProperty(name: string, value: string, priority = "") {
      if (value) this.own.set(name, value + (priority && ` !${priority}`)); else this.own.delete(name);
    },
  };
  getAnimations() { return []; }
  localName: string;
  constructor(localName: string) { this.localName = localName; }
  get nextElementSibling(): El | null {
    const all = this.parent?.children ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  append(...added: El[]) { for (const el of added) { el.remove(); el.parent = this; this.children.push(el); } }
  get parentElement() { return this.parent; }
  after(el: El) {
    el.remove();
    el.parent = this.parent;
    this.parent!.children.splice(this.parent!.children.indexOf(this) + 1, 0, el);
    Watch.changed();
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
    Watch.changed();
  }
  getAttribute(name: string) { return this.attributes.get(name) ?? null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  hasAttribute(name: string) { return this.attributes.has(name); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  addEventListener(type: string, listener: (event?: { stopPropagation(): void }) => void) { this.listeners.set(type, listener); }
  attachShadow() {
    const button = new El("button");
    return (this.shadowRoot = { innerHTML: "", querySelector: () => button });
  }
  getBoundingClientRect() {
    const ours = parseFloat(this.style.getPropertyValue("padding-bottom") || "10") - 10;
    const height = 60 + Math.max(0, ours - this.spare);
    return { top: 0, bottom: height, height, right: this.offsetWidth };
  }
}

/** The browser's watch of the page's elements: a change calls each watch, but for the changes that it took itself. */
class Watch {
  static all = new Set<Watch>();
  static changed() { for (const w of Watch.all) w.woken = true; }
  woken = false;
  run: () => void;
  constructor(run: () => void) { this.run = run; }
  observe() { Watch.all.add(this); }
  disconnect() { Watch.all.delete(this); }
  takeRecords() { this.woken = false; }
}
/** Runs the watches until the page rests. */
function rest() {
  for (let round = 0; ; round++) {
    const woken = [...Watch.all].filter(w => w.woken);
    if (!woken.length) return;
    assert.ok(round < 20, "the watches wake each other without end");
    for (const w of woken) { w.woken = false; w.run(); }
  }
}

/** The page: its list, the game on screen (`counted`: whether the page says how many moves it has), the site whose page
 *  code fails (`broken`), and what the tool did. */
interface PageState {
  list: El; root: El; view: number; under: El | null; address: string; broken: string;
  game: { id: string; moves: number; counted?: boolean } | null;
  resized: (() => void)[]; did: string[]; pressed: string[];
  link: boolean; // each row has a link to its game's page, in place of a press
  cells: boolean; // each row is a table's cell, whose game the import page fetches
  opened: string[]; // the addresses of the new tabs
  tab: Tab | null; // what the browser gives for the next one: null when it blocks it
}
/** A new tab, as the list's page sees it. Its `eval` runs in the test's own page, whose address the test then sets. */
interface Tab { closed: boolean; location: { origin: string; pathname: string }; document: { readyState: string }; eval(code: string): void }
let state: PageState;
/** The page's elements change. */
const changed = () => { Watch.changed(); rest(); };
const resize = (view: number) => { state.view = view; for (const run of state.resized) run(); rest(); };

const row = (name: string) => Object.assign(new El("a"), { title: name });
const code = {
  read: function (_page: AnyPageCode, _tool: Tool, click: string): Found { // a new tab gets its text
    const game = state.game;
    if (state.address.endsWith("/login")) return { say: "Log in.", last: true };
    if (!game || (!game.moves && game.counted !== false)) return { say: `No game. Click ${click}.` };
    return { id: game.id, record: () => `the record of ${game.id}`, at: "3", empty: !game.moves };
  },
  rows: (site: string) => (): HistoryRow[] => {
    if (state.broken === site) throw new Error("a part of the list is not there");
    return state.list.children.filter(el => el.localName === "a").map(el => ({
      row: el, players: [el.title, "birch"], ...(state.under && { under: state.under }),
      ...(state.cells ? { inside: true, fetch: { game: `n-${el.title}` } } : state.link ? { url: `https://play.example/game/${el.title}?from=list`, id: el.title } : { press() { state.pressed.push(el.title); state.address = `?game=${el.title}`; return el.title === "none" ? "" : el.title; } }),
    }) as unknown as HistoryRow);
  },
};
const SITE = { id: "words", name: "Words", toolName: "Open in Words", page: { read: code.read, rows: code.rows("words") },
               icon: (size: number) => `<svg width="${size}"></svg>` };
/** Another site, whose tool finds the same rows. */
const OTHER = { ...SITE, id: "verse", name: "Verse", toolName: "Open in Verse",
                page: { read: code.read, rows: code.rows("verse") } };

beforeEach(() => {
  const list = new El("div");
  list.append(row("alder"), row("cedar"));
  state = { list, root: new El("html"), view: 1000, under: null, address: "", game: null, broken: "", resized: [], did: [], pressed: [],
            link: false, cells: false, opened: [], tab: null };
  Watch.all.clear();
  Object.defineProperty(globalThis, "innerWidth", { get: () => state.view, configurable: true });
  mock.timers.reset();
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  Object.assign(globalThis, {
    did: state.did, state, // for the code of a new tab, which has nothing of this file
    document: { documentElement: state.root, body: new El("body"),
                createElement: (tag: string) => new El(tag),
                createTreeWalker: (el: El) => { let left = 1; return { currentNode: el, nextNode: () => left-- > 0 }; },
                createRange: () => { let of: El; return { selectNodeContents(el: El) { of = el; },
                  getClientRects: () => [{ width: of.textWidth, right: of.textWidth, bottom: 40 }] }; } },
    location: { get href() { return state.address; }, get pathname() { return state.address; }, hostname: "play.example",
                assign: (url: string) => state.did.push(`goes to ${url}`) },
    window: { open: (url: string) => { state.opened.push(url); return state.tab; } },
    getComputedStyle: (el: El) => ({ getPropertyValue: (name: string) => el.style.getPropertyValue(name) || "10px" }),
    addEventListener: (_type: string, run: () => void) => state.resized.push(run),
    removeEventListener: (_type: string, run: () => void) => { state.resized = state.resized.filter(r => r !== run); },
    MutationObserver: Watch,
  });
});

/** Runs the list's code, as the text that a tool carries. */
function start(tool: Tool = "userscript", site = SITE) {
  // The site's functions keep their tie to this file's `state`: the text of historyButtons alone is under test.
  const part = new Function(`return ${historyText(site, `the ${site.name} button`)};`)() as NonNullable<HistoryPart>;
  const by: HistoryTool = {
    tool, origin: "https://words.example", v: "7",
    talk: `{ tell: text => did.push("the tab says " + text), waiting: () => { did.push("the tab waits"); return () => did.push("the tab ends"); } }`,
    open: (game, at) => state.did.push(`opens ${(game as () => string)()} at "${at}"`),
    tell: text => state.did.push(`says ${text}`),
    waiting: () => { state.did.push("waits"); return () => state.did.push("ends"); },
  };
  const shows = part.run(part.data, site.page as unknown as AnyPageCode, by);
  rest();
  return shows;
}

/** The list as the page shows it: a row's name, "+" for a button, and "*" for the other site's. */
const shown = () => state.list.children.map(el => (el.localName === "a" ? el.title : { "words-history": "+", "verse-history": "*" }[el.localName] ?? "?"));
const buttons = () => state.list.children.filter(el => el.localName === "words-history").map(h => h.shadowRoot!.querySelector("button"));
/** Presses a row's button, the first row's by default. */
const press = (n = 0) => buttons()[n].listeners.get("click")!();
/** What the rows have of our padding. */
const paddingOf = (el: El) => Object.fromEntries([...el.style.own.keys()].map(name => [name, el.style.getPropertyValue(name)]));
const paddings = () => state.list.children.filter(el => el.localName === "a").map(paddingOf);
/** The place of the element at this index of the list, from the row's left end and its top. */
const place = (n: number) => /left: .*/.exec(state.list.children[n].style.cssText)?.[0];

test("each row has a button after it, with the tool's name, the players and the picture", () => {
  assert.equal(start(), true);
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
  assert.deepEqual(buttons().map(b => [b.title, b.attributes.get("aria-label")]),
                   [["Open in Words", "Open in Words: alder vs birch"], ["Open in Words", "Open in Words: cedar vs birch"]]);
  assert.ok(state.list.children[1].shadowRoot!.innerHTML.includes(SITE.icon(36)));
  assert.deepEqual(paddings(), [{ "padding-right": "54px" }, { "padding-right": "54px" }]); // its own 10, and the button's 44
});

test("a player's name goes to the button as text, never into its HTML", () => {
  state.list.children[0].title = "<img src=x onerror=alert(1)>";
  start();
  assert.equal(buttons()[0].attributes.get("aria-label"), "Open in Words: <img src=x onerror=alert(1)> vs birch");
  assert.ok(!state.list.children[1].shadowRoot!.innerHTML.includes("onerror"));
});

test("a new row gets a button, and the button of a gone row goes", () => {
  start();
  const [alder, , cedar] = state.list.children;
  state.list.append(row("fir"));
  changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+", "fir", "+"]);
  alder.remove();
  changed();
  assert.deepEqual(shown(), ["cedar", "+", "fir", "+"]);
  // The page puts a row between a row and its button: the button goes back to its row.
  cedar.after(row("elm"));
  changed();
  assert.deepEqual(shown(), ["cedar", "+", "elm", "+", "fir", "+"]);
});

test("a row that the page takes for another game: its button names that game's players", () => {
  start();
  state.list.children[0].title = "zinnia";
  mock.timers.tick(500); // a text that changes in its element is no change of the page's elements
  assert.equal(buttons()[0].attributes.get("aria-label"), "Open in Words: zinnia vs birch");
});

test("two sites' tools on one list: a row has a button of each, side by side, and the page rests", () => {
  start();
  start("userscript", OTHER);
  assert.deepEqual(shown(), ["alder", "+", "*", "cedar", "+", "*"]);
  mock.timers.tick(1000);
  assert.deepEqual(paddings(), [{ "padding-right": "98px" }, { "padding-right": "98px" }]); // its own 10, and two buttons' 88
  assert.deepEqual([place(1), place(2)], ["left: 406px; top: 8px", "left: 450px; top: 8px"]);
  const before = state.list.children.map(el => el.style.cssText);
  state.list.append(row("fir"));
  changed();
  assert.deepEqual(shown(), ["alder", "+", "*", "cedar", "+", "*", "fir", "+", "*"]);
  mock.timers.tick(5000);
  assert.deepEqual(state.list.children.slice(0, 6).map(el => el.style.cssText), before, "no button moves");
  // One tool ends: the other keeps its button and the room for it.
  state.broken = "words";
  changed();
  mock.timers.tick(1000);
  assert.deepEqual([shown(), paddings()[0], place(1)],
                   [["alder", "*", "cedar", "*", "fir", "*"], { "padding-right": "54px" }, "left: 450px; top: 8px"]);
  state.broken = "verse";
  changed();
  assert.deepEqual([shown(), paddings()], [["alder", "cedar", "fir"], [{}, {}, {}]]);
});

test("the row's own style comes back as it was", () => {
  const [alder, cedar] = state.list.children;
  alder.style.cssText = "color: red; padding-right: 40px !important";
  cedar.style.cssText = "padding-right: 20px";
  start();
  assert.deepEqual([alder.style.cssText, cedar.style.cssText],
                   ["color: red; padding-right: 84px !important", "padding-right: 64px !important"]);
  cedar.style.setProperty("color", "blue"); // the page changes the row's style while our room is there
  state.broken = "words";
  changed();
  assert.deepEqual([alder.style.cssText, cedar.style.cssText],
                   ["color: red; padding-right: 40px !important", "padding-right: 20px; color: blue"]);
});

test("a second start adds nothing, by a second click or by the other tool", () => {
  start();
  const first = [...state.list.children];
  assert.equal(start("bookmarklet"), true); // the click is for the list, whose buttons are there
  assert.equal(start(), true);
  changed();
  assert.deepEqual(state.list.children, first);
});

test("on a page with no row the bookmarklet starts nothing, and the userscript waits for rows", () => {
  const rows = state.list.children;
  state.list.children = [];
  assert.equal(start("bookmarklet"), false);
  assert.equal(state.root.attributes.size, 0);
  changed();
  assert.equal(start(), false);
  state.list.children = rows;
  changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
});

test("a list whose parts changed loses the buttons and their room, and gets them again with its parts", () => {
  start();
  for (const el of state.list.children) if (el.localName === "a") el.localName = "b";
  changed();
  assert.deepEqual(state.list.children.map(el => [el.localName, el.style.own.size]), [["b", 0], ["b", 0]]);
  for (const el of state.list.children) el.localName = "a";
  changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
});

test("an error in a site's function leaves the page as it was, and reaches no one", () => {
  start();
  state.broken = "words";
  changed();
  assert.deepEqual(shown(), ["alder", "cedar"]);
  assert.deepEqual([paddings(), state.root.attributes.size, state.resized.length], [[{}, {}], 0, 0]);
  // The watch is over: nothing runs after the error. A later click can start it again.
  state.broken = "";
  mock.timers.tick(2000);
  assert.deepEqual(shown(), ["alder", "cedar"]);
  assert.equal(start("bookmarklet"), true);
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
  // An error at the start: no button, and the bookmarklet's click goes on to its own answer.
  state.broken = "words";
  assert.equal(start("bookmarklet"), false);
});

test("the button is at the row's right end in each window, for a site that wraps the names", () => {
  start();
  resize(320);
  assert.deepEqual(paddings(), [{ "padding-right": "54px" }, { "padding-right": "54px" }]);
  assert.equal(place(1), "left: 450px; top: 8px"); // in the middle of the row's 60 pixels
});

test("a text that reaches under the button sends it below that text, and the row grows by what is missing", () => {
  const [alder, cedar] = state.list.children;
  alder.textWidth = 451; // 1 pixel into the button's strip
  cedar.textWidth = 450;
  start();
  assert.deepEqual(paddings(), [{ "padding-bottom": "34px" }, { "padding-right": "54px" }]); // 20 of 44 are there
  assert.equal(place(1), "left: 450px; top: 40px");
  // A row with 20 pixels to spare gives these up first, and still grows by the 24.
  alder.spare = 20;
  mock.timers.tick(500);
  assert.deepEqual(paddings()[0], { "padding-bottom": "54px" });
  // The text gets shorter, and the row lower with it (a font that loads): the button goes back to the row's end.
  alder.textWidth = 200;
  alder.spare = 44;
  mock.timers.tick(500);
  assert.deepEqual(paddings()[0], { "padding-right": "54px" });
});

test("room at the row's end that would make the row wider than it was is not taken", () => {
  const [alder, cedar] = state.list.children;
  alder.need = 447; // 1 pixel too much beside a padding of 54
  cedar.need = 446;
  start();
  assert.deepEqual(paddings(), [{}, { "padding-right": "54px" }]);
  assert.equal(alder.offsetWidth, 500);
});

test("on a site that cuts long names, the part under them gives the room in a narrow window alone", () => {
  state.under = new El("span");
  state.list.children[1].remove();
  state.list.children[0].textWidth = 480; // the names reach the row's end
  state.view = 599;
  start();
  assert.deepEqual([paddings(), paddingOf(state.under)], [[{ "padding-bottom": "30px" }], { "padding-right": "54px" }]); // 20 of 40 are there
  state.list.children[0].textWidth = 400;
  resize(600);
  assert.deepEqual([paddings(), state.under.style.own.size], [[{ "padding-right": "54px" }], 0]);
});

test("a press opens the row's own game once the page holds it, with no position", () => {
  start();
  press(1);
  assert.deepEqual([state.pressed, state.did], [["cedar"], ["waits"]]);
  state.game = { id: "alder", moves: 5 }; // another game than the pressed row's
  mock.timers.tick(1000);
  state.game = { id: "cedar", moves: 0 }; // the game, before its moves come
  mock.timers.tick(1000);
  state.game = { id: "cedar", moves: 0, counted: false }; // and when the page does not say that they are to come
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits"]);
  state.game = { id: "cedar", moves: 5 };
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits", "ends", 'opens the record of cedar at ""']); // once
});

test("a wait ends with its message after 30 seconds, and with none when the player goes on", () => {
  start();
  press();
  mock.timers.tick(30_000);
  assert.deepEqual(state.did, ["waits"]);
  mock.timers.tick(1000);
  const late = "says Words: the page did not get the game's moves. Click the Words button to try again.";
  assert.deepEqual(state.did, ["waits", "ends", late]);
  mock.timers.tick(60_000);
  assert.equal(state.did.length, 3);
  // The player goes back to the list before the moves come: they open nothing, and the wait's note goes.
  press();
  state.address = "";
  state.game = { id: "alder", moves: 5 };
  mock.timers.tick(60_000);
  assert.deepEqual(state.did, ["waits", "ends", late, "waits", "ends"]);
});

test("a second press ends the wait of the first, and a press that opens no game gets the page code's answer", () => {
  start();
  press(0);
  press(1);
  state.game = { id: "alder", moves: 5 }; // the first row's game, late
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits", "waits"]);
  state.game = { id: "cedar", moves: 5 };
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits", "waits", "ends", 'opens the record of cedar at ""']);
  state.game = null;
  state.list.children[0].title = "none";
  press();
  assert.equal(state.did.at(-1), "says No game. Click the Words button.");
});

/** A tab on the page at this address, once it has loaded. */
const tabAt = (address: string): Tab => {
  const { origin, pathname } = new URL(address);
  return { closed: false, location: { origin, pathname }, document: { readyState: "complete" }, eval: code => { state.address = pathname; (0, eval)(code); } };
};
const blank = () => tabAt("about:blank");

test("a row with a link: its game's page opens in a new tab, waits there for that game, and goes on to the import page", () => {
  state.link = true;
  const tab = state.tab = blank();
  start();
  press(1);
  assert.deepEqual([state.opened, state.did, state.pressed], [["https://play.example/game/cedar?from=list"], [], []]);
  mock.timers.tick(1000); // the tab has its first, empty document
  tab.location = { origin: "https://play.example", pathname: "/game/cedar" };
  tab.document.readyState = "loading";
  mock.timers.tick(1000);
  assert.deepEqual(state.did, []);
  tab.document.readyState = "interactive";
  mock.timers.tick(250);
  assert.deepEqual(state.did, ["the tab waits"]);
  tab.closed = true; // the list's page has no part in the rest
  state.game = { id: "alder", moves: 5 };
  mock.timers.tick(1000);
  state.game = { id: "cedar", moves: 0, counted: false };
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["the tab waits"]);
  state.game = { id: "cedar", moves: 5 };
  mock.timers.tick(1000);
  const sent = "tool=userscript&v=7&site=play.example&at=&record=the+record+of+cedar";
  assert.deepEqual(state.did, ["the tab waits", "the tab ends", `goes to https://words.example/import#${sent}`]);
  assert.equal(state.opened.length, 1);
});

test("a row that the page takes for another game: a press at once opens the game that the row shows", () => {
  state.link = true;
  state.tab = blank();
  start();
  state.list.children[0].title = "zinnia"; // no new element, so the watch has not looked yet
  press();
  assert.deepEqual(state.opened, ["https://play.example/game/zinnia?from=list"]);
});

test("a new tab that the browser blocks: the message shows on the list", () => {
  state.link = true;
  start();
  press();
  mock.timers.tick(60_000);
  assert.deepEqual(state.did, ["says Words: the browser blocked the new tab. Allow pop-ups for play.example. Then click the button again."]);
});

test("a new tab that the list cannot reach, or that never shows the game's page, stays as it is, with no message", () => {
  state.link = true;
  start();
  const ran = () => assert.fail("code in a tab that shows another page");
  const refuses = Object.defineProperty(blank(), "location", { get() { throw new Error("another site"); } });
  const other = { ...tabAt("https://play.example/game/alder"), eval: ran }, away = { ...tabAt("https://else.example/game/cedar"), eval: ran };
  const lost = { ...tabAt("https://play.example/game/cedar"), eval: ran }; // closed, or a page that lets no other page hold it
  for (state.tab of [blank(), refuses, other, away, lost]) {
    press(1);
    lost.closed = state.tab === lost;
    mock.timers.tick(60_000);
    assert.deepEqual(state.did, []);
  }
});

test("each tab has its own wait, which ends with its message: late moves, or a page that will not get the game", () => {
  state.link = true;
  start();
  state.tab = tabAt("https://play.example/game/cedar");
  press(1);
  mock.timers.tick(250);
  mock.timers.tick(30_000);
  assert.deepEqual(state.did, ["the tab waits"]);
  mock.timers.tick(250);
  assert.deepEqual(state.did.slice(1), ["the tab ends", "the tab says Words: the page did not get the game's moves. Click the Words button to try again."]);
  state.did.length = 0;
  state.tab = tabAt("https://play.example/game/login");
  state.list.children[0].title = "login";
  changed();
  press();
  mock.timers.tick(250); // the tab has loaded
  mock.timers.tick(250);
  assert.deepEqual(state.did, ["the tab waits", "the tab ends", "the tab says Log in."]);
});

/** The buttons that stand inside the rows. */
const within = () => state.list.children.filter(el => el.localName === "a").map(el => el.children.map(h => h.shadowRoot!.querySelector("button")));

test("a table's cell: the button is its last child, over room at its right end, and stays there", () => {
  state.cells = true;
  const [alder, cedar] = state.list.children;
  cedar.style.cssText = "padding-right: 20px";
  start();
  assert.deepEqual(shown(), ["alder", "cedar"], "no button after a cell, where the table has its next one");
  assert.deepEqual(within().map(all => all.map(b => b.attributes.get("aria-label"))),
                   [["Open in Words: alder vs birch"], ["Open in Words: cedar vs birch"]]);
  const css = alder.children[0].style.cssText;
  assert.match(css, /position: absolute.*right: 6px; top: calc\(50% - 22px\)/);
  assert.deepEqual(paddings(), [{ "padding-right": "50px" }, { "padding-right": "50px" }]); // 44, and 6 to the cell's edge
  // The page rests, and a look of the timer changes nothing. A column's width is its widest cell's: no matter here.
  const before = [alder.children[0], cedar.children[0]];
  alder.need = 700;
  mock.timers.tick(2000);
  changed();
  assert.deepEqual([alder.children[0], cedar.children[0], alder.children[0].style.cssText], [...before, css]);
  // The page draws a cell again without our button, and takes our room: both come back.
  alder.children[0].remove();
  alder.style.cssText = "";
  rest();
  assert.deepEqual([within().map(all => all.length), paddings()[0]], [[1, 1], { "padding-right": "50px" }]);
  state.broken = "words";
  changed();
  assert.deepEqual([within(), alder.style.cssText, cedar.style.cssText], [[[], []], "", "padding-right: 20px"]);
});

test("a row whose game the import page fetches: one new tab, at the number that the row shows at the click", () => {
  state.cells = true;
  state.tab = blank();
  start();
  const click = () => { let stopped = 0; within()[0][0].listeners.get("click")!({ stopPropagation() { stopped++; } }); return stopped; };
  assert.equal(click(), 1, "the page's own row gets no click");
  const address = (game: string) => `https://words.example/import#tool=userscript&v=7&site=play.example&game=n-${game}`;
  assert.deepEqual([state.opened, state.did, state.pressed], [[address("alder")], [], []]);
  state.list.children[0].title = "zinnia"; // no new element, so the watch has not looked yet
  click();
  assert.deepEqual(state.opened.slice(1), [address("zinnia")]);
  mock.timers.tick(60_000);
  assert.deepEqual(state.did, [], "nothing waits, and the tab gets no code");
  state.tab = null;
  click();
  assert.deepEqual(state.did, ["says Words: the browser blocked the new tab. Allow pop-ups for play.example. Then click the button again."]);
  // The page gives the row a game that gets no button, and the player presses before the next look.
  const button = within()[0][0], opened = state.opened.length;
  state.list.children[0].localName = "b";
  button.listeners.get("click")!({ stopPropagation() {} });
  assert.deepEqual([state.opened.length, state.list.children[0].children.length], [opened, 0]);
});

test("a row that is no table's cell hears of neither: its button stands after it, and its click goes on to the page", () => {
  start();
  assert.deepEqual([shown(), within()], [["alder", "+", "cedar", "+"], [[], []]]);
  assert.doesNotMatch(state.list.children[1].style.cssText, /calc|right:/);
  buttons()[0].listeners.get("click")!({ stopPropagation: () => assert.fail("a click that the page does not see") });
  assert.deepEqual(state.pressed, ["alder"]);
});

test("a site whose page code finds no rows carries none of this code", () => {
  assert.equal(historyText({ ...SITE, page: { read: code.read } }, "the Words button"), "null");
});

test("the bookmarklet on a list whose address names a game: the buttons come first, then the game in one new tab", () => {
  const page = {
    read: function (): Found { return state.game ? { fetch: { game: state.game.id } } : { say: "No game." }; },
    rows: function (): HistoryRow[] {
      return (state.list.children as unknown as HTMLElement[]).filter(el => el.localName === "a")
        .map(el => ({ row: el, players: [el.title], fetch: { game: el.title } }));
    },
  };
  /** One click of the bookmark: the new tabs, each with the list as it was when the tab opened. */
  const click = () => {
    const tabs: string[] = [];
    Object.assign(globalThis.document, { currentScript: { src: "https://words.example/bookmarklet.js?bookmark=7" } });
    Object.assign(globalThis.window, { open: (url: string) => (tabs.push(`${shown().join(" ")}: ${url}`), {}) });
    new Function(bookmarkletScript({ ...SITE, page }))();
    rest();
    return tabs;
  };
  // No game in the address: the click is for the buttons, and the page code's message does not show.
  assert.deepEqual([click(), shown()], [[], ["alder", "+", "cedar", "+"]]);
  state.game = { id: "9", moves: 0 };
  const opened = "alder + cedar +: https://words.example/import#tool=bookmarklet&v=7&site=play.example&game=9";
  assert.deepEqual(click(), [opened], "a click while the buttons show");
  state.list.children.filter(el => el.localName !== "a").forEach(el => el.remove());
  state.root.attributes.clear();
  Watch.all.clear();
  assert.deepEqual([click(), shown()], [[opened], ["alder", "+", "cedar", "+"]], "the first click");
  state.list.children.slice().forEach(el => el.remove());
  assert.deepEqual(click(), [opened.replace("alder + cedar +", "")], "a list with no row yet");
});
