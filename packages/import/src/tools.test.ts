// Checks the tools' frame (bookmarklet.ts, userscript.ts, pageCode.ts) with a test site unlike Hedge School and
// Cyanotype: its game is a list of words in a page's `data-moves`, and its page code finds it, says why it finds none,
// or names another address that has the moves. Its page replaces `alert` with a function of its own, as playtak.com's
// does: the bookmarklet's messages reach the player all the same. Run: npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOKMARK_VERSION, bookmarkletHref, bookmarkletScript } from "./bookmarklet.ts";
import type { Tool } from "./importHash.ts";
import { messageFrames, pageAlert } from "./messageFrames.ts";
import { pageCodeText, type Found } from "./pageCode.ts";
import { hostTag, userscriptHeader, userscriptSource, type UserscriptSite } from "./userscript.ts";

const ORIGIN = "https://words.example";

/** The test site's game, as its page holds it: the moves, an id, whether the page lacks them, and whether the page
 *  names a game by its id alone, which the import page fetches. */
type WordGame = { id: string; moves: string[]; partial?: boolean; fetched?: boolean };

function findWords(): WordGame | null {
  const el = document.querySelector("[data-moves]") as (Element & { game?: WordGame }) | null;
  return el && el.game ? el.game : null;
}
function wordsRecord(g: WordGame): string {
  if (!g.moves.length) throw new Error("this game has no words yet");
  return g.moves.join(" ");
}
/** The functions that `read` reaches: each self-contained. */
const PAGE = { findWords, wordsRecord };
function read(page: typeof PAGE, tool: Tool, click: string, origin: string): Found {
  const game = page.findWords();
  if (!game) return { say: `Words: no game here. Click ${click} on a game. The tools are on ${origin}/tools.` };
  if (game.fetched) return { fetch: { word: game.id } };
  if (game.partial) return { say: `Words (${tool}): the page reloads.`, reload: { url: location.href + "?full", id: game.id } };
  return { id: game.id, record: () => page.wordsRecord(game), at: String(game.moves.length) };
}
const CODE = { read, ...PAGE };

const SITE: UserscriptSite<typeof CODE> = {
  name: "Words", toolName: "Open in Words", id: "words-site",
  icon: size => `<svg width="${size}" height="${size}"></svg>`, places: { "play.example": { css: "display: block", into: ".bar" } },
  description: "Opens the game in Words.", author: "Someone", homepage: "https://someone.example",
  matches: ["https://play.example/g/*", "https://other.example/g/*"], page: CODE,
};

/** Runs the bookmarklet's code on a page with `game`: the messages that the player sees, the tab that it opens, and
 *  the address that it loads in its own tab. `opens` says whether the browser lets the click open a tab. */
function click(game: WordGame | null, opens = true) {
  const done: { alerts: string[]; opened: string[]; loaded: string[] } = { alerts: [], opened: [], loaded: [] };
  const frames = messageFrames(done.alerts);
  Object.assign(globalThis, {
    document: {
      currentScript: { src: `${ORIGIN}/bookmarklet.js?bookmark=${BOOKMARK_VERSION}` },
      createElement: frames.createElement, documentElement: frames.documentElement,
      querySelector: (selector: string) => (selector === "[data-moves]" && game ? { game } : null),
    },
    location: { hostname: "play.example", href: "https://play.example/g/7", assign: (url: string) => done.loaded.push(url) },
    alert: pageAlert,
    window: { open: (url: string) => { done.opened.push(url); return opens ? {} : null; } },
  });
  new Function(bookmarkletScript({ ...SITE, toolName: "Words" }))();
  assert.equal(frames.frames.size, 0); // the frame of a message goes once the player closes it
  return done;
}

/** Runs the bookmark's loader on a page from which the site's script cannot load: the messages that the player sees. */
function loadFails() {
  const said: string[] = [], scripts: { src?: string; onerror?: () => void; remove(): void }[] = [];
  const frames = messageFrames(said);
  const createElement = (tag: string) => {
    if (tag !== "script") return frames.createElement(tag);
    const script = { remove() {} };
    scripts.push(script);
    return script;
  };
  const loader = decodeURIComponent(bookmarkletHref(ORIGIN, "Words").slice("javascript:".length));
  new Function("document", "alert", loader)({ ...frames, createElement, head: { append() {} } }, pageAlert);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, `${ORIGIN}/bookmarklet.js?bookmark=${BOOKMARK_VERSION}`);
  scripts[0].onerror!();
  assert.equal(frames.frames.size, 0);
  return said;
}

/** Runs the userscript's code on a page of play.example with no game, and gives the names of the elements that took a
 *  shadow root. As in a browser, `attachShadow` refuses an element whose name is not a custom element's name. */
function shadowHosts(site: UserscriptSite<typeof CODE>) {
  const hosts: string[] = [], node = () => ({ style: {}, addEventListener() {}, append() {} });
  const document = {
    createElement(tag: string) {
      const host: Record<string, unknown> = { ...node(), attachShadow() {
        if (!/^[a-z][a-z0-9]*-[a-z0-9-]*$/.test(tag)) throw new Error(`<${tag}> refuses attachShadow`);
        hosts.push(tag);
        return (host.shadowRoot = { innerHTML: "", querySelector: node });
      } };
      return host;
    },
    querySelector: () => null, body: node(),
  };
  new Function("document", "location", "sessionStorage", "GM_registerMenuCommand", "setInterval",
               userscriptSource(site, ORIGIN, "1", "abc"))(
    document, { hostname: "play.example" }, { getItem: () => null }, () => {}, () => 0);
  return hosts;
}

test("a page code as text: an object of the same functions, by name", () => {
  const code = new Function(`return ${pageCodeText(CODE)};`)() as typeof CODE;
  assert.deepEqual(Object.keys(code), ["read", "findWords", "wordsRecord"]);
  assert.equal(code.wordsRecord({ id: "1", moves: ["ab", "cd"] }), "ab cd");
});

test("the bookmarklet opens the import page with the tool, its version, the site, the position and the record", () => {
  const { alerts, opened, loaded } = click({ id: "7", moves: ["ab", "cd", "ef"] });
  assert.deepEqual([alerts, loaded], [[], []]);
  const sent = new URLSearchParams(new URL(opened[0]).hash.slice(1));
  assert.ok(opened[0].startsWith(`${ORIGIN}/import#`));
  assert.deepEqual(Object.fromEntries(sent), { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "play.example", at: "3", record: "ab cd ef" });
  // When the browser refuses the tab, this tab goes to the import page.
  assert.deepEqual(click({ id: "7", moves: ["ab"] }, false).loaded, [opened[0].replace("at=3&record=ab+cd+ef", "at=1&record=ab")]);
});

test("a game that the page names by its id alone: both tools open the import page with the id, and with no record", () => {
  const game = { id: "7", moves: [], fetched: true };
  const sentBy = (url: string) => (assert.ok(url.startsWith(`${ORIGIN}/import#`), url), Object.fromEntries(new URLSearchParams(new URL(url).hash.slice(1))));
  const { alerts, opened, loaded } = click(game);
  assert.deepEqual([alerts, loaded, opened.length], [[], [], 1]);
  assert.deepEqual(sentBy(opened[0]), { tool: "bookmarklet", v: String(BOOKMARK_VERSION), site: "play.example", word: "7" });
  assert.deepEqual(click(game, false).loaded, opened, "when the browser refuses the tab, this tab goes there");
  // The userscript, from its entry in Tampermonkey's menu.
  const tabs: string[] = [], menu: (() => void)[] = [];
  const node = () => ({ style: {}, addEventListener() {}, append() {} });
  const document = {
    createElement: () => ({ ...node(), attachShadow() { return Object.assign(this, { shadowRoot: { querySelector: node } }).shadowRoot; } }),
    querySelector: (selector: string) => (selector === "[data-moves]" ? { game } : null), body: node(),
  };
  new Function("document", "location", "sessionStorage", "GM_registerMenuCommand", "GM_openInTab", "setInterval",
               userscriptSource(SITE, ORIGIN, "1", "abc"))(
    document, { hostname: "play.example" }, { getItem: () => null }, (_name: string, run: () => void) => menu.push(run), (url: string) => tabs.push(url), () => 0);
  assert.deepEqual([menu.length, tabs], [1, []]);
  menu[0]();
  assert.deepEqual(tabs.map(sentBy), [{ tool: "userscript", v: "abc", site: "play.example", word: "7" }]);
});

test("the bookmarklet says what the page code says, loads the address that it names, and says why a record fails", () => {
  const none = click(null);
  assert.deepEqual([none.alerts, none.opened], [[`Words: no game here. Click the Words bookmark on a game. The tools are on ${ORIGIN}/tools.`], []]);
  const partial = click({ id: "7", moves: [], partial: true });
  assert.deepEqual([partial.alerts, partial.loaded, partial.opened], [["Words (bookmarklet): the page reloads."], ["https://play.example/g/7?full"], []]);
  const empty = click({ id: "7", moves: [] });
  assert.deepEqual([empty.alerts, empty.opened], [["Words: this game has no words yet"], []]);
});

test("the bookmark is a loader of the site's script, with its version and the site's name", () => {
  const loader = decodeURIComponent(bookmarkletHref(ORIGIN, "Words").slice("javascript:".length));
  assert.doesNotThrow(() => new Function(loader));
  assert.ok(loader.includes(`${JSON.stringify(ORIGIN)}, ${BOOKMARK_VERSION}, "Words"`));
});

test("on a page in a sandbox, whose script cannot reach the frame's window, the message goes to the page's alert", () => {
  const said: string[] = [];
  let inPage = 0;
  const frame = {
    style: {},
    get contentWindow(): never { throw new Error("Blocked a frame with origin \"null\" from accessing a cross-origin frame."); },
    remove: () => void inPage--,
  };
  Object.assign(globalThis, {
    document: {
      currentScript: { src: `${ORIGIN}/bookmarklet.js?bookmark=${BOOKMARK_VERSION}` },
      createElement: (tag: string) => (assert.equal(tag, "iframe"), frame),
      documentElement: { append: () => void inPage++ },
      querySelector: () => null,
    },
    location: { hostname: "play.example", href: "https://play.example/g/7", assign: () => assert.fail("a load") },
    alert: (text: string) => said.push(text),
    window: { open: () => assert.fail("a tab") },
  });
  new Function(bookmarkletScript({ ...SITE, toolName: "Words" }))();
  assert.deepEqual([said, inPage], [[`Words: no game here. Click the Words bookmark on a game. The tools are on ${ORIGIN}/tools.`], 0]);
});

test("the loader says when the site's script cannot load, on a page that replaces alert", () => {
  assert.deepEqual(loadFails(), [`Words: the bookmarklet could not load its code from ${ORIGIN}. Check the connection. `
    + "Then click the bookmarklet again."]);
});

test("the userscript's header and file: the site's names, pages and files, and code that parses", () => {
  const text = userscriptSource(SITE, ORIGIN, "2026.10.27.1200", "abc");
  const meta = (key: string) => [...text.matchAll(new RegExp(`^// @${key} +(.*)$`, "gm"))].map(m => m[1]);
  assert.deepEqual([meta("name"), meta("namespace"), meta("version")], [["Open in Words"], [`${ORIGIN}/`], ["2026.10.27.1200"]]);
  assert.deepEqual(meta("match"), SITE.matches);
  assert.deepEqual([meta("updateURL"), meta("downloadURL")], [[`${ORIGIN}/words-site.meta.js`], [`${ORIGIN}/words-site.user.js`]]);
  assert.equal(atob(meta("icon")[0].replace("data:image/svg+xml;base64,", "")), SITE.icon(64));
  assert.ok(text.startsWith(userscriptHeader(SITE, ORIGIN, "2026.10.27.1200")));
  assert.doesNotThrow(() => new Function(text));
  for (const part of ['"code":"abc"', '"id":"words-site"', '"click":"the Words button"', '"open":"Open this game in Words"',
                      '"into":".bar"', SITE.icon(44).replaceAll('"', '\\"')])
    assert.ok(text.includes(part), part);
});

test("the button and its notes take a shadow root: elements named by the id, with \"-tool\" if it has no hyphen", () => {
  assert.deepEqual(shadowHosts(SITE), ["words-site", "words-site"]);
  assert.deepEqual(shadowHosts({ ...SITE, id: "words" }), ["words-tool", "words-tool"]);
  // Hedge School's element keeps its name, and Cyanotype's id takes the "-tool".
  assert.deepEqual(["hedge-school", "cyanotype"].map(hostTag), ["hedge-school", "cyanotype-tool"]);
});

test("the button joins the page's element on a game's page alone: another page keeps that element as it is", () => {
  /** Where the userscript puts the button on this page of play.example, which has the place's element. */
  const buttonIn = (pathname: string, path?: string) => {
    const joined: string[] = [], node = (name: string) => ({ style: {}, addEventListener() {}, append: () => void joined.push(name) });
    const document = {
      createElement: () => ({ ...node("a host"), attachShadow() { return Object.assign(this, { shadowRoot: { querySelector: () => node("a shadow") } }).shadowRoot; } }),
      querySelector: (selector: string) => (selector === ".bar" ? node(".bar") : null), body: node("the body"),
    };
    const site = { ...SITE, places: { "play.example": { css: "display: block", into: ".bar", path } } };
    new Function("document", "location", "sessionStorage", "GM_registerMenuCommand", "setInterval",
                 userscriptSource(site, ORIGIN, "1", "abc"))(
      document, { hostname: "play.example", pathname }, { getItem: () => null }, () => {}, () => 0);
    return joined;
  };
  assert.deepEqual(buttonIn("/g/game/7", "/g/game/"), ["the body", ".bar"]); // the notes, then the button
  assert.deepEqual(buttonIn("/g/sandbox", "/g/game/"), ["the body", "the body"]);
  assert.deepEqual(buttonIn("/g/sandbox"), ["the body", ".bar"], "a place with no path is on each page");
});
