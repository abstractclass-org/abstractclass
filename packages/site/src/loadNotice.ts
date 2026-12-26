// The notice when a page's scripts do not load (abscls-lwhe): a box under the header that tells the player to load the
// page again. Without it, a page whose code did not load stays as its prerendered state, with no word: Practice shows
// only its header (abscls-z0jz). Every page of each site gets the script at the end of its head, in the build: each
// site's hooks.server.ts takes `handle`, which puts the script in the place of LOAD_NOTICE_MARK in its src/app.html.
//
// Only the page's own code shows the notice: the modules that the page's HTML preloads (SvelteKit's start.js and
// app.js, the client that start.js loads, the route's nodes, and the chunks of each). The script reads them from the
// head's `modulepreload` links before the page's code runs, so that no link that Vite's loader adds later counts. The
// 404.html fallback preloads only the root layout's node, and its start loads the error page's node with no catch: a
// node that fails with no handler counts too. SvelteKit catches the failure of a node that a hover preloads or that a
// link opens: it shows its error page. A later part that fails (PostHog's client, the home page's replay, the removal
// of earlier results) leaves the page working, and shows no notice: its own code handles its failure.
// The script watches two events, and reads the module that did not load from the error's message:
// - `vite:preloadError`, Vite's own event for a dynamic import in the built code that fails (Vite's guide, "Load Error
//   Handling"). SvelteKit loads each route's nodes and its client through such an import, and catches the failure of
//   a node: it shows its error page.
// - `unhandledrejection`: SvelteKit's start script in the page's body imports start.js and app.js with no bundler
//   between and no catch, so their failure comes only as a rejection that nothing handles.
// Chrome's message is "Failed to fetch dynamically imported module: <address>", and Firefox's "error loading
// dynamically imported module: <address>". Safari's, "Importing a module script failed.", names no module
// (abscls-o1xw). There the failed `modulepreload` links name it: Safari fires an `error` event on each link whose
// module did not load, the head's own links and the links that Vite's loader adds for an import. A link's event can
// come from the network while the head is read, before the script at the head's end runs. So a second script, before
// the head's links (LOAD_LINKS_MARK), marks each failed link, and the first reads the marks. On Safari's message, the
// notice shows when a link that the page's HTML preloads failed, or, for a failure that nothing handled, a link of a
// node: the rules of the other browsers, with the failed links in the place of the message's address. The link's
// event and the message come in either order, so each one checks the other. A module that SvelteKit's preloads leave
// out (the root layout's addressHash.ts) fails on Safari with no link of the page's HTML, and shows no notice there.
// The script lets each error go on as before: the error page and the error reports stay. The error page has the same
// line and button, so the notice stands down for it (`standDown`, which ErrorPage.svelte calls as it shows): the box
// goes, and none comes while that page shows. What failed until the player leaves it counts no more: on the next page
// that a link opens, only a new failure of a node that nothing handles shows the notice. An error page that is only in the HTML,
// whose code did not run, calls nothing: the notice stays, as the player's one way out.
//
// For a screen reader, the notice's alert comes into the page empty and gets its words ALERT_DELAY later. MDN's page on
// the alert role says that an alert that comes with its message in it "generally does not lead to an announcement, as
// it is not a content change". The empty box shows nothing. The error page has its own alert (ErrorPage.svelte). On a
// full load it takes the notice's place, on most computers before the words come: SvelteKit loads the error page's node
// before it asks for the route's node, so only code runs between the two. On a very slow computer the words come first,
// and the error page does not say them again (`standDown`).

import type { Handle } from "@sveltejs/kit/hooks";

/** The notice's words (strict Simplified Technical English: the player follows them). "Load the page again" is the
 *  way out that the Practice page's own notices use (@abstractclass/practice's practice.ts). */
export const LOAD_NOTICE = { text: "Part of this page did not load.", action: "Load the page again" } as const;

/** The place of the script in each site's src/app.html: after `%sveltekit.head%`, which holds the page's preloads. */
export const LOAD_NOTICE_MARK = "<!-- load-notice -->";

/** The place of the script that marks the failed links, in each site's src/app.html: before `%sveltekit.head%`. */
export const LOAD_LINKS_MARK = "<!-- load-notice-links -->";

/** The attribute that marks a `modulepreload` link whose module did not load. */
const FAILED = "data-load-failed";

/** The browsers' words for a module that did not load: Chrome's and Firefox's, which the module's address follows, and
 *  Safari's, which name no module. */
const NAMES_MODULE = "dynamically imported module", NAMES_NONE = "Importing a module script failed";

/** A browser's message for a module that did not load. */
export const MODULE_NOT_LOADED = new RegExp(`${NAMES_MODULE}|${NAMES_NONE}`);

/** The window's event that tells the script that the error page shows. */
const ERROR_PAGE_SHOWS = "load-notice-stand-down";

/** How long an alert, or a toast's status (Toast.svelte), is in the page, empty, before it gets its text, in
 *  milliseconds. A screen reader must know the element before its text changes. The time is React Aria's: "found most times less than 100ms were not consistent when
 *  announcing with Safari" (LiveAnnouncer.tsx in github.com/adobe/react-spectrum). */
export const ALERT_DELAY = 100;

/** The value of the notice's attribute data-load-notice once its words have stood for ALERT_DELAY. */
const SAID = "said";

/** Takes the notice away, and keeps it away while the error page ([data-error-page]) shows. The error page calls it
 *  once it is in the page. It gives whether the notice's alert had its words for long enough (SAID), so that the error
 *  page does not say them again. */
export function standDown(): boolean {
  const said = document.querySelector(`[data-load-notice="${SAID}"]`) !== null;
  dispatchEvent(new Event(ERROR_PAGE_SHOWS));
  return said;
}

/** Marks each `modulepreload` link whose module did not load. A link's `error` event does not bubble: a listener in
 *  the capture phase gets it. */
function markFailedLinks(failed: string) {
  addEventListener("error", function (e) {
    var link = e.target as HTMLLinkElement | null;
    if (link && link.tagName === "LINK" && link.rel === "modulepreload") link.setAttribute(failed, "");
  }, true);
}

/** Watches for the page's own code that does not load, and then shows the notice once. The head holds its text
 *  (`script`), so it uses nothing outside itself, in the older JavaScript of the theme's script. It styles the box in
 *  its own attribute, with the site's colour tokens and their light values, so that it shows when the site's style did
 *  not load either. The box comes in empty (addBox): it shows nothing and takes no room until it gets its words
 *  (fillBox). */
function watchLoad(text: string, action: string, failed: string, namesModule: string, namesNone: string,
                   errorPageShows: string, alertDelay: number, said: string) {
  var preloaded: Record<string, boolean> = {}, nodes = "", shown = false, safari = false, safariUnhandled = false;
  var errorPage: Element | null = null, named = new RegExp(namesModule + ": (\\S+)");
  var links = document.querySelectorAll("link[rel=modulepreload]");
  for (var i = 0; i < links.length; i++) {
    var href = (links[i] as HTMLLinkElement).href, start = /^(.*\/)entry\/start\.[^/]+$/.exec(href);
    preloaded[href] = true;
    if (start) nodes = start[1] + "nodes/";
  }
  function addBox() {
    var box = document.createElement("div");
    box.setAttribute("role", "alert");
    box.setAttribute("data-load-notice", "");
    box.style.position = "fixed";
    document.body.appendChild(box);
    setTimeout(function () { fillBox(box); }, alertDelay);
  }
  function fillBox(box: HTMLElement) {
    var words = document.createElement("p"), button = document.createElement("button");
    box.style.cssText = "position: fixed; z-index: 60; top: calc(var(--site-header, 3rem) + 1rem); left: 1rem; " +
      "right: 1rem; margin: 0 auto; width: fit-content; max-width: 32rem; box-sizing: border-box; display: flex; " +
      "flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding: 0.75rem 1rem; font-size: 0.875rem; " +
      "line-height: 1.4; color: var(--text, #24252a); background: var(--panel, #fff); " +
      "border: 1px solid var(--border, #dddad3); border-radius: 0.5rem; box-shadow: 0 4px 16px rgb(0 0 0 / 0.15)";
    words.style.margin = "0";
    words.textContent = text;
    button.type = "button";
    button.textContent = action;
    button.onclick = function () { location.reload(); };
    box.appendChild(words);
    box.appendChild(button);
    setTimeout(function () { box.setAttribute("data-load-notice", said); }, alertDelay);
  }
  function show() {
    if (shown) return;
    shown = true;
    if (document.body) addBox(); else addEventListener("DOMContentLoaded", addBox);
  }
  /** Whether the module at `href` is the page's own code: the HTML preloads it, or it is a node whose failure nothing
   *  handled. */
  function own(href: string, unhandled: boolean) {
    return preloaded[href] || (unhandled && nodes !== "" && href.indexOf(nodes) === 0);
  }
  /** On Safari: whether a failed link is the page's own code. */
  function safariOwn() {
    var links = document.querySelectorAll("link[rel=modulepreload][" + failed + "]");
    for (var i = 0; i < links.length; i++) if (own((links[i] as HTMLLinkElement).href, safariUnhandled)) return true;
    return false;
  }
  /** Whether the error page shows. It gives the player the way out, so no failure counts while it does. */
  function onErrorPage() {
    return errorPage !== null && errorPage.isConnected;
  }
  function forgetLinks() {
    var marked = document.querySelectorAll("[" + failed + "]");
    for (var i = 0; i < marked.length; i++) marked[i].removeAttribute(failed);
  }
  function onLoadError(error: { message?: unknown } | null | undefined, unhandled: boolean) {
    if (onErrorPage()) return;
    var message = String(error && error.message), failure = named.exec(message);
    if (failure) {
      if (own(failure[1], unhandled)) show();
    } else if (message.indexOf(namesNone) === 0) {
      safari = true;
      if (unhandled) safariUnhandled = true;
      if (safariOwn()) show();
    }
  }
  addEventListener("vite:preloadError", function (e) {
    onLoadError((e as Event & { payload?: Error }).payload, false);
  });
  addEventListener("unhandledrejection", function (e) { onLoadError(e.reason, true); });
  // A link's event after Safari's message: the listener of markFailedLinks, added before this one, has marked the
  // link. The error of another element changes no mark, so the check finds what it found before.
  addEventListener("error", function () {
    if (onErrorPage()) forgetLinks(); else if (safari && !shown && safariOwn()) show();
  }, true);
  addEventListener(errorPageShows, function () {
    var box = document.querySelector("[data-load-notice]");
    if (box) box.remove();
    forgetLinks();
    errorPage = document.querySelector("[data-error-page]");
    preloaded = {};
    shown = safari = safariUnhandled = false;
  });
}

/** The script at the head's end. */
export const LOAD_NOTICE_SCRIPT = `<script>(${watchLoad})(${[LOAD_NOTICE.text, LOAD_NOTICE.action, FAILED,
  NAMES_MODULE, NAMES_NONE, ERROR_PAGE_SHOWS, ALERT_DELAY, SAID].map(word => JSON.stringify(word)).join(", ")});</script>`;

/** The script before the head's links. */
export const LOAD_LINKS_SCRIPT = `<script>(${markFailedLinks})(${JSON.stringify(FAILED)});</script>`;

/** SvelteKit's `transformPageChunk` for a site's pages: puts each script in the place of its mark. A head without both
 *  marks stops the build, so that no site loses the notice without a word. A later part of a page that streams holds
 *  no head, and passes as it is. */
export function withLoadNotice({ html }: { html: string }): string {
  if (!html.includes("</head>")) return html;
  for (const mark of [LOAD_LINKS_MARK, LOAD_NOTICE_MARK]) {
    if (!html.includes(mark)) throw new Error(`The page's head has no ${mark} (the site's src/app.html)`);
  }
  return html.replace(LOAD_LINKS_MARK, () => LOAD_LINKS_SCRIPT).replace(LOAD_NOTICE_MARK, () => LOAD_NOTICE_SCRIPT);
}

/** Each site's `handle` hook (its src/hooks.server.ts): the site is static, so it runs only in the build and in the
 *  development server. */
export const handle: Handle = ({ event, resolve }) => resolve(event, { transformPageChunk: withLoadNotice });
