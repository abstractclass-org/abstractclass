// The functions that the bookmarklet (bookmarklet.ts) and the userscript (userscript.ts) run in the game's page: a
// site's page code, which reads the game that a game site's page holds and writes its record. Hedge School's reads
// meaf.us and strategyjam.org (its src/lib/game/tools.ts), Cyanotype's strategyjam.org. It can also find the games of a
// site's history list, for the buttons beside them (historyButtons.ts). Each function is self-contained, so the tools
// carry them as text: one object of them, by name, which the tool's own code takes as its argument.
import type { Tool } from "./importHash.ts";

/** What a site's page code finds on a click:
 *  - a game: an `id` that names it, its record (`record`, which throws an Error whose message tells the player what is
 *    wrong), and the position that the page shows (`at`), as the game's moves before it, or "" when the page does not
 *    say. `empty`: the page holds no move of the game, because it has none, or because they have not come yet and the
 *    page does not say so. After a press in a history list, whose games have moves, the tool then waits on;
 *  - else what to tell the player (`say`). When the page lacks the game's moves and another address of the game has
 *    them (`reload`: Hedge School's meaf.us watcher's view), the tool then loads that address, and the userscript opens
 *    the game once its moves come. */
export type Found = { id: string; record: () => string; at: string; empty?: boolean } | { say: string; reload?: { url: string; id: string } };

/** A game in a site's history list, for a button beside it (historyButtons.ts). */
export interface HistoryRow {
  /** The site's own element for the game, its button or its link. Our button is a sibling after it, before the next
   *  element of its kind. */
  row: HTMLElement;
  players: string[]; // the players' names, for a screen reader
  /** The part of the row that stands under the names, on a site that cuts a long name: in a narrow window it gives our
   *  button its room, and the names lose none. On a site that wraps the names, none: the button is at the row's right
   *  end in each window. */
  under?: HTMLElement;
  /** Presses the site's own row, so that the site's page opens the game in this document, and gives the game's id, as
   *  `read` gives it, or "" when no game opened. The page's address is the game's when it returns, and stays so while
   *  the game shows: a change of it ends the wait for the moves, as the player went on. */
  press(): string;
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

/** How long a tool waits for a game's moves, once the page that loads them shows. */
export const WAIT_MS = 30000;

/** What a tool says when they did not come. */
export const lateText = (name: string, click: string) =>
  `${name}: the page did not get the game's moves. Click ${click} to try again.`;
