// The userscript: the bookmarklet's second form, for Tampermonkey (design 11). It runs on a site's game pages
// (UserscriptSite's `matches`), in the page's own context (`@sandbox raw`, which a page allows when it sends no content
// security policy), so that it reads the page's game as the bookmarklet does, with the site's page code (pageCode.ts).
// It shows a button with the site's picture near the page's lower right corner while a game shows (ButtonPlace), and
// adds an entry to Tampermonkey's menu. Either opens the game in the site's import page, in a new tab, with the record
// and the position that the page shows after the `#`, or with the id of a game that the page names by its id alone.
// On a site's history list, it puts a button beside each game (historyButtons.ts), when the page code finds the rows.
// Tampermonkey opens the tab (GM_openInTab), so no popup blocker stops it: when the page lacks the game's moves and the
// page code names an address that has them (Hedge School's meaf.us watcher's view), the page reloads there, and the
// script then opens the game by itself once the moves come. Tampermonkey checks the site for updates (`@updateURL`, a
// file with the header only, as Greasy Fork serves one), and fetches the script again when its version is newer, so a
// change of a game site's page needs no new install. The script says its code's version with each game
// (importHash.ts), so that the import page can tell a player whose Tampermonkey has not yet taken a change. The site
// serves the files at /<id>.user.js and /<id>.meta.js (UserscriptSite's `id`).
import { historyText, type HistoryPart } from "./historyButtons.ts";
import { gameOpener, lateText, pageCodeText, WAIT_MS, type AnyPageCode, type PageCode } from "./pageCode.ts";

declare function GM_openInTab(url: string, options?: { active?: boolean }): void;
declare function GM_registerMenuCommand(name: string, run: () => void): void;

/** A place for the button: the CSS of its box, `into`, the page's element at whose end it sits in the page's own
 *  layout, and `shows`, the page's element that shows a game: the button hides while the page lacks it. A place with
 *  no `into` is fixed in the window, and so is the button when the page lacks that element (FIXED_PLACE). `path`: the
 *  start of the path of the site's game pages. On its other pages, such as its history list, the button hides, and is
 *  in no element of the page's: a hidden button keeps its room (strategyjam.org's sandbox has the same `into`). */
export interface ButtonPlace { css: string; into?: string; shows?: string; path?: string }

/** The button fixed in the window's lower right corner. */
export const FIXED_PLACE = "position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; --size: 60px";

/** What the userscript takes of a site, whose page code is `P`. */
export interface UserscriptSite<P extends PageCode<P>> {
  name: string; // the site's name, which starts each message and names the button: "Hedge School"
  toolName: string; // the tools' own name: the script's in Tampermonkey's lists, and the bookmark's
  /** The name of the script's files (/<id>.user.js, and its header alone at /<id>.meta.js), of the elements that it adds
   *  to the page (`hostTag`), and of its key in the tab's storage: "hedge-school". */
  id: string;
  /** The button's picture: an SVG element of `size` pixels, on the button and in the header for Tampermonkey's lists.
   *  It has `xmlns`, so that the header's `@icon` draws it as a file, and `aria-hidden`: the button has its label. */
  icon(size: number): string;
  places: Record<string, ButtonPlace>; // the button's place on each game site, by the site's host
  description: string; // the header's, for Tampermonkey's lists
  author: string;
  homepage: string;
  matches: string[]; // the game pages that the script runs on, as Tampermonkey's `@match` gives them
  page: P;
}

/** The name of the elements that hold the button and its notes: the site's id, with "-tool" after an id with no
 *  hyphen. A shadow root needs an element of a custom element's name, which has a hyphen: an element named
 *  "cyanotype" refuses `attachShadow`, and the script then shows no button. Hedge School's "hedge-school" keeps its
 *  name. */
export const hostTag = (id: string) => (id.includes("-") ? id : `${id}-tool`);

/** What the script's code takes of the site, as data: the site's address (`origin`), the version of the script's code
 *  (`code`), the site's texts and picture, the button's places, and how long a wait for a game's moves is, with its
 *  message (`late`). */
interface Data {
  origin: string; code: string; name: string; id: string; tag: string; click: string; open: string; icon: string;
  places: Record<string, ButtonPlace>; fixed: string; waitMs: number; late: string;
}

/** The script's messages: a note in a shadow root, as the button, and above it, or in the window's corner while the
 *  page has no button (the new tab of a game from a history list, before Tampermonkey starts the script there). Gives
 *  what shows a message (`tell`), and what shows that the tool waits for a game (`waiting`, historyButtons.ts's Talk).
 *  `tag` is the name of the script's elements. Self-contained: the script carries its source. */
function notes(name: string, tag: string) {
  const host = document.createElement(tag);
  host.style.cssText = "all: initial";
  host.attachShadow({ mode: "open" }).innerHTML = `<style>
    p { position: fixed; z-index: 2147483647; width: max-content; max-width: min(340px, 80vw); margin: 0; padding: 8px 10px;
        border: 1px solid #ffffff33; border-radius: 6px; background: #16181c; color: #eee; box-shadow: 0 2px 8px #0008;
        font: 13px/1.4 system-ui, sans-serif; cursor: pointer; }
    p[hidden] { display: none; }
  </style><p role="status" hidden></p>`;
  const note = host.shadowRoot!.querySelector("p")!;
  note.addEventListener("click", () => (note.hidden = true));
  document.body.append(host);
  let hide: ReturnType<typeof setTimeout> | undefined;
  const tell = (text: string) => {
    const button = [...document.querySelectorAll(tag)].map(el => el.shadowRoot?.querySelector("button")).find(Boolean);
    const r = button?.getBoundingClientRect(), view = document.documentElement;
    note.textContent = text;
    note.hidden = false; // it has its size now
    // Above the button, to its right edge, and 8 pixels inside the window at each side: over the button near the top
    const inside = (gap: number, size: number, room: number) => `${Math.max(8, Math.min(gap, room - size - 8))}px`;
    note.style.right = inside(r ? view.clientWidth - r.right : 16, note.offsetWidth, view.clientWidth);
    note.style.bottom = inside(r ? view.clientHeight - r.top + 10 : 16, note.offsetHeight, view.clientHeight);
    clearTimeout(hide);
    hide = setTimeout(() => (note.hidden = true), 10000);
  };
  const waiting = () => {
    tell(`${name}: waiting for the game's moves. Then ${name} opens the game.`);
    return () => { note.hidden = true; };
  };
  return { tell, waiting };
}

/** Runs on the game's page. Self-contained: the script carries its source, and that of the functions it gets (`page`
 *  and `opener`, pageCode.ts, `talk`, above, and `list`, historyButtons.ts). The button's hover is only for a device
 *  that hovers: a browser keeps `:hover` on a tapped button until the next tap elsewhere. */
function main(d: Data, page: AnyPageCode, talk: typeof notes, opener: typeof gameOpener, list: HistoryPart) {
  const site = location.hostname, place = d.places[site] ?? { css: d.fixed };
  const PENDING = `${d.id}:review-after-load`; // this tab's game that opens once its moves come

  // The button is in a shadow root, which the page's styles do not reach, of an element whose name they do not know.
  const buttonHost = document.createElement(d.tag);
  buttonHost.attachShadow({ mode: "open" }).innerHTML = `<style>
    button { display: grid; place-items: center; width: var(--size); height: var(--size); padding: 0; border: 2px solid #ffffff33;
             border-radius: 50%; background: #0b0c0e; cursor: pointer; box-shadow: 0 2px 8px #0008; }
    button svg { width: 73%; height: 73%; }
    button:focus-visible { border-color: #fff; outline: none; }
    @media (hover: hover) { button:hover { border-color: #fff; } }
  </style><button type="button" title="${d.open}" aria-label="${d.open}">${d.icon}</button>`;
  const button = buttonHost.shadowRoot!.querySelector("button")!;
  // The button at the end of its place's element, or fixed in the window when the page has none. A hidden button keeps
  // its box, so that a note can show above it.
  const keepPlace = () => {
    const here = !place.path || location.pathname.startsWith(place.path); // on a game's page
    const into = (here && place.into && document.querySelector(place.into)) || null, parent = into ?? document.body;
    if (buttonHost.parentElement !== parent) {
      buttonHost.style.cssText = `all: initial; ${into ? place.css : d.fixed}`;
      parent.append(buttonHost);
    }
    buttonHost.style.visibility = here && (!place.shows || document.querySelector(place.shows)) ? "" : "hidden";
  };

  const { tell: show, waiting } = talk(d.name, d.tag);
  const open = opener(d.name, "userscript", d.origin, d.code, show, url => GM_openInTab(url, { active: true }));
  function review() {
    const found = page.read(page, "userscript", d.click, d.origin);
    if ("fetch" in found) { open(found.fetch, ""); return; }
    if (!("say" in found)) { open(found.record, found.at); return; }
    const reload = found.reload;
    if (reload) sessionStorage.setItem(PENDING, `${reload.id} ${Date.now()}`);
    show(found.say);
    if (reload) setTimeout(() => location.assign(reload.url), 1500);
  }
  button.addEventListener("click", review);
  GM_registerMenuCommand(d.open, review);
  keepPlace();

  // The button keeps to its place: a page can change its views without loading a page (meaf.us), and React can draw
  // the place's element once the game comes, and again (strategyjam.org). After a reload to the address that has the
  // game's moves (PENDING, which only Hedge School's meaf.us pages set), the game opens once its moves come, with no
  // position: the player has moved no slider yet, and meaf.us's slider takes the game's end only after it draws the
  // moves, so a read can come between and give the moves before them. Without a position, the board opens at the
  // game's end.
  if (sessionStorage.getItem(PENDING)) waiting();
  setInterval(() => {
    keepPlace();
    const pending = sessionStorage.getItem(PENDING);
    if (!pending) return;
    const [id, at] = pending.split(" ");
    if (Date.now() - Number(at) > d.waitMs) {
      sessionStorage.removeItem(PENDING);
      show(d.late);
      return;
    }
    const found = page.read(page, "userscript", d.click, d.origin);
    if ("record" in found && !found.empty && found.id === id) {
      sessionStorage.removeItem(PENDING);
      open(found.record, "");
    }
  }, 500);
  // The note of the wait goes with the wait: the game's tab hides it, and the player can come back at once. A press in
  // the list also ends the wait of a reload (PENDING): the tool waits for one game at a time.
  list?.run(list.data, page, {
    tool: "userscript", origin: d.origin, v: d.code, open, tell: show,
    waiting: () => { sessionStorage.removeItem(PENDING); return waiting(); },
    talk: `(${talk})(${JSON.stringify(d.name)}, ${JSON.stringify(d.tag)})`,
  });
}

/** The userscript's header for Tampermonkey, alone: the file that Tampermonkey checks for updates. `origin` is the
 *  site's address, from which the script updates and opens the import page. `version` grows with each build, so that
 *  Tampermonkey takes it as an update. */
export function userscriptHeader<P extends PageCode<P>>(site: UserscriptSite<P>, origin: string, version: string): string {
  const header = [
    ["name", site.toolName],
    ["namespace", `${origin}/`],
    ["version", version],
    ["description", site.description],
    ["author", site.author],
    ["homepage", site.homepage],
    ["icon", `data:image/svg+xml;base64,${btoa(site.icon(64))}`],
    ...site.matches.map(page => ["match", page]),
    ["sandbox", "raw"],
    ["grant", "GM_openInTab"],
    ["grant", "GM_registerMenuCommand"],
    ["run-at", "document-idle"],
    ["noframes", ""],
    ["updateURL", `${origin}/${site.id}.meta.js`],
    ["downloadURL", `${origin}/${site.id}.user.js`],
  ].map(([k, v]) => `// @${k.padEnd(12)} ${v}`.trimEnd());
  return ["// ==UserScript==", ...header, "// ==/UserScript==", ""].join("\n");
}

/** The userscript's file: its header, then its code. `code` is the version of its code (the build's hash of the files
 *  it is made from), which it sends with each game. The site's name names the button in the messages (`click`), and
 *  gives the button's label and the entry in Tampermonkey's menu (`open`). */
export function userscriptSource<P extends PageCode<P>>(site: UserscriptSite<P>, origin: string, version: string,
                                                        code: string): string {
  const click = `the ${site.name} button`;
  const data: Data = { origin, code, name: site.name, id: site.id, tag: hostTag(site.id), click,
                       open: `Open this game in ${site.name}`, icon: site.icon(44),
                       places: site.places, fixed: FIXED_PLACE, waitMs: WAIT_MS, late: lateText(site.name, click) };
  return userscriptHeader(site, origin, version) + "\n"
    + `(${main})(${JSON.stringify(data)}, ${pageCodeText(site.page)}, ${notes}, ${gameOpener}, ${historyText(site, click)});\n`;
}
