// The page's line for an engine that failed, on both sites: Practice's, the Board editor's, the review's and the
// Analysis board's. Each line is in strict Simplified Technical English, in the form of Practice's stop lines (Hedge
// School's design 24, item 14): what failed, then what the player can do. The error's message is the code's, such as a
// module's address or "RuntimeError: unreachable", and a player cannot act on it: it goes into the error report only.
import { EngineFailed, type EngineFault } from "@abstractclass/engine/startCheck.ts";

/** Why the engine failed (@abstractclass/engine's startCheck.ts):
 *  - "unstarted": it did not start. Its manifest, its module or its worker did not load, most often on an old page after
 *    a new deploy, or the network failed. A new load of the page gets the site's files again and starts new workers.
 *  - "error": it failed at a task after its start, such as a search that a WebAssembly trap ended. A new load of the
 *    page starts new workers, and the review goes on from the results that the browser keeps. */
export type { EngineFault };

/** The engine's name where the site gives none of its own (Hedge School's). */
const THE_ENGINE = "The engine";

/** What the player opens again after a failure:
 *  - "page": the page. Its address still holds the game, or the browser keeps it, or the page has none.
 *  - "link": the link that brought the game. The page took the game out of its address before the engine failed, and
 *    kept it nowhere, so a new load of the page shows no game. */
export type Again = "page" | "link";
const AGAIN: Record<Again, string> = { page: "Load the page again.", link: "Open the link again." };

/** The ways to the Analysis board, by the `via` of its address, that leave no link to open again: Analyze in the board
 *  editor and the board's own New, which are buttons, an analysis file, and "Analyze the game" at a practice game's end,
 *  which a new load of Practice does not show. A paste has none either (boardAgain). */
const NO_LINK = ["editor", "new", "analysis_file", "practice"];

/** What the player opens again when the engine fails before the browser keeps a board that came after the `#`: the link
 *  that brought it, or the page where no link did. `via`: the way in that the address names (design 22), or null for
 *  another site's link and a shared analysis. A tool's game has a link (inLinkWords), and so have the site's own pages
 *  that link to the board: "Open in Analysis" on Openings, and a game in Your games. */
export const boardAgain = (via: string | null): Again =>
  via !== null && (NO_LINK.includes(via) || via.startsWith("pasted_")) ? "page" : "link";

/** The line for an engine that failed (`fault`), with the site's name for its engine (`engine`): Cyanotype's is
 *  "StampDuty". `again`: what the player opens again. */
export function engineLine(fault: EngineFault, engine: string = THE_ENGINE, again: Again = "page"): string {
  return `${engine} ${fault === "unstarted" ? "did not start" : "has an error"}. ${AGAIN[again]}`;
}

/** The line for a network that the player selected and that did not load, while the engine (`engine`, as engineLine's)
 *  continues with the network that it used before. */
export function networkBackLine(engine: string = THE_ENGINE): string {
  return `${engine} did not load the network that you selected. It continues with the network that it used before.`;
}

/** A page's lines for its engine session's error (@abstractclass/analysis's EngineSession): `failure` in the place of
 *  the analysis when no network is left to continue with, else `back` above the analysis when it went back to the
 *  network that it used before. Each is empty when it does not apply. `again`: what the player opens again
 *  (engineLine). */
export function sessionLines(session: { error: string; wentBack: boolean }, engine?: string,
                             again: Again = "page"): { failure: string; back: string } {
  if (!session.error) return { failure: "", back: "" };
  return session.wentBack ? { failure: "", back: networkBackLine(engine) }
    : { failure: engineLine("unstarted", engine, again), back: "" };
}

/** The line in the place of the review for a game that the engine did not read (GameAnalysis's error): the rules'
 *  reason when they refused it (`refused`), which can say what is wrong with the record, else the engine's error line.
 *  `what` is the thing read: the review's "game", or the Analysis board's "board". `again`: what the player opens
 *  again (engineLine). */
export function unreadLine(game: { refused: boolean; error: string }, what: "game" | "board", engine?: string,
                           again?: Again): string {
  return game.refused ? `The engine could not read this ${what}: ${game.error}` : engineLine("error", engine, again);
}

/** The line (unreadLine) in the place of an Analysis board, or of Openings' board, that the engine's rules did not
 *  read. It is empty while the board opens, and where the rules work (`rulesReady`): the board shows then, and its
 *  panel has the line of a failure. */
export const unreadBoardLine = (game: { refused: boolean; error: string; rulesReady: boolean } | null, engine?: string,
                                again?: Again): string =>
  game?.error && !game.rulesReady ? unreadLine(game, "board", engine, again) : "";

/** A check's error in the site's words: an engine that failed in the check of a record or a position (EngineFailed)
 *  gets the line for its fault (engineLine) as its message, and keeps the engine's own error as its cause. Each site's
 *  checks give their failures so, and a page that shows the error's text shows this line, never "refused". Any other
 *  error comes back as it is. `again`: what the player opens again (engineLine). */
export const inSiteWords = (e: unknown, engine?: string, again?: Again): unknown =>
  e instanceof EngineFailed ? new EngineFailed(e.fault, e.cause, engineLine(e.fault, engine, again)) : e;

/** The same for a game that a link brought and that has left the address (a shared review, a partner's review, the
 *  import page): the line says to open the link again. It takes a check's error in the site's words too. */
export const inLinkWords = (e: unknown, engine?: string): unknown => inSiteWords(e, engine, "link");
