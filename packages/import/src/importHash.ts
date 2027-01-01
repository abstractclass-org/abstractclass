// What arrives after a page's `#`, as URL parameters: the site's ways in (design 22). The browser never sends that
// part of an address to a server, and the analytics start only once it holds no game (holdsGame, in
// @abstractclass/site's addressHash.ts).
// - The import page's (`/import`): every game that comes in from outside.
//   - A site's tools for a game site's pages (bookmarklet.ts, userscript.ts) send the tool, its version, the site that
//     it ran on, the position that its page showed, and the game's record. Hedge School's tools made before they said
//     so send the record alone, and those made before they named the site send no site (meaf.us). The page uses the
//     version to tell a player whose tool is out of date (design 11). A tool's button in a history list, or a click of
//     the tool at the address of one past game, can send the game's id in place of the record and the position (`fetch`
//     of HistoryRow and of Found, pageCode.ts), for the way below.
//   - A link from another site (design 18): `record`, the game's record, and `save`, the page where a partner site
//     takes the review back (Hedge School's partners.ts).
//   - A game that the site fetches by its id from a play site, in a parameter that the site names (readImportHash's
//     `idParam`): Mistak's `playtak=<id>`, a playtak game's number, which its own Function fetches (Mistak's design
//     34, item 5, "A game fetched by its id"). A link holds it alone, and a tool beside its own parameters. The sites
//     without one give no `idParam`.
// - The review's (`/review`): `game`, a game kept in this browser, and two loads (reviewLoads): `packed`, a shared
//   review, and `from`, the origin of a partner's page that kept a review, which then sends the review file by a window
//   message. Hedge School's review also takes a tool's game, from a tool older than its import page (reviewArrives).
// - The Analysis board's (`/analysis`): `record`, `packed` (a shared analysis), and `at`, the position on screen.

export type Tool = "bookmarklet" | "userscript";

/** The record after the `#`, and what sent it: a tool, its version, the site it ran on and the position that its page
 *  showed, none for an older tool's bare record, or a link from another site with its save page, or the partner's page
 *  that sends a kept review (`from`: "" for a link that names it with no value and holds no record, which no partner's
 *  page sends). */
export interface ImportHash {
  record: string; tool: Tool | null; version: string; site: string | null; at: number | null; link: boolean; save: string | null;
  from: string | null;
}

// The parameters after the `#` (hashParams) are the site's package's (its addressHash.ts says why).
import { hashParams } from "@abstractclass/site/addressHash.ts";

/** What sent a record, for a way in that does not say. */
const NO_SENDER = { tool: null, version: "", site: null, at: null, link: false, save: null, from: null } as const;

/** Why an import page refuses a link that names no `record`, or an empty one: the end of its line, after the start that
 *  each site gives it. */
export const NO_RECORD = "the link has no record=, which carries the game";

/** Whether the part after the `#` is a tool's game (bookmarklet.ts, userscript.ts). */
const fromTool = (hash: string) => hash.startsWith("tool=");

/** The record after the `#` and what sent it (ImportHash), and the id of a game that the site fetches (`id`): the value
 *  of the site's parameter for it, "" when the parameter is empty, or null when the part after the `#` has none. */
export interface FetchHash extends ImportHash { id: string | null }

/** Reads the part after an import page's `#`. With `idParam`, the name of the site's parameter for a game that it
 *  fetches by its id (Mistak's "playtak"), it also gives that id, from a link or a tool. Without it, it gives what it
 *  always gave. */
export function readImportHash(hash: string): ImportHash;
export function readImportHash(hash: string, idParam: string): FetchHash;
export function readImportHash(hash: string, idParam?: string): ImportHash | FetchHash {
  const sent = readSent(hash);
  if (idParam === undefined) return sent;
  return { ...sent, id: hashParams(hash)?.get(idParam) ?? null };
}

/** The record after the `#`, and what sent it. */
function readSent(hash: string): ImportHash {
  if (fromTool(hash)) {
    const p = new URLSearchParams(hash), tool = p.get("tool"), at = p.get("at") ?? "";
    return { ...NO_SENDER, record: p.get("record") ?? "", tool: tool === "bookmarklet" || tool === "userscript" ? tool : null,
             version: p.get("v") ?? "", site: p.get("site"), at: /^\d+$/.test(at) ? Number(at) : null };
  }
  // A link without `record` (one that names it `pgn`, for example) gives an empty record, which the import page refuses
  // by name (NO_RECORD). An empty `from` beside a record names no sender: the record is the link's game.
  const p = hashParams(hash);
  if (p) {
    const record = p.get("record") ?? "", from = p.get("from");
    return { ...NO_SENDER, record, link: true, save: p.get("save"), from: record && !from ? null : from };
  }
  return { ...NO_SENDER, record: decodeURIComponent(hash) };
}

/** The Analysis board's address for a tool's game (design 21): its record, the position that its page showed, else the
 *  game's end (after its `moves`), and the import's source for the board's events (design 17, importEvents.ts), or
 *  null on a site that counts none. The board opens a position past the end at the end. */
export function analysisAddress(sent: Pick<ImportHash, "record" | "at">, moves: number, source: string | null): string {
  const p = new URLSearchParams({ record: sent.record, at: String(sent.at ?? moves) });
  if (source) p.set("via", source);
  return "/analysis#" + p;
}

/** The tool that is out of date, or "older" for a tool that sent no version, or null when it is the site's own
 *  version. `current` gives the site's versions: the bookmark's (its loader) and the userscript's code. */
export function staleTool(sent: Pick<ImportHash, "tool" | "version">, current: Record<Tool, string>): Tool | "older" | null {
  if (!sent.tool) return "older";
  return sent.version === current[sent.tool] ? null : sent.tool;
}

/** Whether the part after a review's `#` brings a review to load: a shared review (`packed`), or a partner's page that
 *  sends a kept review back (`from`). Each site's review takes both. Cyanotype's and Mistak's take nothing else from
 *  outside. */
export function reviewLoads(hash: string): boolean {
  const p = hashParams(hash.replace(/^#/, ""));
  return !!p && (p.has("packed") || p.has("from"));
}

/** Whether the arrival step of Hedge School's review takes the part after its `#` (design 22, Arrival.svelte): a review
 *  to load (reviewLoads), or a tool's game from a tool older than the import page. The import page takes the other
 *  games from outside. For a link's record or an older tool's bare record, the review shows the Review tab, and the
 *  analytics wait while the record stays in the address (holdsGame). */
export const reviewArrives = (hash: string): boolean => fromTool(hash.replace(/^#/, "")) || reviewLoads(hash);
