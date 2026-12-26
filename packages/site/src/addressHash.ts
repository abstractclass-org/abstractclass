// Whether the part of an address after its `#` holds a game. The browser never sends that part to a server, but the
// analytics and the error reports could: the analytics start only once it holds no game (design 22), and the error
// reports' scrubber hides it when it holds one (scrub.ts). The import's frame reads the rest of that part
// (@abstractclass/import's importHash.ts). These functions are here, below the import's frame, so that the site's
// package does not depend on it (design 29, "The packages' order"). Every caller takes them from here.

/** The parameters after the `#`, or null for a bare record (an older tool's): a record's text starts with a tag, a turn
 *  or a move, never with a name and "=". */
export const hashParams = (hash: string) => (/^[A-Za-z_]+=/.test(hash) ? new URLSearchParams(hash) : null);

/** Whether the part after `#` holds a game: a record, a packed review or analysis, a tool's record, or a partner's
 *  page that sends one. The analytics start only once a page has taken it out of the address (design 22). A kept
 *  game's id and a place on the board name no game's moves. */
export function holdsGame(hash: string): boolean {
  const h = hash.replace(/^#/, "");
  if (!h) return false;
  const p = hashParams(h);
  return !p || [...p.keys()].some(k => k !== "game" && k !== "at"); // none: an older tool's bare record
}

/** Whether a site's layout starts the analytics. It asks once, as the browser loads a page: a move inside the site asks
 *  nothing. `route` is the page's route, null on the 404 page, and `hash` is `location.hash`. Not while the address
 *  holds a game: the page that takes the game out starts them then. Never on the import page: with a game it starts
 *  them itself, and with none it loads the tools page in its place, whose layout starts them. */
export const layoutStartsAnalytics = (route: string | null, hash: string) => route !== "/import" && !holdsGame(hash);

/** Whether a link with the part `hash` after its `#`, opened in this tab, has something for the review page to open: a
 *  game that it holds (holdsGame), or a game kept in this browser, by its id (`game`), which no other page opens. A
 *  place on the board alone (`at`) has not. */
export const opensGame = (hash: string) => holdsGame(hash) || !!hashParams(hash.replace(/^#/, ""))?.get("game");
