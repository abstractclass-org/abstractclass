// The functions that the bookmarklet (bookmarklet.ts) and the userscript (userscript.ts) run in the game's page: a
// site's page code, which reads the game that a game site's page holds and writes its record. Hedge School's reads
// meaf.us and strategyjam.org (its src/lib/game/tools.ts), Cyanotype's strategyjam.org, Mistak's playtak.com (its
// src/lib/import/tools.ts). It can also find the games of a site's history list, for the buttons beside them
// (historyButtons.ts). Each function is self-contained, so the tools carry them as text: one object of them, by name,
// which the tool's own code takes as its argument.
import type { Tool } from "./importHash.ts";

/** Opens a game on the import page: its record (Found) with the position that the page shows, or the id by which the
 *  import page fetches it (RowFetch), which has no position. */
export type OpenGame = (game: (() => string) | RowFetch["fetch"], at: string) => void;

/** What a site's page code finds on a click:
 *  - a game: an `id` that names it, its record (`record`, which throws an Error whose message tells the player what is
 *    wrong), and the position that the page shows (`at`), as the game's moves before it, or "" when the page does not
 *    say. `empty`: the page holds no move of the game, because it has none, or because they have not come yet and the
 *    page does not say so. A tool that waits for a game that has moves then waits on;
 *  - a game that the page names by its id alone, and that the import page fetches (RowFetch): playtak.com's address of a
 *    past game;
 *  - else what to tell the player (`say`). When the page lacks the game's moves and another address of the game has
 *    them (`reload`: Hedge School's meaf.us watcher's view), the tool then loads that address, and the userscript opens
 *    the game once its moves come. `last`: the page will not get the game by itself, so a tool that waits for it stops
 *    and shows the message (strategyjam.org's page for a player who is not logged in). */
export type Found = { id: string; record: () => string; at: string; empty?: boolean }
  | RowFetch | { say: string; reload?: { url: string; id: string }; last?: boolean };

/** A game in a site's history list, for a button beside it (historyButtons.ts), with the way to the game. */
export type HistoryRow = RowParts & (RowPress | RowLink | RowFetch);

interface RowParts {
  /** The site's own element for the game, its button or its link. Our button is a sibling after it, before the next
   *  element of its kind. */
  row: HTMLElement;
  players: string[]; // the players' names, for a screen reader
  /** The part of the row that stands under the names, on a site that cuts a long name: in a narrow window it gives our
   *  button its room, and the names lose none. On a site that wraps the names, none: the button is at the row's right
   *  end in each window. */
  under?: HTMLElement;
  /** Whether the row is alone in a flex box of the site's, which our button then joins, in the page's flow and with no
   *  size of its own there. So it moves with its row, also in a list that scrolls in a box of its own. Without it, the
   *  button is out of the flow, at coordinates of the box that holds the list. */
  flow?: boolean;
  /** Whether `row` is a cell of a table (playtak.com's). Our button is then the last child of the cell, at its right
   *  end, and moves with it in each scroll. A table has no place for it after a cell. The cell must be the box that a
   *  child's `position: absolute` counts from, and the page's own row does not hear of a click on our button. */
  inside?: boolean;
}

/** A row that opens its game in the list's own document. */
export interface RowPress {
  /** Presses the site's own row, so that the site's page opens the game in this document, and gives the game's id, as
   *  `read` gives it, or "" when no game opened. The page's address is the game's when it returns, and stays so while
   *  the game shows: a change of it ends the wait for the moves, as the player went on. */
  press(): string;
}

/** A row whose game has a page of its own, on the list's own site: our button opens it in a new tab. */
export interface RowLink {
  url: string; // the game's page. Its address may get another query or hash while it loads, and no other path
  id: string; // the game's id, as `read` gives it on that page
}

/** A row whose game our import page fetches by its id, as from a link that holds the id: our button opens the import
 *  page in a new tab at once, and no page of the game's site loads. */
export interface RowFetch {
  fetch: Record<string, string>; // the import page's parameter for the id (importHash.ts, `idParam`), and the id
}

/** A site's page code, the object `P`: functions, each a function declaration or an arrow function (a method's text is
 *  not a value). `read` reads the page on a click: it gets the object itself, for the other functions, the tool that
 *  runs it, what the player clicks (as the messages name it) and the site's address. `rows` finds the games of the
 *  history list that the page shows, each with one move or more: none on another page, and none when the list's parts
 *  are not the ones that it knows. A page code without it gives its tools no buttons in a list. */
export interface PageCode<P> {
  read(page: P, tool: Tool, click: string, origin: string): Found;
  rows?(page: P): HistoryRow[];
}

/** A page code of any site, as the tools' own code takes it. */
export interface AnyPageCode extends PageCode<AnyPageCode> {}

/** A page code as the text of an object, for a tool's script. */
export const pageCodeText = <P extends PageCode<P>>(code: P) =>
  `{ ${Object.entries(code).map(([name, f]) => `${name}: ${f}`).join(", ")} }`;

/** Gives a tool's OpenGame: `name` is the site's, `v` the tool's version, `tell` shows why a record cannot be written,
 *  and `go` opens the import page's address. Self-contained: the tools carry its source. */
export function gameOpener(name: string, tool: Tool, origin: string, v: string, tell: (text: string) => void,
                           go: (url: string) => void): OpenGame {
  return (game, at) => {
    let sent: Record<string, string>;
    try { sent = typeof game === "function" ? { at, record: game() } : game; } catch (e) { tell(`${name}: ` + (e as Error).message); return; }
    go(origin + "/import#" + new URLSearchParams({ tool, v, site: location.hostname, ...sent }));
  };
}

/** How long a tool waits for a game's moves, once the page that loads them shows. */
export const WAIT_MS = 30000;

/** What a tool says when they did not come. */
export const lateText = (name: string, click: string) =>
  `${name}: the page did not get the game's moves. Click ${click} to try again.`;
