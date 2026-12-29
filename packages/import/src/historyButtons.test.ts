// Checks the buttons of a history list (historyButtons.ts) on a small stand-in of a page's elements, with a test site's
// page code: which rows have a button, one for each row, the page's own rows left as they were, and the press, the
// wait and its end. The code runs as the tools carry it, as text (historyText). The button's size, its place and the
// keyboard are the browser's: apps/hedgeschool/tests/history-buttons.spec.ts. Run: npm test.
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { historyText, type HistoryPart, type HistoryTool } from "./historyButtons.ts";
import type { AnyPageCode, Found, HistoryRow } from "./pageCode.ts";
import type { Tool } from "./importHash.ts";

/** An element of the stand-in, with the parts that the list's code uses. Each has a padding of 10 pixels of the page's
 *  own, and is 60 pixels high, of which `spare` are more than its content needs. */
class El {
  children: El[] = [];
  parent: El | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, () => void>();
  shadowRoot: { innerHTML: string; querySelector(selector: string): El } | null = null;
  title = "";
  spare = 0;
  textWidth = 200; // of the row's one line of text, 40 pixels high, at its left end
  need = 0; // the width of what does not wrap in it: with our padding, it can widen the row over its 500 pixels
  offsetLeft = 0; offsetTop = 0;
  get offsetWidth() { return Math.max(500, this.need + parseFloat(this.style.own.get("padding-right") ?? "0")); }
  get offsetHeight() { return this.getBoundingClientRect().height; }
  style = {
    cssText: "", own: new Map<string, string>(),
    getPropertyValue(name: string) { return this.own.get(name) ?? ""; },
    setProperty(name: string, value: string) { if (value) this.own.set(name, value); else this.own.delete(name); },
  };
  localName: string;
  constructor(localName: string) { this.localName = localName; }
  get nextElementSibling(): El | null {
    const all = this.parent?.children ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  append(...added: El[]) { for (const el of added) { el.remove(); el.parent = this; this.children.push(el); } }
  after(el: El) { el.remove(); el.parent = this.parent; this.parent!.children.splice(this.parent!.children.indexOf(this) + 1, 0, el); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  hasAttribute(name: string) { return this.attributes.has(name); }
  removeAttribute(name: string) { this.attributes.delete(name); }
  addEventListener(type: string, listener: () => void) { this.listeners.set(type, listener); }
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

/** The page: its list, the game on screen, and what the tool did. */
interface PageState {
  list: El; root: El; view: number; under: El | null; address: string; game: { id: string; moves: number } | null; broken: boolean;
  changed: () => void; resized: (() => void)[]; did: string[]; pressed: string[];
}
let state: PageState;

const row = (name: string) => Object.assign(new El("a"), { title: name });
const code = {
  read(_page: AnyPageCode, _tool: Tool, click: string): Found {
    const game = state.game;
    if (!game?.moves) return { say: `No game. Click ${click}.` };
    return { id: game.id, record: () => `the record of ${game.id}`, at: "3" };
  },
  rows(): HistoryRow[] {
    if (state.broken) throw new Error("a part of the list is not there");
    return state.list.children.filter(el => el.localName === "a").map(el => ({
      row: el, players: [el.title, "birch"], ...(state.under && { under: state.under }),
      press() { state.pressed.push(el.title); state.address = `?game=${el.title}`; return el.title === "none" ? "" : el.title; },
    }) as unknown as HistoryRow);
  },
};
const SITE = { id: "words", name: "Words", toolName: "Open in Words", page: { read: code.read, rows: code.rows },
               icon: (size: number) => `<svg width="${size}"></svg>` };

beforeEach(() => {
  const list = new El("div");
  list.append(row("alder"), row("cedar"));
  state = { list, root: new El("html"), view: 1000, under: null, address: "", game: null, broken: false, changed() {}, resized: [], did: [], pressed: [] };
  Object.defineProperty(globalThis, "innerWidth", { get: () => state.view, configurable: true });
  mock.timers.reset();
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  Object.assign(globalThis, {
    document: { documentElement: state.root, body: new El("body"),
                createElement: (tag: string) => new El(tag),
                createTreeWalker: (el: El) => { let left = 1; return { currentNode: el, nextNode: () => left-- > 0 }; },
                createRange: () => { let of: El; return { selectNodeContents(el: El) { of = el; },
                  getClientRects: () => [{ width: of.textWidth, right: of.textWidth, bottom: 40 }] }; } },
    location: { get href() { return state.address; } },
    getComputedStyle: (el: El) => ({ getPropertyValue: (name: string) => el.style.getPropertyValue(name) || "10px" }),
    addEventListener: (_type: string, run: () => void) => state.resized.push(run),
    removeEventListener: (_type: string, run: () => void) => { state.resized = state.resized.filter(r => r !== run); },
    MutationObserver: class { constructor(run: () => void) { state.changed = run; } observe() {} disconnect() { state.changed = () => {}; } },
  });
});

/** Runs the list's code, as the text that a tool carries. */
function start(tool: Tool = "userscript") {
  // The site's functions keep their tie to this file's `state`: the text of historyButtons alone is under test.
  const part = new Function(`return ${historyText(SITE, "the Words button")};`)() as NonNullable<HistoryPart>;
  const by: HistoryTool = {
    tool, origin: "https://words.example",
    open: (record, at) => state.did.push(`opens ${record()} at "${at}"`),
    tell: text => state.did.push(`says ${text}`),
    waiting: () => state.did.push("waits"),
  };
  return part.run(part.data, SITE.page as unknown as AnyPageCode, by);
}

/** The list as the page shows it: a row's name, and "+" for a button. */
const shown = () => state.list.children.map(el => (el.localName === "a" ? el.title : el.localName === "words-history" ? "+" : "?"));
const buttons = () => state.list.children.filter(el => el.localName === "words-history").map(h => h.shadowRoot!.querySelector("button"));
/** What the rows have of our padding. */
const paddings = () => state.list.children.filter(el => el.localName === "a").map(el => Object.fromEntries(el.style.own));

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
  state.changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+", "fir", "+"]);
  alder.remove();
  state.changed();
  assert.deepEqual(shown(), ["cedar", "+", "fir", "+"]);
  // The page puts a row between a row and its button: the button goes back to its row.
  cedar.after(row("elm"));
  state.changed();
  assert.deepEqual(shown(), ["cedar", "+", "elm", "+", "fir", "+"]);
});

test("a second start adds nothing, by a second click or by the other tool", () => {
  start();
  const first = [...state.list.children];
  assert.equal(start("bookmarklet"), true); // the click is for the list, whose buttons are there
  assert.equal(start(), true);
  state.changed();
  assert.deepEqual(state.list.children, first);
});

test("on a page with no row the bookmarklet starts nothing, and the userscript waits for rows", () => {
  const rows = state.list.children;
  state.list.children = [];
  assert.equal(start("bookmarklet"), false);
  assert.equal(state.root.attributes.size, 0);
  state.changed();
  assert.equal(start(), false);
  state.list.children = rows;
  state.changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
});

test("a list whose parts changed loses the buttons and their room, and gets them again with its parts", () => {
  start();
  for (const el of state.list.children) if (el.localName === "a") el.localName = "b";
  state.changed();
  assert.deepEqual(state.list.children.map(el => [el.localName, el.style.own.size]), [["b", 0], ["b", 0]]);
  for (const el of state.list.children) el.localName = "a";
  state.changed();
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
});

test("an error in a site's function leaves the page as it was, and reaches no one", () => {
  start();
  state.broken = true;
  state.changed();
  assert.deepEqual(shown(), ["alder", "cedar"]);
  assert.deepEqual([paddings(), state.root.attributes.size, state.resized.length], [[{}, {}], 0, 0]);
  // The watch is over: nothing runs after the error. A later click can start it again.
  state.broken = false;
  mock.timers.tick(2000);
  assert.deepEqual(shown(), ["alder", "cedar"]);
  assert.equal(start("bookmarklet"), true);
  assert.deepEqual(shown(), ["alder", "+", "cedar", "+"]);
  // An error at the start: no button, and the bookmarklet's click goes on to its own answer.
  state.broken = true;
  assert.equal(start("bookmarklet"), false);
});

test("the button is at the row's right end in each window, for a site that wraps the names", () => {
  start();
  state.view = 320;
  for (const run of state.resized) run();
  assert.deepEqual(paddings(), [{ "padding-right": "54px" }, { "padding-right": "54px" }]);
  assert.match(state.list.children[1].style.cssText, /left: 450px; top: 8px/); // in the middle of the row's 60 pixels
});

test("a text that reaches under the button sends it below that text, and the row grows by what is missing", () => {
  const [alder, cedar] = state.list.children;
  alder.textWidth = 451; // 1 pixel into the button's strip
  cedar.textWidth = 450;
  start();
  assert.deepEqual(paddings(), [{ "padding-bottom": "34px" }, { "padding-right": "54px" }]); // 20 of 44 are there
  assert.match(state.list.children[1].style.cssText, /left: 450px; top: 40px/);
  // A row with 20 pixels to spare gives these up first, and still grows by the 24.
  alder.spare = 20;
  state.view = 500;
  for (const run of state.resized) run();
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
  assert.deepEqual([paddings(), Object.fromEntries(state.under.style.own)], [[{ "padding-bottom": "34px" }], { "padding-right": "54px" }]);
  state.list.children[0].textWidth = 400;
  state.view = 600;
  for (const run of state.resized) run();
  assert.deepEqual([paddings(), state.under.style.own.size], [[{ "padding-right": "54px" }], 0]);
});

test("a press opens the row's own game once the page holds it, with no position", () => {
  start();
  buttons()[1].listeners.get("click")!();
  assert.deepEqual([state.pressed, state.did], [["cedar"], ["waits"]]);
  state.game = { id: "alder", moves: 5 }; // another game than the pressed row's
  mock.timers.tick(1000);
  state.game = { id: "cedar", moves: 0 }; // the game, before its moves come
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits"]);
  state.game = { id: "cedar", moves: 5 };
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits", 'opens the record of cedar at ""']); // once
});

test("a wait ends with its message after 30 seconds, and with none when the player goes on", () => {
  start();
  buttons()[0].listeners.get("click")!();
  mock.timers.tick(30_000);
  assert.deepEqual(state.did, ["waits"]);
  mock.timers.tick(1000);
  const late = "says Words: the page did not get the game's moves. Click the Words button to try again.";
  assert.deepEqual(state.did, ["waits", late]);
  mock.timers.tick(60_000);
  assert.equal(state.did.length, 2);
  // The player goes back to the list before the moves come.
  buttons()[0].listeners.get("click")!();
  state.address = "";
  mock.timers.tick(60_000);
  assert.deepEqual(state.did, ["waits", late, "waits"]);
});

test("a second press ends the wait of the first, and a press that opens no game gets the page code's answer", () => {
  start();
  buttons()[0].listeners.get("click")!();
  buttons()[0].listeners.get("click")!();
  state.game = { id: "alder", moves: 5 };
  mock.timers.tick(1000);
  assert.deepEqual(state.did, ["waits", "waits", 'opens the record of alder at ""']);
  state.game = null;
  state.list.children[0].title = "none";
  buttons()[0].listeners.get("click")!();
  assert.equal(state.did.at(-1), "says No game. Click the Words button.");
});

test("a site whose page code finds no rows carries none of this code", () => {
  assert.equal(historyText({ ...SITE, page: { read: code.read } }, "the Words button"), "null");
});
