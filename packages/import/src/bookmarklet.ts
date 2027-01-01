// The bookmarklet that brings a game from a game site's page to a site's import page (design 11). The player keeps it in
// the browser's bookmarks bar and clicks it on a game page. The bookmark holds only a loader (load): it adds the site's
// /bookmarklet.js to the game's page, so that the bookmark stays as it is when the code changes, as the userscript
// updates itself. The code (grab) runs there, in the player's own page:
// 1. the site's page code (pageCode.ts) finds the game that the page holds, with no request to the game's site and
//    nothing from the player's login, and reads the position that the page shows, when the page says;
// 2. it writes the game's record (carried in the script as the site writes it);
// 3. the bookmarklet opens the site's import page with the record and the position after the `#`, which the browser
//    never sends to a server, and says which tool sent it and from which site (importHash.ts), so that the page can
//    tell a player whose bookmark is an old one.
// On a site's history list, a click puts a button beside each game instead, until the player leaves the page
// (historyButtons.ts), when the page code finds the list's rows. Where the page's address also names one game of the list
// (pageCode.ts, `fetch`), the click does both.
// It depends on the game sites' pages: a change there can break the page code, and then it says that it found no game.
// The loader also depends on each game site sending no content security policy that blocks other sites' scripts.
//
// When the page code finds no game, the bookmarklet shows its message. When the page lacks the game's moves and the page
// code names an address that has them (Hedge School's meaf.us watcher's view), the bookmarklet then loads it, and the
// message asks for a second click: the bookmarklet cannot go on after the page reloads. The userscript can
// (userscript.ts). Each message shows in the browser's own box (`say`), which stays until the player closes it: the
// page reloads only then.
import { historyText, type HistoryPart } from "./historyButtons.ts";
import { gameOpener, pageCodeText, type AnyPageCode, type PageCode } from "./pageCode.ts";

/** The loader's version, sent with each game: a new loader takes the next number, and the import page then asks the
 *  players with an older one to drag the bookmarklet to the bar again. */
export const BOOKMARK_VERSION = 1;

/** What the bookmarklet takes of a site: its name, which starts each message, the tools' own name, which is the
 *  bookmark's, its page code, and the name of its elements and its picture, for the buttons in a history list. A site's
 *  UserscriptSite (userscript.ts) has them all. */
export interface BookmarkletSite<P extends PageCode<P>> {
  name: string; toolName: string; page: P; id: string;
  icon(size: number): string;
}

/** Shows a message of the bookmarklet in the browser's own box. Not with the page's `alert`: a game site's page can
 *  replace it with a function of its own, and the message is then lost. playtak.com's page declares `alert(type, msg)`,
 *  which shows a banner of the page: the message becomes the banner's class, and the banner shows its old text. The
 *  message comes from the `alert` of a new frame's window, which no script of the page has touched. The frame has no
 *  address, so it has the page's origin, and the browser lets it show the box (a frame from another origin may not).
 *  A page in a sandbox (the `sandbox` of its Content Security Policy, with no `allow-same-origin`) gives the frame an
 *  origin of its own. The page's script cannot then reach the frame's window, so the message goes to the page's
 *  `alert`, as before this frame. The frame is hidden, and goes when the player closes the box. Self-contained: the
 *  loader and the script carry its source. */
function say(text: string) {
  const frame = document.createElement("iframe");
  frame.style.display = "none";
  document.documentElement.append(frame);
  try { frame.contentWindow!.alert(text); } catch { alert(text); } finally { frame.remove(); }
}

/** The bookmark's code: it loads the bookmarklet's script from the site, and says so if it cannot. */
function load(origin: string, version: number, name: string, tell: typeof say) {
  const s = document.createElement("script");
  s.src = `${origin}/bookmarklet.js?bookmark=${version}`;
  s.onload = () => s.remove();
  s.onerror = () => {
    s.remove();
    tell(`${name}: the bookmarklet could not load its code from ${origin}. Check the connection. Then click the bookmarklet again.`);
  };
  document.head.append(s);
}

/** Runs on the game's page, from the script that the bookmark loads. Self-contained: the script carries its source,
 *  and that of the functions it gets (`page` and `opener`, pageCode.ts, and `list`, historyButtons.ts). The site's
 *  address and the bookmark's version come from the script's own address, so that the game goes back to the site that
 *  the bookmark came from. */
function grab(name: string, click: string, page: AnyPageCode, tell: typeof say, opener: typeof gameOpener, list: HistoryPart) {
  const src = new URL((document.currentScript as HTMLScriptElement).src);
  const origin = src.origin, version = src.searchParams.get("bookmark") ?? "";
  // A slow load can end the click's right to open a tab: then this tab goes to the import page.
  const open = opener(name, "bookmarklet", origin, version, tell, url => { if (!window.open(url, "_blank")) location.assign(url); });
  // On a history list, the click is for the buttons. They come before a game that the address names: its tab then takes
  // the player away, or this tab goes to the import page. A wait says nothing: the browser's own box would stop the page.
  const waiting = () => () => {};
  const listed = list?.run(list.data, page, { tool: "bookmarklet", origin, v: version, open, tell, waiting,
                                   talk: `{ tell: ${tell}, waiting: ${waiting} }` });
  const found = page.read(page, "bookmarklet", click, origin);
  if ("fetch" in found) { open(found.fetch, ""); return; }
  if (listed) return;
  if ("say" in found) {
    tell(found.say);
    if (found.reload) location.assign(found.reload.url);
    return;
  }
  open(found.record, found.at);
}

/** The bookmarklet's address, for a site served from `origin`: the loader. `name` is the site's name. */
export function bookmarkletHref(origin: string, name: string): string {
  return "javascript:" + encodeURIComponent(`(${load})(${JSON.stringify(origin)}, ${BOOKMARK_VERSION}, ${JSON.stringify(name)}, ${say})`);
}

/** The script that the loader adds to the game's page, served at /bookmarklet.js. */
export function bookmarkletScript<P extends PageCode<P>>(site: BookmarkletSite<P>): string {
  const click = `the ${site.toolName} bookmark`; // what the player clicks, as the messages name it
  return `(${grab})(${JSON.stringify(site.name)}, ${JSON.stringify(click)}, ${pageCodeText(site.page)}, ${say}, `
    + `${gameOpener}, ${historyText(site, click)});\n`;
}
