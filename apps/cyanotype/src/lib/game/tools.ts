// Cyanotype's tools for strategyjam.org (design 33): the bookmarklet and the userscript, on the tools' frame
// (@abstractclass/import's bookmarklet.ts and userscript.ts), as Hedge School's (design 11), with Cyanotype's
// parts: its names and texts, the button's picture and place, and its page code. The page code reads a strategyjam.org
// game of Blueprints (strategyjamPage.ts) and writes its record (strategyjam.ts). In strategyjam.org's history list of
// Blueprints, both tools put a button beside each game (@abstractclass/import's historyButtons.ts and jamRows.ts). The
// site serves the tools' files at /bookmarklet.js, /cyanotype.user.js and /cyanotype.meta.js (src/routes), and its tools
// page gives the bookmark (src/routes/tools). The texts are strict Simplified Technical English: the player follows them.
import { bookmarkletHref as href, bookmarkletScript as script } from "@abstractclass/import/bookmarklet.ts";
import type { Tool } from "@abstractclass/import/importHash.ts";
import { jamRows } from "@abstractclass/import/jamRows.ts";
import type { Found, HistoryRow } from "@abstractclass/import/pageCode.ts";
import { userscriptHeader as header, userscriptSource as source, type ButtonPlace,
         type UserscriptSite } from "@abstractclass/import/userscript.ts";
import { COPYRIGHT_HOLDER } from "@abstractclass/site/copyright.ts";
import { LOGO, svgElement } from "#lib/brand/logo.ts";
import { SITE_NAME } from "#lib/site.ts";
import { jamRecord } from "./strategyjam.ts";
import { explain, findJamGame, jamShownMove } from "./strategyjamPage.ts";

/** The functions that `read` and `rows` reach through their page: each self-contained. */
const PAGE = { findJamGame, jamShownMove, jamRecord, explain, jamRows };

/** Reads the player's page on a click (@abstractclass/import's pageCode.ts): a strategyjam.org game of Blueprints, or
 *  why it has none. The record refuses a game of other rules, or from another start (strategyjam.ts). The game's id is
 *  its page's address, as the list's rows give it (jamRows.ts). Self-contained: it reaches the other functions through
 *  `page`. */
function read(page: typeof PAGE, _tool: Tool, click: string, origin: string): Found {
  const game = page.findJamGame();
  if (typeof game === "string") return { say: page.explain(game, click, origin), last: game === "login" };
  return { id: location.origin + location.pathname, record: () => page.jamRecord(game), at: page.jamShownMove(),
           empty: !game.history.length };
}

/** The games of Blueprints' history list that the page shows, for the buttons (@abstractclass/import's pageCode.ts).
 *  Self-contained, as `read`. */
function rows(page: typeof PAGE): HistoryRow[] {
  return page.jamRows("blueprints");
}

/** The page code that the tools carry. */
const PAGE_CODE = { read, rows, ...PAGE };

/** The bookmark's name, and the userscript's in Tampermonkey's lists. */
export const TOOL_NAME = `Open in ${SITE_NAME}`;

/** Where the button sits on strategyjam.org: at the end of the page's row of buttons for the game (Sandbox, Download
 *  record, Resign), to the right, in a row of its own if the row is full. Blueprints' module puts the row at the foot
 *  of the column beside the board in a wide window, and strategyjam.org's own view puts it in the panel under the board
 *  in a narrow one: both draw it inside the stage (`.stage .actions`). So the button is in the page's own layout in
 *  both, and covers nothing. In a wide window the column at the window's right holds the player's own hand, which a
 *  button fixed in the corner would cover. Before the game comes, the page has no row, and the button is fixed in the
 *  window's lower right corner. The userscript also runs on Blueprints' page with the lobby, the sandbox and the history
 *  list, where this button does not show (`path`). */
const BUTTON_PLACES: Record<string, ButtonPlace> = {
  "strategyjam.org": {
    css: "display: flex; justify-content: flex-end; margin-left: auto; order: 99; align-self: center; --size: 36px",
    into: ".stage .actions",
    path: "/blueprints/game/",
  },
};

/** The button's picture, also in Tampermonkey's lists: the logo (design 33, "The logo"), as Hedge School's button
 *  shows its collie's head. */
const svg = (size: number) => svgElement(LOGO, size);

/** Cyanotype's parts of both tools (@abstractclass/import's UserscriptSite). */
const SITE: UserscriptSite<typeof PAGE_CODE> = {
  name: SITE_NAME, toolName: TOOL_NAME, id: "cyanotype", icon: svg, places: BUTTON_PLACES,
  description: "Adds a button to each game page of Blueprints on strategyjam.org, and beside each finished game in the history list. The button opens the game in Cyanotype, to review it or to analyze it on the board. From the history list, the game opens on its own site first. It reads the game from the page. It sends no request to strategyjam.org, and it does not use your login.",
  author: COPYRIGHT_HOLDER, homepage: "https://yhkao.com",
  matches: ["https://strategyjam.org/blueprints/*"], // the game pages, and the page with the history list
  page: PAGE_CODE,
};

/** The bookmarklet's address, for the site served from `origin`: the loader. */
export const bookmarkletHref = (origin: string) => href(origin, SITE.name);

/** The script that the loader adds to the game's page, served at /bookmarklet.js. */
export const bookmarkletScript = () => script(SITE);

/** The userscript's header for Tampermonkey, alone (/cyanotype.meta.js). */
export const userscriptHeader = (origin: string, version: string) => header(SITE, origin, version);

/** The userscript's file (/cyanotype.user.js). */
export const userscriptSource = (origin: string, version: string, code: string) => source(SITE, origin, version, code);
