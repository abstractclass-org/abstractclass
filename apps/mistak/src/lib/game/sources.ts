// Mistak's ways in, as events (Hedge School's designs 17 and 22, as on Cyanotype): the sources of its imports, and the
// import's events (@abstractclass/import's importEvents.ts) and the exports' event (@abstractclass/review's
// exportEvents.ts) with Mistak's analytics. The sources that the other sites have keep their names. Mistak's own: a
// playtak game that the site fetches by its number, a link that holds a record (PTN Ninja's, playtak's `?load=`), and
// the tools on playtak.com.
import { track } from "#lib/analytics.svelte.ts";
import { EDGE_RANGES, range } from "@abstractclass/site/measure.ts";
import { importEvents } from "@abstractclass/import/importEvents.ts";
import type { Tool } from "@abstractclass/import/importHash.ts";
import { exportEvents } from "@abstractclass/review/exportEvents.ts";
import type { Way } from "#lib/import/ways.ts";

export type { ImportFailure, ImportTo, LoadFailure, LoadSource } from "@abstractclass/import/importEvents.ts";

/** How a game came in from outside. */
export const IMPORT_SOURCES = [
  "pasted_record", // a record (PTN) pasted in the Review tab's box
  "pasted_position", // a position pasted in the Analysis board's Import, with or without moves
  "pasted_link", // a link that holds a record, pasted in the box: a PTN Ninja link, or playtak's `?load=`
  "pasted_playtak", // a playtak game's number or link, pasted in the box: the site fetches the game
  "site_link", // a link to the import page with a record or a playtak game's number (`#record=`, `#playtak=`)
  "playtak_bookmarklet", // the bookmarklet (import/tools.ts) on playtak.com
  "playtak_userscript", // the userscript (import/tools.ts) on playtak.com
] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

/** Whether a page's text names an import's source. */
export const isImportSource = (s: string | null): s is ImportSource =>
  (IMPORT_SOURCES as readonly (string | null)[]).includes(s);

/** A tool's source: Mistak's tools read playtak.com's pages only. */
export const toolSource = (tool: Tool): ImportSource => `playtak_${tool}`;

/** The source of a game that the player gave in the box, by its way in (ways.ts). */
export const pastedSource = (way: Way["way"]): ImportSource =>
  (way === "pasted" ? "pasted_record" : way === "playtak" ? "pasted_playtak" : "pasted_link");

export const { trackImport, trackImportFailed, trackLoad, trackLoadFailed } =
  importEvents<ImportSource>({ track, range: n => range(n, EDGE_RANGES) });

/** An export done in an Export menu, by its kind, and a link by its length. */
export const trackExport = exportEvents(track);
